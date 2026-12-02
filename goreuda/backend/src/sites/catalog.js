// 고르다 판매처 카탈로그
// ------------------------------------------------------------
// 새 판매처를 추가하려면 이 배열에 한 줄을 추가하면 됩니다.
//
// access 값의 의미
//   'api'      : 공식 API로 실제 상품 데이터(가격·이미지 등)를 받아옵니다.
//   'web'      : 웹 검색 API(Exa)로 해당 도메인의 판매 페이지만 찾아옵니다.
//                가격 등은 페이지 본문에서 추출하므로 원문 확인이 필요합니다.
//   'limited'  : 로그인·지역 인증·크롤링 차단 등으로 고르다 안에서 검색할 수 없거나
//                결과가 매우 제한적입니다. limitation 에 이유를 적고, 바로가기만 제공합니다.
//
// trust     : 판매처 유형 기반 신뢰도 기준점(0~100). 개별 판매자의 신뢰도가 아니라
//             "공식몰/대형몰/오픈마켓/개인거래" 같은 판매 구조에 따른 기준값입니다.
// market    : new(새상품) | used(중고) | resale(리셀) | compare(가격비교) | mixed
// overseas  : 해외 직구 여부(배송기간·A/S 판단에 사용)
// categories: 이 판매처가 특히 강한 상품 분야 (검색 대상 선별에 사용)

export const GROUPS = {
  general: '종합 쇼핑몰',
  used: '중고 거래',
  resale: '리셀',
  compare: '가격 비교',
  fashion: '패션',
  electronics: '전자제품',
  instrument: '악기',
  living: '생활·뷰티·식품',
  global: '해외 직구',
};

const s = (id, name, group, domain, searchUrl, opts = {}) => ({
  id, name, group, domain, searchUrl,
  access: opts.access ?? 'web',
  provider: opts.provider ?? (opts.access === 'limited' ? null : 'exa'),
  market: opts.market ?? 'new',
  trust: opts.trust ?? 70,
  overseas: Boolean(opts.overseas),
  categories: opts.categories ?? ['all'],
  limitation: opts.limitation ?? null,
  authenticityCheck: Boolean(opts.authenticityCheck),
  officialStore: Boolean(opts.officialStore),
});

export const SITES = [
  // 종합 쇼핑몰 ---------------------------------------------------------
  s('naver', '네이버쇼핑', 'general', 'shopping.naver.com', 'https://search.shopping.naver.com/search/all?query={q}',
    { access: 'api', provider: 'naver', market: 'mixed', trust: 80,
      limitation: null }),
  s('coupang', '쿠팡', 'general', 'coupang.com', 'https://www.coupang.com/np/search?q={q}',
    { access: 'limited', trust: 82,
      limitation: '쿠팡 상품 API는 쿠팡 파트너스 승인이 필요하고, 웹 검색 색인이 차단되어 있어 고르다 안에서 직접 검색할 수 없어요. 바로가기로 확인해 주세요.' }),
  s('gmarket', 'G마켓', 'general', 'gmarket.co.kr', 'https://www.gmarket.co.kr/n/search?keyword={q}', { trust: 75 }),
  s('auction', '옥션', 'general', 'auction.co.kr', 'https://browse.auction.co.kr/search?keyword={q}', { trust: 75 }),
  s('11st', '11번가', 'general', '11st.co.kr', 'https://search.11st.co.kr/pc/total-search?kwd={q}', { trust: 75 }),
  s('ssg', 'SSG.COM', 'general', 'ssg.com', 'https://www.ssg.com/search.ssg?query={q}', { trust: 82 }),
  s('lotteon', '롯데ON', 'general', 'lotteon.com', 'https://www.lotteon.com/search/search/search.ecn?render=search&platform=pc&q={q}', { trust: 80 }),

  // 중고 거래 -----------------------------------------------------------
  s('daangn', '당근', 'used', 'daangn.com', 'https://www.daangn.com/kr/buy-sell/?search={q}',
    { market: 'used', trust: 45, categories: ['all'],
      limitation: '당근은 동네 기반 서비스라 공개 웹에 노출된 일부 매물만 검색돼요. 내 동네 매물은 앱에서 확인해 주세요.' }),
  s('joongna', '중고나라', 'used', 'joongna.com', 'https://web.joongna.com/search/{q}', { market: 'used', trust: 45 }),
  s('bunjang', '번개장터', 'used', 'bunjang.co.kr', 'https://m.bunjang.co.kr/search/products?q={q}', { market: 'used', trust: 50 }),
  s('fruits', '후루츠패밀리', 'used', 'fruitsfamily.com', 'https://fruitsfamily.com/search/{q}',
    { market: 'used', trust: 55, categories: ['fashion'] }),

  // 리셀 ----------------------------------------------------------------
  s('kream', 'KREAM', 'resale', 'kream.co.kr', 'https://kream.co.kr/search?keyword={q}',
    { market: 'resale', trust: 85, authenticityCheck: true, categories: ['fashion', 'electronics'],
      limitation: 'KREAM은 시세가 실시간으로 바뀌어 웹 검색 결과의 가격이 현재 즉시구매가와 다를 수 있어요.' }),
  s('stockx', 'StockX', 'resale', 'stockx.com', 'https://stockx.com/search?s={q}',
    { market: 'resale', trust: 80, overseas: true, authenticityCheck: true, categories: ['fashion', 'electronics'] }),
  s('goat', 'GOAT', 'resale', 'goat.com', 'https://www.goat.com/search?query={q}',
    { market: 'resale', trust: 78, overseas: true, authenticityCheck: true, categories: ['fashion'] }),

  // 가격 비교 -----------------------------------------------------------
  s('danawa', '다나와', 'compare', 'danawa.com', 'https://search.danawa.com/dsearch.php?query={q}',
    { market: 'compare', trust: 80, categories: ['electronics', 'instrument', 'living'] }),
  s('enuri', '에누리', 'compare', 'enuri.com', 'https://www.enuri.com/search.jsp?keyword={q}',
    { market: 'compare', trust: 78 }),

  // 패션 ----------------------------------------------------------------
  s('musinsa', '무신사', 'fashion', 'musinsa.com', 'https://www.musinsa.com/search/goods?keyword={q}', { trust: 82, categories: ['fashion'] }),
  s('29cm', '29CM', 'fashion', '29cm.co.kr', 'https://www.29cm.co.kr/search?keyword={q}', { trust: 80, categories: ['fashion', 'living'] }),
  s('wconcept', 'W컨셉', 'fashion', 'wconcept.co.kr', 'https://display.wconcept.co.kr/search?keyword={q}', { trust: 80, categories: ['fashion'] }),
  s('ably', '에이블리', 'fashion', 'a-bly.com', 'https://m.a-bly.com/search?keyword={q}',
    { access: 'limited', trust: 70, categories: ['fashion'],
      limitation: '에이블리는 앱 중심 서비스라 웹 검색으로 상품 페이지가 거의 노출되지 않아요.' }),
  s('zigzag', '지그재그', 'fashion', 'zigzag.kr', 'https://zigzag.kr/search?keyword={q}',
    { access: 'limited', trust: 70, categories: ['fashion'],
      limitation: '지그재그는 앱 중심 서비스라 웹 검색으로 상품 페이지가 거의 노출되지 않아요.' }),

  // 전자제품 ------------------------------------------------------------
  s('compuzone', '컴퓨존', 'electronics', 'compuzone.co.kr', 'https://www.compuzone.co.kr/search/search.htm?SearchProductKey={q}', { trust: 82, categories: ['electronics'] }),
  s('himart', '하이마트', 'electronics', 'e-himart.co.kr', 'https://www.e-himart.co.kr/app/search/totalSearch?query={q}', { trust: 85, categories: ['electronics'] }),
  s('etland', '전자랜드', 'electronics', 'etlandmall.co.kr', 'https://www.etlandmall.co.kr/search/search.do?searchTerm={q}', { trust: 83, categories: ['electronics'] }),

  // 악기 ----------------------------------------------------------------
  s('schoolmusic', '스쿨뮤직', 'instrument', 'schoolmusic.co.kr', 'https://www.schoolmusic.co.kr/shop/search_result.php?search_str={q}', { trust: 85, categories: ['instrument'] }),
  s('musicforce', '뮤직포스', 'instrument', 'musicforce.co.kr', 'https://www.musicforce.co.kr/shop/search_result.php?search_str={q}', { trust: 83, categories: ['instrument'] }),
  s('soundcat', '사운드캣', 'instrument', 'soundcat.com', 'https://www.soundcat.com/search?q={q}', { trust: 80, categories: ['instrument'] }),

  // 생활·뷰티·식품 ------------------------------------------------------
  s('ohou', '오늘의집', 'living', 'ohou.se', 'https://ohou.se/search/index?query={q}', { trust: 80, categories: ['living'] }),
  s('oliveyoung', '올리브영', 'living', 'oliveyoung.co.kr', 'https://www.oliveyoung.co.kr/store/search/getSearchMain.do?query={q}', { trust: 85, categories: ['beauty'] }),
  s('kurly', '컬리', 'living', 'kurly.com', 'https://www.kurly.com/search?sword={q}', { trust: 85, categories: ['food', 'beauty', 'living'] }),
  s('ikea', '이케아', 'living', 'ikea.com', 'https://www.ikea.com/kr/ko/search/?q={q}', { trust: 88, officialStore: true, categories: ['living'] }),

  // 해외 직구 -----------------------------------------------------------
  s('ebay', 'eBay', 'global', 'ebay.com', 'https://www.ebay.com/sch/i.html?_nkw={q}',
    { access: 'api', provider: 'ebay', market: 'mixed', trust: 65, overseas: true }),
  s('amazon', 'Amazon', 'global', 'amazon.com', 'https://www.amazon.com/s?k={q}',
    { trust: 78, overseas: true,
      limitation: 'Amazon 상품 API(PA-API)는 제휴 승인이 필요해 웹 검색으로만 찾아요. 가격은 원문에서 확인해 주세요.' }),
  s('aliexpress', 'AliExpress', 'global', 'aliexpress.com', 'https://www.aliexpress.com/wholesale?SearchText={q}', { trust: 50, overseas: true }),
  s('temu', 'Temu', 'global', 'temu.com', 'https://www.temu.com/search_result.html?search_key={q}',
    { access: 'limited', trust: 45, overseas: true,
      limitation: 'Temu는 공개 API가 없고 상품 페이지가 웹 검색에 거의 노출되지 않아요.' }),
  s('mercari', '메루카리', 'global', 'jp.mercari.com', 'https://jp.mercari.com/search?keyword={q}', { market: 'used', trust: 50, overseas: true }),
  s('rakuten', '라쿠텐', 'global', 'rakuten.co.jp', 'https://search.rakuten.co.jp/search/mall/{q}/', { trust: 70, overseas: true }),
  s('taobao', '타오바오', 'global', 'taobao.com', 'https://s.taobao.com/search?q={q}',
    { access: 'limited', trust: 45, overseas: true,
      limitation: '타오바오는 로그인 없이 검색 결과를 볼 수 없어 고르다 안에서 검색할 수 없어요.' }),
];

export const siteById = new Map(SITES.map((x) => [x.id, x]));

export function siteForUrl(rawUrl) {
  let host;
  try { host = new URL(rawUrl).hostname.toLowerCase(); } catch { return null; }
  return SITES.find((x) => host === x.domain || host.endsWith('.' + x.domain)) ?? null;
}

// 네이버 API 결과의 mallName 을 카탈로그 판매처와 연결 (신뢰도 기준점 산출용)
const MALL_ALIASES = {
  '쿠팡': 'coupang', 'G마켓': 'gmarket', '지마켓': 'gmarket', '옥션': 'auction', '11번가': '11st',
  'SSG닷컴': 'ssg', 'SSG.COM': 'ssg', '신세계몰': 'ssg', '이마트몰': 'ssg', '롯데ON': 'lotteon', '롯데온': 'lotteon',
  '무신사': 'musinsa', '29CM': '29cm', 'W컨셉': 'wconcept', '하이마트': 'himart', '롯데하이마트': 'himart',
  '전자랜드': 'etland', '컴퓨존': 'compuzone', '스쿨뮤직': 'schoolmusic', '뮤직포스': 'musicforce',
  '오늘의집': 'ohou', '올리브영': 'oliveyoung', '컬리': 'kurly', '번개장터': 'bunjang', '중고나라': 'joongna',
};
export function siteForMallName(mallName = '') {
  const id = MALL_ALIASES[mallName.trim()];
  return id ? siteById.get(id) : null;
}

export function searchLink(site, query) {
  return site.searchUrl ? site.searchUrl.replace('{q}', encodeURIComponent(query)) : `https://${site.domain}`;
}

/** 분석된 조건에 맞춰 이번 검색에 사용할 판매처 목록을 고릅니다. */
export function selectSites(parsed) {
  const cat = parsed.category || 'general';
  const cond = parsed.condition || 'any';
  return SITES.filter((site) => {
    if (cond === 'new' && (site.market === 'used')) return false;
    if (cond === 'used' && site.market === 'new') return false;
    if (cond === 'resale' && !['resale', 'mixed', 'compare'].includes(site.market)) return false;
    if (parsed.includeOverseas === false && site.overseas) return false;
    if (site.categories.includes('all')) return true;
    if (site.group === 'general' || site.group === 'compare') return true;
    return site.categories.includes(cat);
  });
}
