// 쿠팡 파트너스 Open API (공식, 선택 사항)
// 문서: https://partners.coupang.com → 추가기능 > 쿠팡 API
// 필요 키: COUPANG_ACCESS_KEY, COUPANG_SECRET_KEY (쿠팡 파트너스 가입·승인 후 발급)
//
// - 상품 검색: GET /v2/providers/affiliate_open_api/apis/openapi/products/search?keyword=&limit=
// - 인증: HMAC-SHA256 서명 (signed-date + method + path + query)
// - 검색 API는 호출 한도가 작아서(시간당 약 10회) 같은 검색어는 1시간 동안 결과를 재사용합니다.
// - 돌려주는 상품 링크는 파트너스 추적 링크이므로, 화면에 '쿠팡 파트너스 활동' 고지를 함께 표시해야 합니다.

import crypto from 'node:crypto';
import { fetchJson, ProviderError } from './http.js';
import { makeProduct, clean } from '../core/product.js';

const HOST = 'https://api-gateway.coupang.com';
const PATH = '/v2/providers/affiliate_open_api/apis/openapi/products/search';
const CACHE_MS = 60 * 60 * 1000;
const cache = new Map();

/** 쿠팡 CEA 서명 헤더. signed-date는 GMT 기준 yyMMdd'T'HHmmss'Z' 형식입니다. */
export function coupangAuthHeader({ method, path, query, accessKey, secretKey, now = new Date() }) {
  const iso = now.toISOString(); // 2026-12-05T18:06:27.123Z
  const signedDate = `${iso.slice(2, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  const signature = crypto.createHmac('sha256', secretKey).update(signedDate + method + path + query).digest('hex');
  return `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${signedDate}, signature=${signature}`;
}

export const coupangProvider = {
  id: 'coupang',
  name: '쿠팡 파트너스 API',
  kind: 'api',
  isConfigured: (cfg) => Boolean(cfg.coupangAccessKey && cfg.coupangSecretKey),

  async search({ query, cfg, fetchImpl }) {
    if (!this.isConfigured(cfg)) throw new ProviderError('not_configured');
    const keyword = query.slice(0, 50);
    const hit = cache.get(keyword);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.products.map((p) => ({ ...p, fieldSources: { ...p.fieldSources } }));

    const qs = new URLSearchParams({ keyword, limit: '10' }).toString();
    const data = await fetchJson(`${HOST}${PATH}?${qs}`, {
      headers: {
        authorization: coupangAuthHeader({ method: 'GET', path: PATH, query: qs, accessKey: cfg.coupangAccessKey, secretKey: cfg.coupangSecretKey }),
        'content-type': 'application/json;charset=UTF-8',
      },
    }, { fetchImpl });
    if (data.rCode && String(data.rCode) !== '0') {
      const msg = String(data.rMessage || '');
      throw new ProviderError(/limit|exceed|초과/i.test(msg) ? 'rate_limit' : /auth|key|signature|권한/i.test(msg) ? 'invalid_key' : 'unavailable', msg);
    }
    const fetchedAt = new Date().toISOString();
    const products = (data.data?.productData || []).map((it) => makeProduct({
      title: clean(it.productName),
      url: it.productUrl,
      image: it.productImage || null,
      siteId: 'coupang',
      siteName: '쿠팡',
      sellerName: it.isRocket ? '로켓배송' : null,
      provider: 'coupang',
      market: 'new',
      price: it.productPrice,
      shippingFee: it.isFreeShipping || it.isRocket ? 0 : null,
      category: it.categoryName || null,
      features: [it.isRocket ? '로켓배송' : null, it.isFreeShipping ? '무료배송' : null].filter(Boolean),
      conditionGrade: 100,
      fieldSources: { price: 'api', shippingFee: it.isFreeShipping || it.isRocket ? 'api' : undefined, market: 'api', image: 'api' },
      fetchedAt,
      isListing: true,
    }));
    // 파트너스 추적 링크는 판매 페이지 확인 단계에서 다시 열지 않도록 표시합니다.
    for (const p of products) { p.affiliate = 'coupang'; p.verification = { state: 'api', reason: '쿠팡 공식 API', at: fetchedAt }; }
    if (products.length) cache.set(keyword, { at: Date.now(), products });
    return products;
  },
};
