// 미리보기 모드: 백엔드 서버 없이 화면만 띄울 때 사용합니다.
// 상품을 만들어 내지 않습니다. 조건 분석(규칙 기반)과 판매처 바로가기만 브라우저에서 실행하고,
// 실제 상품 검색은 "연결 전"으로 정직하게 표시합니다.
import { parseWithRules } from '../../backend/src/llm/ruleParser.js';
import { SITES, GROUPS, selectSites, searchLink } from '../../backend/src/sites/catalog.js';
import { criteriaFor, normalizeWeights, CRITERIA } from '../../backend/src/core/criteria.js';

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
};

function suggested(parsed) {
  const base = Object.fromEntries(criteriaFor(parsed.category, parsed.condition).map((c) => [c.key, c.weight]));
  for (const key of parsed.emphasis || []) base[key] = Math.min(5, (base[key] ?? 2) + 2);
  return base;
}

const PREVIEW_NOTE = '미리보기 모드예요. 아직 서버와 검색 API 키가 연결되지 않아 실제 상품을 보여줄 수 없어요. 조건 분석은 간이 분석이며, 아래 판매처 바로가기로 직접 확인할 수 있어요.';

export const previewApi = {
  health: async () => ({
    ok: true,
    preview: true,
    llm: { configured: false, model: null },
    providers: [
      { id: 'naver', name: '네이버 쇼핑 검색 API', kind: 'api', configured: false },
      { id: 'exa', name: 'Exa 웹 검색 API', kind: 'web', configured: false },
      { id: 'ebay', name: 'eBay Browse API', kind: 'api', configured: false },
    ],
  }),
  search: async (text, { overrides = {}, weights } = {}) => {
    const parsed = { ...parseWithRules(text), parsedBy: 'rules', ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)) };
    const query = parsed.searchQuery || text;
    const sites = selectSites(parsed);
    const sw = suggested(parsed);
    const saved = store.get('goreuda.prefs', {})[parsed.category];
    const w = normalizeWeights(weights || saved || sw, parsed.category, parsed.condition);
    const keys = new Set([...criteriaFor(parsed.category, parsed.condition).map((c) => c.key), ...Object.keys(w)]);
    const coverage = SITES.map((s) => {
      const base = { id: s.id, name: s.name, group: s.group, groupLabel: GROUPS[s.group], access: s.access, link: searchLink(s, query), limitation: s.limitation };
      if (!sites.includes(s)) return { ...base, state: 'skipped', message: '이번 조건과 관련이 적어 검색하지 않았어요' };
      if (s.access === 'limited') return { ...base, state: 'limited', message: s.limitation };
      return { ...base, state: 'not_configured', message: '미리보기라 아직 검색 API가 연결되지 않았어요' };
    });
    const hist = store.get('goreuda.history', []);
    hist.unshift({ id: Date.now(), query: text, resultCount: 0, top: [], createdAt: new Date().toISOString() });
    store.set('goreuda.history', hist.slice(0, 30));
    return {
      searchId: 'preview', query: text, searchQuery: query, parsed,
      criteria: [...keys].map((key) => ({ key, label: CRITERIA[key].label, hint: CRITERIA[key].hint })),
      weights: w, suggestedWeights: sw, weightsFrom: saved && !weights ? 'saved' : undefined,
      results: [], needsCheck: [], excluded: [], groups: [], coverage,
      providers: { naver: { state: 'not_configured' }, exa: { state: 'not_configured' }, ebay: { state: 'not_configured' }, llm: { state: 'not_configured' } },
      stats: { raw: 0, duplicatesRemoved: 0, ranked: 0, excluded: 0, needsCheck: 0, cached: false, ms: 0 },
      warnings: [PREVIEW_NOTE],
      preview: true,
      fetchedAt: new Date().toISOString(),
    };
  },
  rescore: async (id, weights) => ({ results: [], weights }),
  history: async () => ({ items: store.get('goreuda.history', []) }),
  clearHistory: async () => { store.set('goreuda.history', []); return { ok: true }; },
  savePreference: async (category, weights) => { const p = store.get('goreuda.prefs', {}); p[category] = weights; store.set('goreuda.prefs', p); return { ok: true }; },
  saved: async () => ({ items: store.get('goreuda.saved', []) }),
  save: async (product) => { const s = store.get('goreuda.saved', []); store.set('goreuda.saved', [product, ...s.filter((x) => x.id !== product.id)]); return { ok: true }; },
  unsave: async (id) => { store.set('goreuda.saved', store.get('goreuda.saved', []).filter((x) => x.id !== id)); return { ok: true }; },
};
