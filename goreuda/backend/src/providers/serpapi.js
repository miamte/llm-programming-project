// 구글 쇼핑 검색 결과 (SerpApi 경유, 선택 사항)
// 문서: https://serpapi.com/google-shopping-api
// 필요 키: SERPAPI_API_KEY (serpapi.com 무료 요금제로 시작 가능)
//
// 쿠팡·네이버 스마트스토어는 구글 외의 검색 수집기를 막아 Exa에 거의 나오지 않습니다.
// 구글 쇼핑 한국 결과에는 이 판매처 상품이 사진·가격과 함께 나오므로, SerpApi로 정식으로 받아 옵니다.
//
// 무료 한도 보호
//  - 같은 검색어는 24시간 동안 저장한 결과를 다시 씁니다.
//  - 이번 달 호출 수를 data/serpapi-usage.json 에 세고, SERPAPI_MONTHLY_LIMIT(기본 90)에 닿으면 호출하지 않습니다.
//    → 무료 요금제를 넘겨 비용이 생기지 않도록 합니다.

import fs from 'node:fs';
import path from 'node:path';
import { fetchJson, ProviderError } from './http.js';
import { makeProduct, clean, detectMarket } from '../core/product.js';
import { SITES } from '../sites/catalog.js';

const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map();
let cacheLoaded = false;

// 서버를 다시 켜도 무료 횟수를 아끼도록 캐시를 파일에도 저장합니다.
function cacheFile(cfg) { return path.join(path.dirname(usageFile(cfg)), 'serpapi-cache.json'); }
function loadCache(cfg) {
  if (cacheLoaded || cfg.serpapiUsage) return;
  cacheLoaded = true;
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(cacheFile(cfg), 'utf8')))) if (Date.now() - v.at < CACHE_MS) cache.set(k, v);
  } catch { /* 파일 없음 */ }
}
function saveCache(cfg) {
  if (cfg.serpapiUsage) return;
  try {
    const obj = {};
    for (const [k, v] of cache) if (Date.now() - v.at < CACHE_MS) obj[k] = v;
    fs.mkdirSync(path.dirname(cacheFile(cfg)), { recursive: true });
    fs.writeFileSync(cacheFile(cfg), JSON.stringify(obj));
  } catch { /* 저장 실패해도 검색은 계속 */ }
}

// 구글 쇼핑의 판매처 이름 → 고르다 판매처 id
const SOURCE_MAP = [
  [/쿠팡|coupang/i, 'coupang'],
  [/스마트스토어|smartstore/i, 'smartstore'],
  [/네이버|naver/i, 'naver'],
  [/11번가|11st/i, '11st'],
  [/g마켓|gmarket/i, 'gmarket'],
  [/옥션|auction/i, 'auction'],
  [/ssg|신세계|이마트/i, 'ssg'],
  [/롯데on|롯데온|lotteon/i, 'lotteon'],
  [/하이마트|himart/i, 'himart'],
  [/무신사|musinsa/i, 'musinsa'],
  [/올리브영|oliveyoung/i, 'oliveyoung'],
  [/오늘의집|ohou/i, 'ohou'],
  [/스쿨뮤직|schoolmusic/i, 'schoolmusic'],
  [/번개장터|bunjang/i, 'bunjang'],
  [/중고나라|joongna/i, 'joongna'],
  [/kream|크림/i, 'kream'],
];
const siteById = new Map(SITES.map((s) => [s.id, s]));

export function mapSource(source = '') {
  for (const [re, id] of SOURCE_MAP) if (re.test(source)) return siteById.get(id) ?? null;
  return null;
}

// ── 월간 사용량 ──
function usageFile(cfg) {
  const base = cfg.dbFile && cfg.dbFile !== ':memory:' ? path.dirname(cfg.dbFile) : 'data';
  return path.join(base, 'serpapi-usage.json');
}
const monthKey = () => new Date().toISOString().slice(0, 7);
export function readUsage(cfg) {
  if (cfg.serpapiUsage) return cfg.serpapiUsage; // 테스트용
  try {
    const u = JSON.parse(fs.readFileSync(usageFile(cfg), 'utf8'));
    return u.month === monthKey() ? u : { month: monthKey(), count: 0 };
  } catch { return { month: monthKey(), count: 0 }; }
}
function addUsage(cfg) {
  const u = readUsage(cfg);
  u.count += 1;
  if (cfg.serpapiUsage) return u;
  try {
    fs.mkdirSync(path.dirname(usageFile(cfg)), { recursive: true });
    fs.writeFileSync(usageFile(cfg), JSON.stringify(u));
  } catch { /* 기록 실패해도 검색은 계속 */ }
  return u;
}

export const serpapiProvider = {
  id: 'serpapi',
  name: '구글 쇼핑 (SerpApi)',
  kind: 'api',
  isConfigured: (cfg) => Boolean(cfg.serpapiKey),

  async search({ query, parsed = {}, cfg, fetchImpl }) {
    if (!this.isConfigured(cfg)) throw new ProviderError('not_configured');
    const q = query.slice(0, 80);
    const key = `${q}|${parsed.condition || 'any'}`;
    loadCache(cfg);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.products.map((p) => ({ ...p, fieldSources: { ...p.fieldSources } }));

    const limit = cfg.serpapiMonthlyLimit ?? 90;
    if (readUsage(cfg).count >= limit) throw new ProviderError('quota', `monthly limit ${limit} reached`);

    const params = new URLSearchParams({ engine: 'google_shopping', q, gl: 'kr', hl: 'ko', google_domain: 'google.co.kr', num: '40', api_key: cfg.serpapiKey });
    addUsage(cfg);
    const data = await fetchJson(`https://serpapi.com/search.json?${params}`, {}, { fetchImpl, timeoutMs: 20000 });
    if (data.error && !/hasn't returned any results/i.test(data.error)) {
      throw new ProviderError(/invalid api key/i.test(data.error) ? 'invalid_key' : /run out|limit/i.test(data.error) ? 'quota' : 'unavailable', data.error);
    }
    const fetchedAt = new Date().toISOString();
    const products = [];
    for (const it of [...(data.shopping_results || []), ...(data.inline_shopping_results || [])]) {
      const url = it.link || it.product_link;
      if (!url || !it.title) continue;
      const site = mapSource(it.source);
      const krw = /₩|원/.test(String(it.price || '')) && Number.isFinite(Number(it.extracted_price)) ? Math.round(Number(it.extracted_price)) : null;
      const delivery = String(it.delivery || '');
      const freeShip = /무료\s?배송|free/i.test(delivery);
      const used = it.second_hand_condition || /중고|리퍼/.test(it.title);
      const p = makeProduct({
        title: clean(it.title),
        url,
        image: it.thumbnail || null,
        siteId: site?.id ?? 'googleshop',
        siteName: site?.name ?? (it.source || '구글 쇼핑'),
        sellerName: it.source || null,
        provider: 'serpapi',
        market: used ? 'used' : detectMarket(it.title, site?.market === 'used' ? 'used' : 'unknown'),
        price: krw,
        shippingFee: freeShip ? 0 : null,
        rating: it.rating ?? null,
        reviewCount: it.reviews ?? null,
        conditionText: it.second_hand_condition || null,
        features: (it.extensions || []).slice(0, 3).map(String),
        fieldSources: { price: krw != null ? 'api' : undefined, image: 'api', rating: it.rating != null ? 'api(구글 쇼핑)' : undefined, shippingFee: freeShip ? 'api' : undefined },
        fetchedAt,
        isListing: true,
      });
      // 구글 쇼핑 결과는 방금 받은 데이터라 판매 페이지 재확인은 하지 않습니다.
      p.verification = { state: 'api', reason: '구글 쇼핑', at: fetchedAt };
      products.push(p);
    }
    if (products.length) { cache.set(key, { at: Date.now(), products }); saveCache(cfg); }
    return products;
  },
};
