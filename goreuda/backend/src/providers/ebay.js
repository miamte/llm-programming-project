// eBay Browse API (공식, 선택 사항)
// 문서: https://developer.ebay.com/api-docs/buy/browse/resources/item_summary/methods/search
// 필요 키: EBAY_CLIENT_ID, EBAY_CLIENT_SECRET (eBay Developers Program > Production keyset)
// 해외 직구 상품의 가격·상태·배송비·판매자 평점을 구조화된 값으로 받습니다.

import { fetchJson, ProviderError } from './http.js';
import { makeProduct, clean } from '../core/product.js';

let tokenCache = { token: null, expires: 0 };

async function getToken(cfg, fetchImpl) {
  if (tokenCache.token && Date.now() < tokenCache.expires) return tokenCache.token;
  const basic = Buffer.from(`${cfg.ebayClientId}:${cfg.ebayClientSecret}`).toString('base64');
  const data = await fetchJson('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }),
  }, { fetchImpl });
  tokenCache = { token: data.access_token, expires: Date.now() + (Number(data.expires_in || 7200) - 120) * 1000 };
  return tokenCache.token;
}

const toKrw = (amount, currency, cfg) => {
  if (amount == null) return null;
  if (currency === 'KRW') return Number(amount);
  if (currency === 'USD' && cfg.usdKrw) return Math.round(Number(amount) * cfg.usdKrw);
  return null;
};

export const ebayProvider = {
  id: 'ebay',
  name: 'eBay Browse API',
  kind: 'api',
  isConfigured: (cfg) => Boolean(cfg.ebayClientId && cfg.ebayClientSecret),

  async search({ query, parsed, cfg, fetchImpl }) {
    if (!this.isConfigured(cfg)) throw new ProviderError('not_configured');
    const q = parsed.englishQuery || query;
    const token = await getToken(cfg, fetchImpl);
    const params = new URLSearchParams({ q, limit: '30' });
    if (parsed.condition === 'new') params.set('filter', 'conditionIds:{1000}');
    if (parsed.condition === 'used') params.set('filter', 'conditionIds:{3000|2750|2500|4000|5000}');
    const data = await fetchJson(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, {
      headers: { authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US', 'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country=KR' },
    }, { fetchImpl });
    const fetchedAt = new Date().toISOString();
    return (data.itemSummaries || []).map((it) => {
      const cur = it.price?.currency;
      const ship = it.shippingOptions?.[0]?.shippingCost;
      const condition = String(it.condition || '');
      const isNew = /^new/i.test(condition);
      return makeProduct({
        title: clean(it.title),
        url: it.itemWebUrl,
        image: it.image?.imageUrl || null,
        brand: null,
        siteId: 'ebay',
        siteName: 'eBay',
        sellerName: it.seller?.username || null,
        provider: 'ebay',
        market: isNew ? 'new' : condition ? 'used' : 'unknown',
        price: toKrw(it.price?.value, cur, cfg),
        originalPrice: it.price ? { value: Number(it.price.value), currency: cur } : null,
        shippingFee: ship ? toKrw(ship.value, ship.currency, cfg) : null,
        rating: it.seller?.feedbackPercentage ? Number(it.seller.feedbackPercentage) / 20 : null,
        reviewCount: it.seller?.feedbackScore ?? null,
        conditionText: condition || null,
        conditionGrade: isNew ? 100 : /excellent|like new|open box/i.test(condition) ? 85 : /very good/i.test(condition) ? 75 : /good/i.test(condition) ? 65 : /parts/i.test(condition) ? 20 : null,
        overseas: true,
        fieldSources: { price: 'api', shippingFee: ship ? 'api' : undefined, rating: 'api(판매자 평점)', market: 'api', fx: cur !== 'KRW' && cfg.usdKrw ? (cfg.fxLabel || `환율 ${cfg.usdKrw}원/USD 기준 환산`) : undefined },
        fetchedAt,
      });
    });
  },
};
