// 네이버 쇼핑 검색 API (공식)
// 문서: https://developers.naver.com/docs/serviceapi/search/shopping/shopping.md
// 필요 키: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET (네이버 개발자센터 > 애플리케이션 등록 > 검색 API)
// 일 25,000회 무료. 가격(lprice)·이미지·판매몰·브랜드·카테고리를 구조화된 값으로 받습니다.

import { fetchJson, ProviderError } from './http.js';
import { makeProduct, clean, detectMarket } from '../core/product.js';
import { siteForMallName, siteById } from '../sites/catalog.js';

const ENDPOINT = 'https://openapi.naver.com/v1/search/shop.json';

// productType: 1~3 일반상품, 4~6 중고, 7~9 단종, 10~12 판매예정
function marketFromType(t) {
  const n = Number(t);
  if (n >= 4 && n <= 6) return 'used';
  if (n >= 1 && n <= 3) return 'new';
  return 'unknown';
}

export const naverProvider = {
  id: 'naver',
  name: '네이버 쇼핑 검색 API',
  kind: 'api',
  isConfigured: (cfg) => Boolean(cfg.naverClientId && cfg.naverClientSecret),

  async search({ query, parsed, cfg, fetchImpl }) {
    if (!this.isConfigured(cfg)) throw new ProviderError('not_configured');
    const params = new URLSearchParams({ query, display: '60', start: '1', sort: 'sim' });
    const exclude = [];
    if (parsed.condition === 'new') exclude.push('used', 'rental');
    if (parsed.condition !== 'used') exclude.push('rental');
    if (parsed.includeOverseas === false) exclude.push('cbshop');
    if (exclude.length) params.set('exclude', [...new Set(exclude)].join(':'));

    const data = await fetchJson(`${ENDPOINT}?${params}`, {
      headers: { 'X-Naver-Client-Id': cfg.naverClientId, 'X-Naver-Client-Secret': cfg.naverClientSecret },
    }, { fetchImpl });

    const fetchedAt = new Date().toISOString();
    const items = Array.isArray(data.items) ? data.items : [];
    const naverSite = siteById.get('naver');
    return items
      .filter((it) => Number(it.productType) < 7) // 단종·판매예정 제외
      .map((it) => {
        const title = clean(it.title);
        const mall = clean(it.mallName || '');
        const mapped = siteForMallName(mall);
        const isCatalog = mall === '네이버' || Number(it.productType) % 3 === 1; // 가격비교 묶음 상품
        const market = marketFromType(it.productType);
        return makeProduct({
          title,
          url: it.link,
          image: it.image || null,
          brand: it.brand || null,
          model: null,
          siteId: mapped?.id ?? 'naver',
          siteName: isCatalog ? '네이버 가격비교' : (mall || naverSite.name),
          sellerName: mall || null,
          provider: 'naver',
          market: market === 'unknown' ? detectMarket(title) : market,
          price: it.lprice ? Number(it.lprice) : null,
          shippingFee: null, // 네이버 API는 배송비를 제공하지 않습니다.
          category: [it.category1, it.category2, it.category3, it.category4].filter(Boolean).join(' > '),
          features: [it.maker && `제조사 ${it.maker}`, isCatalog && '여러 판매처 최저가 묶음'].filter(Boolean),
          snippet: '',
          overseas: false,
          fieldSources: { price: 'api', image: 'api', brand: it.brand ? 'api' : undefined, market: 'api', seller: 'api' },
          fetchedAt,
          isListing: true,
        });
      });
  },
};
