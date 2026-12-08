import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { runSearch, analyzeQuery, suggestedWeights, getSession, rescore } from './core/searchService.js';
import { CRITERIA, CATEGORY_PROFILES } from './core/criteria.js';
import { SITES, GROUPS, searchLink } from './sites/catalog.js';
import { PROVIDERS } from './providers/index.js';
import { isLlmConfigured } from './llm/claude.js';
import { buildGuide } from './core/guide.js';
import { isSituationQuery, runSituation } from './core/situation.js';

const CLIENT_RE = /^[a-zA-Z0-9-]{8,64}$/;

export function createApp({ cfg, store, fetchImpl }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use((req, res, next) => {
    res.set('x-content-type-options', 'nosniff');
    if (cfg.corsOrigin) {
      res.set('access-control-allow-origin', cfg.corsOrigin);
      res.set('access-control-allow-headers', 'content-type, x-goreuda-client');
      res.set('access-control-allow-methods', 'GET, POST, PUT, DELETE');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });

  const clientId = (req) => {
    const id = String(req.get('x-goreuda-client') || '');
    return CLIENT_RE.test(id) ? id : null;
  };

  // 상태: 어떤 API가 연결되어 있는지 (키 값은 절대 반환하지 않음)
  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      llm: { configured: isLlmConfigured(cfg), model: cfg.llmModel },
      providers: PROVIDERS.map((p) => ({ id: p.id, name: p.name, kind: p.kind, configured: p.isConfigured(cfg) })),
      fx: cfg.usdKrw ? { usdKrw: cfg.usdKrw } : null,
    });
  });

  app.get('/api/sites', (req, res) => {
    const q = String(req.query.q || '').slice(0, 80);
    res.json({
      groups: GROUPS,
      sites: SITES.map((s) => ({ id: s.id, name: s.name, group: s.group, domain: s.domain, access: s.access, provider: s.provider, limitation: s.limitation, market: s.market, overseas: s.overseas, link: q ? searchLink(s, q) : `https://${s.domain}` })),
    });
  });

  app.get('/api/criteria', (req, res) => res.json({ criteria: CRITERIA, profiles: CATEGORY_PROFILES }));

  // 조건 분석만 (검색 전 미리보기)
  app.post('/api/parse', async (req, res) => {
    const text = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!text || text.length > 300) return res.status(400).json({ error: 'invalid_query', message: '검색 문장은 1~300자로 입력해 주세요.' });
    const { parsed, warning } = await analyzeQuery(text, cfg);
    res.json({ parsed, suggestedWeights: suggestedWeights(parsed), warning });
  });

  // 구매 가이드: 검색 결과와 따로 불러와 결과 화면이 늦어지지 않게 합니다.
  app.post('/api/guide', async (req, res) => {
    const text = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!text || text.length > 300) return res.status(400).json({ error: 'invalid_query', message: '검색 문장은 1~300자로 입력해 주세요.' });
    try {
      const parsed = req.body.parsed && typeof req.body.parsed.productType === 'string'
        ? { productType: String(req.body.parsed.productType).slice(0, 40), purpose: req.body.parsed.purpose ? String(req.body.parsed.purpose).slice(0, 40) : null, condition: ['any', 'new', 'used', 'resale'].includes(req.body.parsed.condition) ? req.body.parsed.condition : 'any', budgetMax: Number.isFinite(Number(req.body.parsed.budgetMax)) && req.body.parsed.budgetMax != null ? Number(req.body.parsed.budgetMax) : null }
        : (await analyzeQuery(text, cfg)).parsed;
      res.json(await buildGuide({ parsed, cfg, fetchImpl }));
    } catch (e) {
      if (e.code === 'not_configured') return res.json({ unavailable: true, message: 'Exa 키가 없어 후기를 찾을 수 없어요.' });
      console.error('[guide]', e.code || e.message);
      res.json({ unavailable: true, message: '후기를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' });
    }
  });

  app.post('/api/search', async (req, res) => {
    const text = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!text || text.length > 300) return res.status(400).json({ error: 'invalid_query', message: '검색 문장은 1~300자로 입력해 주세요.' });
    try {
      const cid = clientId(req);
      // 상품 이름 대신 상황을 말하면("책상정리가 필요해") 필요한 물건부터 추천합니다.
      if (req.body.mode !== 'product' && !req.body.overrides && isSituationQuery(text)) {
        const sit = await runSituation({ text, cfg, fetchImpl });
        if (sit.items.length) {
          if (cid && store) store.addSearch(cid, { query: text, parsed: { productType: sit.items.map((x) => x.name).join(', '), situation: true }, resultCount: sit.items.length, top: [] });
          return res.json(sit);
        }
        // 물건을 고르지 못하면 일반 상품 검색으로 이어갑니다.
      }
      let weights = req.body.weights && typeof req.body.weights === 'object' ? req.body.weights : null;
      const result = await runSearch({ text, weights, overrides: req.body.overrides, cfg, fetchImpl });
      // 저장된 취향이 있고 사용자가 이번에 가중치를 직접 보내지 않았다면 저장된 취향 적용
      if (!weights && cid && store) {
        const saved = store.getPreferences(cid)[result.parsed.category];
        if (saved) {
          const r = rescore(getSession(result.searchId).products, result.parsed, saved);
          Object.assign(result, r, { weightsFrom: 'saved' });
        }
      }
      if (cid && store) {
        store.addSearch(cid, {
          query: text,
          parsed: result.parsed,
          resultCount: result.results.length,
          top: result.results.slice(0, 3).map((p) => ({ title: p.title, siteName: p.siteName, price: p.price, score: p.score, url: p.url })),
        });
      }
      res.json(result);
    } catch (e) {
      console.error('[search]', e);
      res.status(500).json({ error: 'search_failed', message: '검색 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' });
    }
  });

  // 가중치만 바꿔서 다시 점수 계산 (외부 API 재호출 없음)
  app.post('/api/search/:id/rescore', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'expired', message: '검색 결과가 만료되었어요. 다시 검색해 주세요.' });
    const parsed = { ...session.parsed };
    const o = req.body?.overrides || {};
    if ('budgetMax' in o) parsed.budgetMax = o.budgetMax == null || o.budgetMax === '' ? null : Number(o.budgetMax);
    if ('budgetMin' in o) parsed.budgetMin = o.budgetMin == null || o.budgetMin === '' ? null : Number(o.budgetMin);
    if (['any', 'new', 'used', 'resale'].includes(o.condition)) parsed.condition = o.condition;
    res.json(rescore(session.products, parsed, req.body?.weights));
  });

  // 검색 기록
  app.get('/api/history', (req, res) => {
    const cid = clientId(req);
    if (!cid) return res.json({ items: [] });
    res.json({ items: store.listSearches(cid, Math.min(50, Number(req.query.limit) || 20)) });
  });
  app.delete('/api/history', (req, res) => {
    const cid = clientId(req);
    if (cid) store.deleteSearches(cid);
    res.json({ ok: true });
  });

  // 취향(분야별 가중치)
  app.get('/api/preferences', (req, res) => {
    const cid = clientId(req);
    res.json({ preferences: cid ? store.getPreferences(cid) : {} });
  });
  app.put('/api/preferences/:category', (req, res) => {
    const cid = clientId(req);
    if (!cid) return res.status(400).json({ error: 'client_required' });
    if (!CATEGORY_PROFILES[req.params.category]) return res.status(400).json({ error: 'invalid_category' });
    const weights = {};
    for (const k of Object.keys(CRITERIA)) {
      const v = Number(req.body?.weights?.[k]);
      if (Number.isFinite(v)) weights[k] = Math.max(0, Math.min(5, v));
    }
    store.setPreference(cid, req.params.category, weights);
    res.json({ ok: true, weights });
  });

  // 찜한 상품
  app.get('/api/saved', (req, res) => {
    const cid = clientId(req);
    res.json({ items: cid ? store.listSaved(cid) : [] });
  });
  app.post('/api/saved', (req, res) => {
    const cid = clientId(req);
    const p = req.body?.product;
    if (!cid || !p?.id || !p?.url) return res.status(400).json({ error: 'invalid' });
    const pick = ({ id, title, image, url, siteName, price, totalCost, market, score, fetchedAt, brand, model }) => ({ id, title, image, url, siteName, price, totalCost, market, score, fetchedAt, brand, model });
    store.saveProduct(cid, pick(p));
    res.json({ ok: true });
  });
  app.delete('/api/saved/:id', (req, res) => {
    const cid = clientId(req);
    if (cid) store.removeSaved(cid, req.params.id);
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

  // 배포 시 프론트엔드 빌드 결과를 함께 제공 (선택)
  if (cfg.staticDir && fs.existsSync(cfg.staticDir)) {
    app.use(express.static(cfg.staticDir));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.resolve(cfg.staticDir, 'index.html')));
  }

  return app;
}
