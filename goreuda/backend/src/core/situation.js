// 상황 설명 → 필요한 물건 추천
// "책상정리가 필요해", "자취 시작하는데 뭐가 필요해?"처럼 상품 이름 대신 상황을 말하면
// 1) 상황에 맞는 물건 3~5가지를 고르고 (Claude 키가 있으면 Claude, 없으면 Exa Answer)
// 2) 물건마다 가벼운 검색(Exa 웹 검색만, 판매 페이지 확인 8개 이하)을 동시에 돌려 대표 상품을 보여 줍니다.
// 구글 쇼핑(SerpApi)은 무료 한도가 작아서 물건별 검색에는 쓰지 않습니다. 전체 검색은 사용자가 물건을 눌렀을 때만 합니다.

import { fetchJson } from '../providers/http.js';
import { parseWithRules, parseBudget } from '../llm/ruleParser.js';
import { isLlmConfigured, suggestSituationItemsWithClaude } from '../llm/claude.js';
import { clean } from './product.js';
import { runSearch } from './searchService.js';

const CACHE_MS = 60 * 60 * 1000;
const cache = new Map();

// 상황·활동을 뜻하는 말 (뒤에 "필요해/하려고/하는데" 등이 붙을 때만 상황으로 봅니다)
const ACTIVITY = '(정리|정돈|수납|세팅|꾸미기|꾸미|인테리어|준비|입문|시작|이사|자취|독립|캠핑|여행|등산|낚시|육아|출산|재택|홈카페|홈트|운동|공부|청소|대청소|다이어트|개업|창업|입학|입사|신혼|집들이|촬영|방송|리모델링)';
const NEED = '(이|가|을|를|은|는|도)?\\s*(필요|하려|하고\\s*싶|해야|할\\s*(거|건데|예정)|하는데|하려는데|중이|가려|갈\\s*(거|건데|예정)|가는데|간다|시작)';
const STRONG = [
  /(뭐가|뭘|무엇이|무엇을|어떤\s*(게|것|거|물건|용품)들?이?|뭐\s*뭐)\s*(필요|있어야|사야|사면|챙겨)/,
  /필요한\s*(것|거|게|물건|용품|준비물|아이템)/,
  /(준비물|필수\s*템|필수\s*용품|살\s*것들|사야\s*할\s*것)/,
  /(용품|아이템|물건)들?\s*(추천|뭐|알려|골라)/,
  new RegExp(ACTIVITY + NEED),
];

/** 문장이 특정 상품이 아니라 상황·목적을 설명하는지 (규칙 기반). */
export function isSituationQuery(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length < 4) return false;
  return STRONG.some((re) => re.test(t));
}

// "물건: 모니터 받침대 | 책상 위 공간을 넓혀 줘요" 형식의 줄을 읽습니다.
export function parseSituationAnswer(answer) {
  const text = String(answer || '').replace(/\*\*/g, '').replace(/\[\d{1,2}\]/g, '');
  const items = [];
  const seen = new Set();
  for (const line of text.split(/\n+|(?=물건\s*[:：])/)) {
    // Exa가 "물건:" 머리말을 빼먹는 경우도 있어 "이름 | 이유" 줄은 모두 읽습니다.
    const m = line.trim().match(/^(?:[-•*]\s*|\d{1,2}[.)]\s*)?(?:물건\s*[:：]\s*)?([^|｜\n]+?)\s*[|｜]\s*(?:([^|｜\n]+?)\s*[|｜]\s*)?(.+)$/);
    if (!m) continue;
    const name = clean(m[1]).replace(/[()（）].*$/, '').replace(/[."'“”]/g, '').trim();
    const query = m[2] ? clean(m[2]).replace(/^검색어\s*[:：]\s*/, '').replace(/[."'“”]/g, '').trim() : '';
    let reason = clean(m[3]).replace(/\s+/g, ' ').replace(/\s+([.。])/g, '$1').trim();
    if (reason.length > 60) reason = reason.slice(0, 58).replace(/\s\S*$/, '') + '…';
    if (name.length < 2 || name.length > 20) continue;
    if (/[A-Za-z]{1,6}-?\d{2,4}/.test(name)) continue; // 모델명
    const key = name.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ name, reason, searchQuery: query && query.length <= 30 ? query : name });
  }
  return items.slice(0, 5);
}

async function itemsFromExa(text, cfg, fetchImpl) {
  const data = await fetchJson('https://api.exa.ai/answer', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.exaApiKey },
    body: JSON.stringify({
      query: `상황: "${text}"
이 상황에 있는 사람이 사면 도움이 되는 물건 4가지를 실제 추천 글과 후기를 근거로 골라 주세요. 꼭 필요한 것부터 순서대로 씁니다.
형식: 한 줄에 하나씩 "물건: 물건 이름 | 쇼핑 검색어 | 이유"
규칙: 물건 이름은 일반 명칭(2~10자, 예: 모니터 받침대). 브랜드·모델명은 쓰지 마세요.
쇼핑 검색어는 다른 상품과 헷갈리지 않게 상황의 대상을 붙여 씁니다 (예: 기타 연주 → "기타 피크", "기타 카포"). 이유는 30자 이내의 쉬운 한국어 문장.`,
      text: false,
    }),
  }, { fetchImpl, timeoutMs: 30000 });
  return parseSituationAnswer(data.answer);
}

// 가격비교·오픈마켓 제목에 붙는 사이트 이름 꼬리표를 뗍니다.
const shortTitle = (t = '') => String(t).replace(/^(G마켓|옥션|11번가)\s*-\s*/, '').replace(/\s*[:\-|]\s*(다나와|에누리|네이버)\s*(가격비교|쇼핑)?\s*$/, '').replace(/\s*:\s*(롯데ON|SSG\.COM|신세계몰)\s*$/i, '').trim() || t;
const mini = (p) => ({ id: p.id, title: shortTitle(p.title), image: p.image, url: p.url, siteName: p.siteName, price: p.price, totalCost: p.totalCost, market: p.market, score: p.score });

// 상황 문장의 대상(예: "기타를 치는데" → 기타). 물건 이름이 짧거나 뜻이 여럿일 때 검색어에 붙입니다.
export function situationSubject(text) {
  const m = String(text).match(/([가-힣A-Za-z]{2,8})(?:을|를|으로|로)?\s*(?:치|연주|하|배우|시작|키우|타|찍|만들|쓰|사용)/);
  if (!m) return null;
  const w = m[1].replace(/(을|를|이|가|은|는)$/, '');
  return /^(정리|준비|시작|공부|운동|청소|필요|뭐|무엇|어떤|이사|자취)$/.test(w) ? null : w;
}

/** 물건 검색어와, 결과 제목에 꼭 있어야 하는 대상 단어. "피크" → { query: "기타 피크", required: ["기타"] } */
export function withContext(it, text) {
  let query = (it.searchQuery || it.name).trim();
  const subject = situationSubject(text);
  if (subject && !query.includes(subject) && it.name.replace(/\s/g, '').length <= 4) query = `${subject} ${query}`;
  const extra = query.split(/\s+/).filter((w) => w.length >= 2 && !it.name.includes(w));
  return { query, required: extra.slice(0, 2) };
}

/** 상황 문장 → 물건 목록 + 물건별 대표 상품. */
export async function runSituation({ text, cfg, fetchImpl, searchImpl = runSearch }) {
  const startedAt = Date.now();
  const hit = cache.get(text);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, cached: true };

  let items = [];
  let by = 'exa-answer';
  if (isLlmConfigured(cfg)) {
    try {
      const out = await suggestSituationItemsWithClaude(text, cfg);
      items = out.items.map((x) => ({ name: clean(x.name).slice(0, 20), searchQuery: clean(x.searchQuery || x.name).slice(0, 30), reason: clean(x.reason).slice(0, 60) })).filter((x) => x.name.length >= 2).slice(0, 5);
      by = 'llm';
    } catch (e) { console.warn('[situation] Claude 실패, Exa로 전환:', e.code || e.message); }
  }
  if (!items.length && cfg.exaApiKey) {
    try { items = await itemsFromExa(text, cfg, fetchImpl); by = 'exa-answer'; } catch (e) { console.warn('[situation] Exa answer 실패:', e.code || e.message); }
  }
  if (!items.length) {
    return { mode: 'situation', query: text, items: [], by: null, message: '상황에 맞는 물건을 찾지 못했어요. 사고 싶은 물건 이름으로 검색해 보세요.', fetchedAt: new Date().toISOString() };
  }

  // 물건별 가벼운 검색: Exa 웹 검색만, 국내 판매처, 판매 페이지 확인은 8개까지.
  const subCfg = { ...cfg, serpapiKey: '', ebayClientId: '', ebayClientSecret: '', verifyLimit: 8 };
  const { budgetMax } = parseBudget(text);
  const overrides = { includeOverseas: false, ...(budgetMax ? { budgetMax } : {}) };
  const settled = await Promise.allSettled(items.map((it) => {
    const q = withContext(it, text);
    return searchImpl({ text: q.query, overrides: { ...overrides, productType: it.name, ...(q.required.length ? { requiredAny: q.required } : {}) }, cfg: subCfg, fetchImpl });
  }));
  const out = items.map((it, i) => {
    const r = settled[i].status === 'fulfilled' ? settled[i].value : null;
    return {
      name: it.name,
      searchQuery: withContext(it, text).query,
      reason: it.reason,
      category: parseWithRules(it.name).category,
      searchId: r?.searchId ?? null,
      count: r?.results.length ?? 0,
      products: (r?.results || []).slice(0, 3).map(mini),
      error: r ? null : '상품을 불러오지 못했어요',
    };
  });

  const value = {
    mode: 'situation',
    query: text,
    summary: `"${text}" 상황에 맞는 물건 ${out.length}가지를 골랐어요.`,
    items: out,
    by,
    stats: { ms: Date.now() - startedAt },
    fetchedAt: new Date().toISOString(),
  };
  if (out.some((x) => x.products.length)) cache.set(text, { at: Date.now(), value });
  return { ...value, cached: false };
}
