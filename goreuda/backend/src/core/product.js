// 모든 검색 공급자(provider)의 결과를 같은 형태로 맞춘 상품 모델
//
// 값을 알 수 없으면 null 로 둡니다. 절대 추정값으로 채우지 않습니다.
// fieldSources 는 각 값이 어디서 왔는지 기록합니다.
//   'api'     : 공식 API가 구조화된 값으로 제공
//   'text'    : 판매 페이지 본문(검색 스니펫)에서 추출 → 원문 확인 필요
//   'llm'     : LLM이 원문 텍스트를 근거로 정리 (근거 문장 함께 저장)
//   'catalog' : 판매처 유형에서 유도 (예: 해외 직구 → 해외 배송)

import crypto from 'node:crypto';

export function makeProduct(p) {
  const price = numOrNull(p.price);
  const shippingFee = numOrNull(p.shippingFee);
  const extraFees = numOrNull(p.extraFees);
  return {
    id: p.id ?? crypto.createHash('sha1').update(p.url).digest('hex').slice(0, 16),
    title: clean(p.title),
    image: p.image ?? null,
    brand: p.brand || null,
    model: p.model || null,
    url: p.url,
    siteId: p.siteId ?? null,
    siteName: p.siteName,
    sellerName: p.sellerName ?? null,
    provider: p.provider,
    market: p.market ?? 'unknown', // new | used | resale | unknown
    price,
    currency: p.currency ?? 'KRW',
    originalPrice: p.originalPrice ?? null, // 해외 통화 원래 가격 {value, currency}
    shippingFee,
    extraFees,
    totalCost: price == null ? null : price + (shippingFee ?? 0) + (extraFees ?? 0),
    totalCostComplete: price != null && shippingFee != null,
    rating: numOrNull(p.rating),
    reviewCount: numOrNull(p.reviewCount),
    conditionText: p.conditionText ?? null,
    conditionGrade: p.conditionGrade ?? null, // 0~100 (새상품 100)
    features: p.features ?? [],
    snippet: clean(p.snippet ?? '').slice(0, 400),
    category: p.category ?? null,
    overseas: Boolean(p.overseas),
    fieldSources: p.fieldSources ?? {},
    fetchedAt: p.fetchedAt ?? new Date().toISOString(),
    isListing: p.isListing ?? true,
  };
}

const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function clean(s = '') {
  return String(s)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 텍스트에서 원화 가격 후보를 추출합니다. 명확한 표기(원, ₩, 만원)만 인정합니다.
 * 여러 개가 나오면 첫 번째 값을 사용하고, 너무 작거나 큰 값은 버립니다.
 */
export function extractKrwPrice(text = '') {
  const t = String(text);
  const patterns = [
    /(?:₩|KRW)\s?([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,9})/i,
    /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,9})(?:\.0+)?\s?KRW/i,
    /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,9})\s?원/,
    /([0-9]+(?:\.[0-9]+)?)\s?만\s?원/,
  ];
  for (const [i, re] of patterns.entries()) {
    const m = t.match(re);
    if (!m) continue;
    let v = Number(m[1].replace(/,/g, ''));
    if (i === 3) v = Math.round(v * 10000);
    if (v >= 500 && v <= 500_000_000) return v;
  }
  return null;
}

export function extractUsdPrice(text = '') {
  const t = String(text);
  // Exa 정리본 형식 "Price: 149.99 USD." 을 우선, 그다음 "$149.99" / "149.99 USD"
  const m = t.match(/Price:\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)\s*USD/i)
    || t.match(/(?:US\s?)?\$\s?([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/)
    || t.match(/([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)\s?USD\b/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ''));
  return v > 0 && v < 1_000_000 ? v : null;
}

/** 엔화 가격: "¥12,345", "12,345円", "Price: 12345 JPY" 같은 명확한 표기만 인정합니다. */
export function extractJpyPrice(text = '') {
  const t = String(text);
  const m = t.match(/Price:\s*([0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)\s*JPY/i)
    || t.match(/[¥￥]\s?([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})(?![0-9])/)
    || t.match(/([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})\s?円/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ''));
  return v >= 100 && v < 100_000_000 ? v : null;
}

/** "Rated 4.6 from 2605 reviews" 같은 명시적 평점 표기만 인정합니다. */
export function extractRating(text = '') {
  const m = String(text).match(/Rated\s+([0-5](?:\.[0-9])?)\s+(?:out of 5\s+)?from\s+([0-9,]+)\s+reviews?/i)
    || String(text).match(/평점\s*([0-5](?:\.[0-9])?)\s*\(?\s*(?:리뷰|후기)?\s*([0-9,]+)\s*(?:건|개)?/);
  if (!m) return null;
  return { rating: Number(m[1]), count: Number(m[2].replace(/,/g, '')) };
}

/** 제목·본문에 명시된 표현으로만 거래 유형을 판정합니다. */
export function detectMarket(text = '', fallback = 'unknown') {
  const t = String(text);
  if (/(중고|used|pre-?owned|리퍼|refurb|S급|A급|B급|사용감|개봉\s?상품)/i.test(t)) return 'used';
  if (/(미개봉|새상품|새\s?제품|brand\s?new|정품\s?새)/i.test(t)) return 'new';
  return fallback;
}

export function detectConditionGrade(text = '') {
  const t = String(text);
  if (/(미개봉|새상품|brand\s?new)/i.test(t)) return 95;
  if (/(S급|민트|mint|풀박스|like\s?new)/i.test(t)) return 85;
  if (/(A급|상태\s?좋|깨끗)/i.test(t)) return 75;
  if (/(B급|사용감|생활\s?기스|스크래치)/i.test(t)) return 55;
  if (/(C급|하자|고장|부품용|파손)/i.test(t)) return 25;
  return null;
}

export function isLikelyListingUrl(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  const p = (u.pathname + u.search).toLowerCase();
  if (/(\/search|\/category|\/categories|\/keywords|\/brand\/?$|\/event|\/exhibition|\/magazine|\/notice|\/faq|\/login)/.test(p)) return false;
  if (u.pathname === '/' && !u.search) return false;
  if ([...u.searchParams.keys()].some((k) => /^(search|keyword|query|q|kwd|search_str|searchterm|searchvalue|sword|_nkw|k|s|searchtext|search_key)$/i.test(k))) return false; // 검색결과 페이지
  return /(\/products?\/|\/goods|\/item|\/vp\/products\/|\/dp\/|\/itm\/|\/buy-sell\/|\/product|itemview|goodsno=|itemid=|goods_no=|branduid=|\/shop\/|\/catalog\/|\/info\/|\/p\/|\/i\/|\/\d{5,})/.test(p);
}
