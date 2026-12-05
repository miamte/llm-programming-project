// 판매 페이지 직접 확인
// 웹 검색 요약문만으로는 이미지·정확한 가격·판매 상태를 알 수 없어서, 상위 후보의 실제 페이지를 열어 확인합니다.
//  - 상품 구조화 데이터(JSON-LD Product, og:/product: 메타 태그)에서 이미지·가격·재고·평점을 읽습니다.
//  - 404/410, 오류 페이지로 이동, "삭제된 상품/판매 종료/거래완료" 같은 명확한 표기가 있으면 판매 불가로 표시합니다.
//  - 차단(403/429)·시간 초과는 '확인 못 함'으로 두고 기존 정보는 그대로 둡니다.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Goreuda/2.0';
const MAX_BYTES = 800_000;

const GONE_TEXT = /(삭제된\s?(상품|게시글|게시물)|존재하지\s?않는\s?(상품|게시글|페이지)|판매가?\s?종료된\s?상품|판매\s?종료\s?상품|판매가\s?중지된|판매\s?중지된\s?상품|상품\s?정보가\s?없습니다|this item is no longer available|page not found|페이지를\s?찾을\s?수\s?없습니다)/i;
const SOLD_TITLE = /(거래\s?완료|판매\s?완료|sold\s?out|품절)/i;

function decode(s = '') {
  return String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function meta(html, key) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${key}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decode(m[1]) : null;
}

function findProductLd(html) {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const stack = [];
  for (const b of blocks) {
    try { stack.push(JSON.parse(b.trim())); } catch { /* 잘못된 JSON-LD 무시 */ }
  }
  while (stack.length) {
    const x = stack.pop();
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x)) { stack.push(...x); continue; }
    const t = [].concat(x['@type'] || []).map(String);
    if (t.some((v) => /^(Product|IndividualProduct|ProductModel)$/i.test(v))) return x;
    if (x['@graph']) stack.push(x['@graph']);
  }
  return null;
}

const num = (v) => {
  if (v == null) return null;
  const n = Number(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const firstImage = (img) => {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  return img.url || img.contentUrl || null;
};

// 삭제 문구는 페이지 제목·설명·첫 제목(h1)에서만 찾습니다.
// Next.js 같은 사이트는 모든 페이지 HTML에 숨겨진 404 템플릿("페이지를 찾을 수 없습니다")이 들어 있어
// 본문 전체를 검사하면 판매 중인 상품까지 삭제로 잘못 판정합니다.
function visibleHeadline(html, title) {
  const h1 = html.match(/<h1[^>]*>([\s\S]{0,300}?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, ' ') ?? '';
  return [title, meta(html, 'og:description') || meta(html, 'description') || '', h1].join(' ');
}

// 사이트별 판매 상태 값 (화면 문구보다 정확함)
function siteStatus(html, pageUrl) {
  let host = '';
  try { host = new URL(pageUrl).hostname; } catch { return null; }
  if (/(^|\.)joongna\.com$/.test(host)) {
    // 중고나라: productStatus 0 판매중, 3 판매완료 (실제 페이지로 확인)
    const m = html.match(/\\?"productStatus\\?"\s*:\s*(\d+)/);
    if (m) return m[1] === '3' ? 'soldout' : 'ok';
  }
  return null;
}

/** HTML 한 장에서 확인 가능한 정보만 뽑습니다. 없으면 null. */
export function parseProductPage(html, pageUrl) {
  const ld = findProductLd(html);
  const offers = ld ? [].concat(ld.offers || [])[0] : null;
  const offerObj = offers && offers['@type'] === 'AggregateOffer' ? offers : offers;
  const availability = String(offerObj?.availability || meta(html, 'product:availability') || meta(html, 'og:availability') || '');
  let image = firstImage(ld?.image) || meta(html, 'og:image') || meta(html, 'twitter:image');
  if (image) { try { image = new URL(image, pageUrl).toString(); } catch { image = null; } }
  if (image && !/^https:/.test(image)) image = null;
  const currency = String(offerObj?.priceCurrency || meta(html, 'product:price:currency') || meta(html, 'og:price:currency') || '').toUpperCase() || null;
  const price = num(offerObj?.price ?? offerObj?.lowPrice) ?? num(meta(html, 'product:price:amount') || meta(html, 'og:price:amount'));
  const rating = num(ld?.aggregateRating?.ratingValue);
  const reviewCount = num(ld?.aggregateRating?.reviewCount ?? ld?.aggregateRating?.ratingCount);
  const title = decode(ld?.name || meta(html, 'og:title') || (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? ''));
  const brand = typeof ld?.brand === 'string' ? ld.brand : ld?.brand?.name || null;

  let state = 'ok';
  if (/(OutOfStock|SoldOut|Discontinued)/i.test(availability)) state = 'soldout';
  else if (SOLD_TITLE.test(title) && /(거래|판매)\s?완료|sold\s?out/i.test(title)) state = 'soldout';
  else if (GONE_TEXT.test(visibleHeadline(html, title))) state = 'removed';
  const site = siteStatus(html, pageUrl);
  if (site) state = site;

  return {
    state,
    image,
    price: currency && currency !== 'KRW' ? null : price,
    foreignPrice: currency && currency !== 'KRW' && price ? { value: price, currency } : null,
    rating: rating && rating <= 5 ? rating : null,
    reviewCount,
    title: title || null,
    brand,
    structured: Boolean(ld),
  };
}

async function readLimited(res) {
  const reader = res.body?.getReader?.();
  if (!reader) return (await res.text()).slice(0, MAX_BYTES);
  const chunks = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  try { reader.cancel(); } catch { /* 무시 */ }
  return new TextDecoder('utf-8').decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
}

export async function checkPage(url, { fetchImpl = globalThis.fetch, timeoutMs = 4500 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { 'user-agent': UA, 'accept-language': 'ko-KR,ko;q=0.9,en;q=0.6', accept: 'text/html' }, redirect: 'follow', signal: controller.signal });
    if (res.status === 404 || res.status === 410) return { state: 'removed', reason: `페이지 없음 (HTTP ${res.status})` };
    if (!res.ok) return { state: 'unverified', reason: `HTTP ${res.status}` };
    const finalUrl = res.url || url;
    try {
      const a = new URL(url), b = new URL(finalUrl);
      if (a.pathname.length > 1 && (b.pathname === '/' || /(error|notfound|not-found|404)/i.test(b.pathname))) return { state: 'removed', reason: '상품 페이지가 다른 곳으로 이동됨' };
    } catch { /* 무시 */ }
    const ctype = res.headers?.get?.('content-type') || '';
    if (ctype && !/html/i.test(ctype)) return { state: 'unverified', reason: '상품 페이지 형식 아님' };
    const html = await readLimited(res);
    return parseProductPage(html, finalUrl);
  } catch (e) {
    return { state: 'unverified', reason: e.name === 'AbortError' ? '시간 초과' : '연결 실패' };
  } finally {
    clearTimeout(timer);
  }
}

/** 후보 상품들의 판매 페이지를 동시에(최대 concurrency개) 확인하고 상품 정보를 보강합니다. */
export async function verifyProducts(products, { fetchImpl, limit = 36, concurrency = 12, fx } = {}) {
  const targets = products.slice(0, limit);
  const checkedAt = new Date().toISOString();
  let i = 0;
  const stats = { checked: 0, enriched: 0, removed: 0, unverified: 0 };
  async function worker() {
    while (i < targets.length) {
      const p = targets[i++];
      const r = await checkPage(p.url, { fetchImpl });
      stats.checked++;
      p.verification = { state: r.state, reason: r.reason || null, at: checkedAt };
      if (r.state === 'removed' || r.state === 'soldout') { stats.removed++; continue; }
      if (r.state === 'unverified') { stats.unverified++; continue; }
      let changed = false;
      if (r.image && !p.image) { p.image = r.image; p.fieldSources.image = 'page'; changed = true; }
      if (r.price != null && (p.price == null || p.fieldSources.price === 'text')) {
        p.price = r.price; p.fieldSources.price = 'page'; changed = true;
      } else if (r.foreignPrice && p.price == null && ((r.foreignPrice.currency === 'USD' && fx?.rate) || (r.foreignPrice.currency === 'JPY' && fx?.jpy))) {
        const rate = r.foreignPrice.currency === 'USD' ? fx.rate : fx.jpy;
        p.originalPrice = r.foreignPrice; p.price = Math.round(r.foreignPrice.value * rate);
        p.fieldSources.price = 'page'; p.fieldSources.fx = r.foreignPrice.currency === 'JPY' ? `환율 ${fx.jpy}원/엔 기준 환산` : fx.label; changed = true;
      }
      if (r.rating != null && p.rating == null) { p.rating = r.rating; p.reviewCount = r.reviewCount; p.fieldSources.rating = 'page'; changed = true; }
      if (r.brand && !p.brand) { p.brand = r.brand; p.fieldSources.brand = 'page'; }
      if (changed) {
        p.totalCost = p.price == null ? null : p.price + (p.shippingFee ?? 0) + (p.extraFees ?? 0);
        p.fetchedAt = checkedAt;
        stats.enriched++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
  return stats;
}
