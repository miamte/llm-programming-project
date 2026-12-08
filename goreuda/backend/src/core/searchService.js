// 검색 파이프라인: 조건 분석 → 판매처 선택 → 실제 검색 → 중복 제거 → LLM 근거 평가 → 필터·점수 → 응답
import { parseQueryWithClaude, analyzeProductsWithClaude, isLlmConfigured } from '../llm/claude.js';
import { parseWithRules } from '../llm/ruleParser.js';
import { PROVIDERS } from '../providers/index.js';
import { ERROR_MESSAGES } from '../providers/http.js';
import { SITES, GROUPS, selectSites, searchLink } from '../sites/catalog.js';
import { dedupeProducts, groupSameModel } from './dedupe.js';
import { rankProducts, hardFilter } from './scoring.js';
import { criteriaFor, normalizeWeights, CRITERIA } from './criteria.js';
import { getUsdKrw } from './fx.js';
import { verifyProducts } from './verify.js';

import crypto from 'node:crypto';

const sessions = new Map(); // 가중치 재계산용 최근 검색 결과 (최대 200개)
export function getSession(id) { return sessions.get(id) ?? null; }
function saveSession(value) {
  const id = crypto.randomUUID();
  sessions.set(id, value);
  if (sessions.size > 200) sessions.delete(sessions.keys().next().value);
  return id;
}

const cache = new Map(); // 같은 검색어 재요청 시 외부 API 비용 절감 (10분)
const CACHE_MS = 10 * 60 * 1000;

export async function analyzeQuery(text, cfg) {
  if (isLlmConfigured(cfg)) {
    try {
      const parsed = await parseQueryWithClaude(text, cfg);
      return { parsed: { ...parsed, parsedBy: 'llm' }, warning: null };
    } catch (e) {
      return { parsed: { ...parseWithRules(text), parsedBy: 'rules' }, warning: `AI 조건 분석에 실패해 간이 분석을 사용했어요 (${e.code || e.status || e.message}).` };
    }
  }
  return { parsed: { ...parseWithRules(text), parsedBy: 'rules' }, warning: null };
}

function criteriaList(parsed, weights) {
  const keys = new Set([...criteriaFor(parsed.category, parsed.condition).map((c) => c.key), ...Object.keys(weights), ...(parsed.emphasis || [])]);
  return [...keys].map((key) => ({ key, label: CRITERIA[key].label, hint: CRITERIA[key].hint }));
}

export function suggestedWeights(parsed) {
  const base = Object.fromEntries(criteriaFor(parsed.category, parsed.condition).map((c) => [c.key, c.weight]));
  for (const key of parsed.emphasis || []) base[key] = Math.min(5, (base[key] ?? 2) + 2);
  return base;
}

async function runProviders({ query, parsed, sites, cfg, fetchImpl }) {
  const key = JSON.stringify([query, parsed.condition, parsed.includeOverseas, parsed.englishQuery, sites.map((s) => s.id), PROVIDERS.filter((p) => p.isConfigured(cfg)).map((p) => p.id)]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, cached: true };

  const status = {};
  const results = await Promise.all(PROVIDERS.map(async (prov) => {
    const relevantSites = sites.filter((s) => s.provider === prov.id);
    if (!relevantSites.length) { status[prov.id] = { state: 'skipped' }; return []; }
    if (!prov.isConfigured(cfg)) { status[prov.id] = { state: 'not_configured', message: ERROR_MESSAGES.not_configured }; return []; }
    const started = Date.now();
    try {
      const products = await prov.search({ query, parsed, sites: relevantSites, cfg, fetchImpl });
      status[prov.id] = { state: 'ok', count: products.length, ms: Date.now() - started };
      return products;
    } catch (e) {
      status[prov.id] = { state: 'error', code: e.code || 'unavailable', message: ERROR_MESSAGES[e.code] || ERROR_MESSAGES.unavailable };
      return [];
    }
  }));
  const value = { products: results.flat(), status };
  if (value.products.length) cache.set(key, { at: Date.now(), value });
  return { ...value, cached: false };
}

function siteCoverage(sites, providerStatus, products, query) {
  const counts = {};
  for (const p of products) counts[p.siteId] = (counts[p.siteId] || 0) + 1;
  return SITES.map((site) => {
    const selected = sites.includes(site);
    const base = { id: site.id, name: site.name, group: site.group, groupLabel: GROUPS[site.group], access: site.access, link: searchLink(site, query), limitation: site.limitation };
    if (!selected) return { ...base, state: 'skipped', message: '이번 조건과 관련이 적어 검색하지 않았어요' };
    if (site.access === 'limited' && !counts[site.id]) return { ...base, state: 'limited', message: site.limitation };
    const st = providerStatus[site.provider] || { state: 'skipped' };
    // 다른 공급자(예: 구글 쇼핑)를 통해 이 판매처 상품을 찾았다면 검색된 것으로 표시
    if (st.state !== 'ok' && counts[site.id]) return { ...base, state: 'searched', count: counts[site.id], message: '구글 쇼핑을 통해 찾았어요' };
    if (st.state === 'not_configured' && site.provider === 'coupang' && providerStatus.serpapi?.state === 'ok') return { ...base, state: 'searched', count: 0, message: '구글 쇼핑에서 찾아봤지만 이번 검색에는 쿠팡 상품이 없었어요' };
    if (st.state === 'not_configured') return { ...base, state: 'not_configured', message: ['coupang', 'serpapi'].includes(site.provider) ? site.limitation : `${site.provider === 'ebay' ? 'eBay' : 'Exa 웹 검색'} API 키가 없어 검색하지 못했어요` };
    if (st.state === 'error') return { ...base, state: 'error', message: st.message };
    return { ...base, state: 'searched', count: counts[site.id] || 0 };
  });
}

export async function runSearch({ text, weights: userWeights, overrides = {}, cfg, fetchImpl }) {
  const startedAt = Date.now();
  const warnings = [];
  const { parsed: parsed0, warning } = await analyzeQuery(text, cfg);
  if (warning) warnings.push(warning);
  const parsed = { ...parsed0, ...sanitizeOverrides(overrides) };

  const query = (parsed.searchQuery || text).slice(0, 80);
  const sites = selectSites(parsed);
  let runCfg = cfg;
  let fx = null;
  if (sites.some((s) => s.overseas)) {
    fx = await getUsdKrw(cfg, fetchImpl);
    if (fx) runCfg = { ...cfg, usdKrw: fx.rate, jpyKrw: fx.jpy ?? cfg.jpyKrw ?? null, fxLabel: fx.label };
  }
  const { products: rawProducts, status, cached } = await runProviders({ query, parsed, sites, cfg: runCfg, fetchImpl });
  const { products: unique, removed } = dedupeProducts(rawProducts);

  // 상위 후보의 실제 판매 페이지를 열어 이미지·가격·판매 상태를 확인합니다.
  // 웹 검색 결과는 예전에 저장된 페이지일 수 있어서, 이미 팔렸거나 삭제된 상품을 여기서 걸러냅니다.
  let verifyStats = null;
  if (cfg.verifyPages !== false && unique.length) {
    const targets = unique
      .filter((p) => p.isListing && !p.verification && hardFilter(p, parsed).ok)
      .sort((a, b) => Number(b.price != null) - Number(a.price != null));
    verifyStats = await verifyProducts(targets, { fetchImpl: cfg.verifyFetch || fetchImpl, limit: cfg.verifyLimit ?? 40, fx });
    // 판매 페이지에서 새로 얻은 가격으로 예산 조건을 다시 봅니다 (hardFilter는 rankProducts에서 다시 실행됨).
  }

  // LLM 평가는 비용이 들기 때문에, 필수 조건을 통과한 상품 중 최대 30개만 보냅니다.
  let llmUsed = false;
  if (isLlmConfigured(cfg) && unique.length) {
    const candidates = unique.filter((p) => hardFilter(p, parsed).ok).sort((a, b) => Number(b.isListing) - Number(a.isListing) || Number(b.price != null) - Number(a.price != null)).slice(0, 30);
    try {
      const { items } = await analyzeProductsWithClaude({ parsed, products: candidates }, cfg);
      const byId = new Map(items.map((x) => [x.id, x]));
      for (const p of unique) {
        const a = byId.get(p.id);
        if (!a) continue;
        p.llm = { ...a, scoresByCriterion: Object.fromEntries(a.scores.map((s) => [s.criterion, s])) };
        if (!p.brand && a.brand) { p.brand = a.brand; p.fieldSources.brand = 'llm'; }
        if (!p.model && a.model) { p.model = a.model; p.fieldSources.model = 'llm'; }
        if (p.market === 'unknown' && a.condition !== 'unknown') { p.market = a.condition; p.fieldSources.market = 'llm'; }
        if (p.conditionGrade == null && a.conditionGrade != null) { p.conditionGrade = a.conditionGrade; p.fieldSources.conditionGrade = 'llm'; }
        if (a.features?.length) p.features = [...new Set([...p.features, ...a.features])].slice(0, 5);
      }
      llmUsed = true;
    } catch (e) {
      warnings.push(`AI 상품 평가에 실패해 확인된 데이터만으로 점수를 계산했어요 (${e.code || e.status || e.message}).`);
    }
  }

  const weights = normalizeWeights(userWeights || suggestedWeights(parsed), parsed.category, parsed.condition);
  const { ranked, excluded, needsCheck } = rankProducts(unique, parsed, weights);
  const groups = groupSameModel(ranked);

  const coverage = siteCoverage(sites, status, unique, query);
  const anyConfigured = PROVIDERS.some((p) => p.isConfigured(cfg));
  if (!anyConfigured) warnings.push('검색 API 키가 설정되지 않아 실제 상품을 검색하지 못했어요. 아래 판매처 바로가기로 직접 확인할 수 있어요.');

  const searchId = saveSession({ products: unique, parsed });
  return {
    searchId,
    query: text,
    searchQuery: query,
    parsed,
    criteria: criteriaList(parsed, weights),
    weights,
    suggestedWeights: suggestedWeights(parsed),
    results: ranked,
    needsCheck: needsCheck.slice(0, 20),
    excluded: excluded.slice(0, 40).map(({ id, title, siteName, price, url, excludedReason }) => ({ id, title, siteName, price, url, excludedReason })),
    groups,
    coverage,
    providers: { ...status, llm: { state: isLlmConfigured(cfg) ? (llmUsed ? 'ok' : 'error') : 'not_configured' } },
    stats: { raw: rawProducts.length, verified: verifyStats, duplicatesRemoved: removed, ranked: ranked.length, excluded: excluded.length, needsCheck: needsCheck.length, cached, ms: Date.now() - startedAt },
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}

/** 사용자가 화면에서 수정한 조건 (예산, 상태 등) */
function sanitizeOverrides(o) {
  const out = {};
  if (o == null || typeof o !== 'object') return out;
  for (const k of ['budgetMin', 'budgetMax']) if (k in o) out[k] = o[k] === null || o[k] === '' ? null : Number.isFinite(Number(o[k])) ? Number(o[k]) : undefined;
  if (['any', 'new', 'used', 'resale'].includes(o.condition)) out.condition = o.condition;
  if (typeof o.includeOverseas === 'boolean') out.includeOverseas = o.includeOverseas;
  if (Array.isArray(o.brands)) out.brands = o.brands.map(String).slice(0, 10);
  if (Array.isArray(o.excludeBrands)) out.excludeBrands = o.excludeBrands.map(String).slice(0, 10);
  if (typeof o.category === 'string') out.category = o.category;
  if (typeof o.productType === 'string' && o.productType.trim()) out.productType = o.productType.trim().slice(0, 30);
  if (Array.isArray(o.requiredAny)) out.requiredAny = o.requiredAny.map(String).filter(Boolean).slice(0, 3);
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

/** 저장된 결과를 새 가중치로 다시 점수 매길 때 사용 (외부 API 재호출 없음) */
export function rescore(products, parsed, weights) {
  const w = normalizeWeights(weights, parsed.category, parsed.condition);
  const { ranked } = rankProducts(products, parsed, w);
  return { results: ranked, weights: w };
}
