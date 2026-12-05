// Exa 웹 검색 API (도메인 제한 검색)
// 문서: https://docs.exa.ai/reference/search
// 필요 키: EXA_API_KEY (서버 환경변수로만 사용. 브라우저에 노출하지 않습니다.)
//
// 공식 상품 API가 없는 판매처를 대상으로, 검색 대상 도메인을 제한해 실제 판매 페이지를 찾습니다.
// 가격은 페이지 본문에서 '원/₩/$' 표기가 명확한 경우에만 추출하며, 출처를 'text'로 표시합니다.

import { fetchJson, ProviderError } from './http.js';
import {
  makeProduct, clean, extractKrwPrice, extractUsdPrice, extractJpyPrice, extractRating, detectMarket, detectConditionGrade, isLikelyListingUrl,
} from '../core/product.js';
import { siteForUrl } from '../sites/catalog.js';

const ENDPOINT = 'https://api.exa.ai/search';

/** 사이트 묶음별로 나눠 검색해야 큰 쇼핑몰이 결과를 독차지하지 않습니다. */
export function batchSites(sites) {
  const buckets = new Map();
  for (const site of sites) {
    const key = site.overseas ? 'global' : ['used', 'resale'].includes(site.group) ? 'secondhand' : site.group === 'general' || site.group === 'compare' ? 'general' : 'specialty';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(site);
  }
  return [...buckets.entries()].map(([key, list]) => ({ key, sites: list }));
}

function buildQuery(query, key, parsed = {}) {
  // 하한 예산이 있으면 가격대를 검색어에 넣어 입문용 저가 상품만 잔뜩 오는 것을 줄입니다.
  if (parsed.budgetMin && key !== 'global') query = `${query} ${Math.round(parsed.budgetMin / 10000)}만원 이상 고급`;
  if (key === 'secondhand') return `${query} 중고 매물 판매글`;
  if (key === 'global') return `${query} buy product listing price`;
  return `${query} 상품 판매 페이지 가격`;
}

export const exaProvider = {
  id: 'exa',
  name: 'Exa 웹 검색 API',
  kind: 'web',
  isConfigured: (cfg) => Boolean(cfg.exaApiKey),

  async search({ query, parsed, sites, cfg, fetchImpl }) {
    if (!this.isConfigured(cfg)) throw new ProviderError('not_configured');
    const webSites = sites.filter((s) => s.provider === 'exa');
    if (!webSites.length) return [];
    const batches = batchSites(webSites);

    const settled = await Promise.allSettled(batches.map(async (b) => {
      const body = {
        query: buildQuery(query, b.key, parsed),
        type: 'auto',
        numResults: 15,
        includeDomains: [...new Set(b.sites.map((s) => s.domain))],
        // 해외 사이트는 영어 질의로 하이라이트를 뽑아야 'Price: … USD' 줄이 잡힙니다.
        contents: {
          text: { maxCharacters: 2000 },
          highlights: { numSentences: 3, highlightsPerUrl: 2, query: b.key === 'global' ? 'price USD rating reviews condition shipping' : `${query} 가격 상태 배송` },
        },
      };
      const data = await fetchJson(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.exaApiKey },
        body: JSON.stringify(body),
      }, { fetchImpl, timeoutMs: 20000 });
      return Array.isArray(data.results) ? data.results : [];
    }));

    const errors = settled.filter((r) => r.status === 'rejected').map((r) => r.reason);
    if (errors.length === settled.length && errors.length) throw errors[0];

    const fetchedAt = new Date().toISOString();
    const out = [];
    for (const r of settled.flatMap((x) => (x.status === 'fulfilled' ? x.value : []))) {
      const site = siteForUrl(r.url);
      if (!site) continue; // 등록되지 않은 도메인은 버립니다.
      const title = clean(r.title || '');
      if (!title || title === 'N/A') continue;
      const text = clean([...(r.highlights || []), r.text || ''].join(' '));
      const genericTitle = title === site.name || title.replace(/\s+/g, '').length < 4 || /^(번개장터|당근|당근마켓|중고나라|검색|search)/i.test(title) && title.length <= 12;
      const listing = isLikelyListingUrl(r.url) && !genericTitle;
      // 검색결과·목록 페이지의 숫자는 특정 상품 가격이 아니므로 가격을 추출하지 않습니다.
      let price = listing ? extractKrwPrice(text) : null;
      let originalPrice = null;
      let currency = 'KRW';
      if (price == null && listing && site.overseas) {
        const usd = extractUsdPrice(text);
        if (usd != null) {
          originalPrice = { value: usd, currency: 'USD' };
          price = cfg.usdKrw ? Math.round(usd * cfg.usdKrw) : null;
        } else {
          const jpy = extractJpyPrice(text);
          if (jpy != null) {
            originalPrice = { value: jpy, currency: 'JPY' };
            price = cfg.jpyKrw ? Math.round(jpy * cfg.jpyKrw) : null;
          }
        }
      }
      const rated = listing ? extractRating(text) : null;
      const market = detectMarket(`${title} ${text}`, site.market === 'used' ? 'used' : site.market === 'resale' ? 'resale' : 'unknown');
      out.push(makeProduct({
        title,
        url: r.url,
        image: r.image || null,
        siteId: site.id,
        siteName: site.name,
        provider: 'exa',
        market,
        price,
        currency,
        originalPrice,
        rating: rated?.rating ?? null,
        reviewCount: rated?.count ?? null,
        conditionGrade: market === 'used' ? detectConditionGrade(`${title} ${text}`) : null,
        snippet: (r.highlights || []).join(' ') || text.slice(0, 400),
        overseas: site.overseas,
        fieldSources: {
          price: price != null || originalPrice ? 'text' : undefined,
          market: 'text',
          ...(rated ? { rating: 'text' } : {}),
          overseas: 'catalog',
          ...(originalPrice && price != null ? { fx: originalPrice.currency === 'JPY' ? `환율 ${cfg.jpyKrw}원/엔 기준 환산` : cfg.fxLabel || `환율 ${cfg.usdKrw}원/USD 기준 환산` } : {}),
        },
        fetchedAt,
        isListing: listing,
      }));
    }
    return out;
  },
};
