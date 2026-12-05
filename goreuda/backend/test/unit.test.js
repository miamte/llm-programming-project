import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWithRules, parseBudget } from '../src/llm/ruleParser.js';
import { extractKrwPrice, detectMarket, isLikelyListingUrl, makeProduct } from '../src/core/product.js';
import { dedupeProducts, canonicalUrl, groupSameModel } from '../src/core/dedupe.js';
import { rankProducts, hardFilter } from '../src/core/scoring.js';
import { criteriaFor } from '../src/core/criteria.js';
import { selectSites } from '../src/sites/catalog.js';

test('규칙 분석: 예산·상태·카테고리 추출', () => {
  const a = parseWithRules('100만 원 이하의 일렉기타를 추천해 줘.');
  assert.equal(a.budgetMax, 1_000_000);
  assert.equal(a.category, 'instrument');
  assert.equal(a.searchQuery, '일렉기타');

  const b = parseWithRules('음질이 좋고 착용감이 편한 무선 헤드폰을 찾아줘.');
  assert.equal(b.searchQuery, '무선 헤드폰');
  assert.ok(b.emphasis.includes('performance') && b.emphasis.includes('usability'));

  const c = parseWithRules('상태 좋은 중고 아이폰 16을 찾아줘.');
  assert.equal(c.condition, 'used');
  assert.equal(c.productType, '아이폰 16');

  assert.deepEqual(parseBudget('30~50만원 사이 모니터'), { budgetMin: 300_000, budgetMax: 500_000 });
  assert.deepEqual(parseBudget('20만원대 러닝화'), { budgetMin: 200_000, budgetMax: 299_999 });
});

test('가격·상태 추출은 명확한 표기만 인정', () => {
  assert.equal(extractKrwPrice('판매가 1,290,000원 무료배송'), 1_290_000);
  assert.equal(extractKrwPrice('65만원에 팝니다'), 650_000);
  assert.equal(extractKrwPrice('모델 2024 버전'), null);
  assert.equal(detectMarket('S급 중고 판매'), 'used');
  assert.equal(detectMarket('뉴발란스 993'), 'unknown');
  assert.equal(isLikelyListingUrl('https://m.bunjang.co.kr/products/123'), true);
  assert.equal(isLikelyListingUrl('https://www.musinsa.com/search/goods?keyword=a'), false);
});

const P = (o) => makeProduct({ provider: 'exa', siteName: '테스트몰', siteId: 'gmarket', market: 'new', fieldSources: { price: 'api', market: 'api' }, ...o });

test('중복 제거: 추적 파라미터·모바일 도메인 정규화', () => {
  assert.equal(canonicalUrl('https://m.bunjang.co.kr/products/1?utm_source=x'), canonicalUrl('https://bunjang.co.kr/products/1'));
  const { products, removed } = dedupeProducts([
    P({ title: 'A', url: 'https://a.com/products/1?utm_source=x', price: 1000 }),
    P({ title: 'A', url: 'https://www.a.com/products/1', price: 1000, image: 'i.jpg' }),
    P({ title: 'B', url: 'https://a.com/products/2', price: 2000 }),
  ]);
  assert.equal(products.length, 2);
  assert.equal(removed, 1);
  assert.equal(products.find((p) => p.title === 'A').image, 'i.jpg'); // 정보가 많은 쪽 유지
});

test('같은 모델 묶기', () => {
  const list = [
    P({ title: '테스트 TST-100 일렉기타 블랙', url: 'https://a.com/products/1', price: 1 }),
    P({ title: '[무료배송] 테스트 TST-100 일렉기타 블랙', url: 'https://b.com/products/1', price: 2 }),
    P({ title: '완전히 다른 상품 XYZ', url: 'https://c.com/products/1', price: 3 }),
  ];
  const groups = groupSameModel(list);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].members.length, 2);
});

test('필수 조건 필터', () => {
  const parsed = { budgetMax: 100_000, condition: 'new', excludeBrands: ['나쁜브랜드'] };
  assert.equal(hardFilter(P({ title: 'x', url: 'https://a.com/p/1', price: 200_000 }), parsed).ok, false);
  assert.equal(hardFilter(P({ title: 'x', url: 'https://a.com/p/1', price: 90_000, market: 'used' }), parsed).ok, false);
  assert.equal(hardFilter(P({ title: '나쁜브랜드 x', url: 'https://a.com/p/1', price: 90_000 }), parsed).ok, false);
  assert.equal(hardFilter(P({ title: 'ok', url: 'https://a.com/p/1', price: 90_000 }), parsed).ok, true);
});

test('추천 점수: 100점 만점, 가격 가중치에 반응, 확인 불가 항목 표시', () => {
  const parsed = { budgetMax: 1_000_000, budgetMin: null, condition: 'any', brands: [], excludeBrands: [], category: 'instrument' };
  const items = [
    P({ title: '싼 상품', url: 'https://a.com/products/1', price: 300_000 }),
    P({ title: '비싼 상품', url: 'https://a.com/products/2', price: 900_000 }),
    P({ title: '가격 모름', url: 'https://a.com/products/3', price: null }),
  ];
  const { ranked, needsCheck } = rankProducts(items, parsed, { price: 5, quality: 1 });
  assert.equal(ranked.length, 2);
  assert.equal(needsCheck.length, 1); // 예산이 있는데 가격을 모르면 순위에서 빼고 확인 필요로 분류
  assert.equal(ranked[0].title, '싼 상품');
  for (const r of ranked) {
    assert.ok(r.score >= 0 && r.score <= 100);
    const q = r.breakdown.find((b) => b.key === 'quality');
    assert.equal(q.score, null); // 근거 없으면 null (임의 생성 금지)
    assert.equal(q.basis, 'unknown');
  }
});

test('분야별 평가 항목이 달라짐', () => {
  const inst = criteriaFor('instrument').map((c) => c.key);
  const food = criteriaFor('food').map((c) => c.key);
  assert.ok(!food.includes('design'));
  assert.ok(inst.includes('quality'));
  const used = criteriaFor('electronics', 'used').find((c) => c.key === 'condition');
  assert.equal(used.weight, 5);
});

test('판매처 선택: 중고 조건이면 새상품 전용몰 제외', () => {
  const ids = selectSites({ category: 'electronics', condition: 'used' }).map((s) => s.id);
  assert.ok(ids.includes('bunjang'));
  assert.ok(!ids.includes('himart'));
  const domestic = selectSites({ category: 'general', condition: 'any', includeOverseas: false }).map((s) => s.id);
  assert.ok(!domestic.includes('ebay'));
});

import { ruleRelevance } from '../src/core/relevance.js';
import { getUsdKrw } from '../src/core/fx.js';

test('규칙 관련성: 액세서리·다른 상품 제외, 증정 세트는 유지', () => {
  const parsed = { productType: '일렉기타' };
  const mk = (title, snippet = '') => ({ title, snippet, overseas: false });
  assert.equal(ruleRelevance(mk('BOSS 멀티이펙터 GT-1'), parsed).ok, false);
  assert.equal(ruleRelevance(mk('기타 앰프 멀티이펙트 일괄'), parsed).ok, false);
  assert.equal(ruleRelevance(mk('콜트 일렉기타 G110 (헤드폰앰프 증정)'), parsed).ok, true);
  assert.equal(ruleRelevance(mk('아리아 STG-003', '입문용 일렉 기타 블랙'), parsed).ok, true);
  assert.equal(ruleRelevance(mk('헥스 일렉기타 E100 STD 입문용 공연용 헤드폰앰프까지'), parsed).ok, true);
  assert.equal(ruleRelevance(mk('헥스 일렉기타 E100 STD 입문용 공연용 헤드폰앰프'), parsed).ok, true);
  assert.equal(ruleRelevance(mk('일렉기타 케이블 3m'), parsed).ok, false);
  const swing = ruleRelevance(mk('스윙 S-2 PLUS SE TBL'), parsed);
  assert.equal(swing.ok, true);
  assert.equal(swing.typeUnverified, true);
  assert.equal(ruleRelevance({ title: 'Fender Player Stratocaster', snippet: '', overseas: true }, parsed).ok, true);
});

test('검색결과 페이지는 상품 페이지로 보지 않음', () => {
  assert.equal(isLikelyListingUrl('https://www.daangn.com/kr/buy-sell/?search=일렉기타'), false);
  assert.equal(isLikelyListingUrl('https://www.daangn.com/kr/buy-sell/일렉기타-abc123/'), true);
  assert.equal(isLikelyListingUrl('https://item.gmarket.co.kr/Item?goodsCode=3483969309'), true);
});

test('환율: 설정값 우선, API 실패 시 null', async () => {
  assert.equal((await getUsdKrw({ usdKrw: 1400 })).rate, 1400);
  assert.equal(await getUsdKrw({ usdKrw: null }, async () => { throw new Error('offline'); }), null);
  const fx = await getUsdKrw({ usdKrw: null }, async () => new Response(JSON.stringify({ result: 'success', rates: { KRW: 1391.5 }, time_last_update_utc: 'Fri, 04 Dec 2026 00:02:31 +0000' })));
  assert.equal(fx.rate, 1391.5);
  assert.match(fx.label, /ExchangeRate-API/);
});

import { extractUsdPrice, extractRating } from '../src/core/product.js';
test('해외 가격·평점 추출 (Exa 정리본 형식)', () => {
  const t = '## Pricing & Reviews Price: 149.99 USD. Rated 4.6 from 2605 reviews.';
  assert.equal(extractUsdPrice(t), 149.99);
  assert.deepEqual(extractRating(t), { rating: 4.6, count: 2605 });
  assert.equal(extractUsdPrice('now $1,299.00 only'), 1299);
  assert.equal(extractKrwPrice('Price: 239000 KRW'), 239000);
  assert.equal(extractRating('no rating here'), null);
});

test('회귀: 상품 종류 미확인 결과도 예산 하한을 지켜야 하고 순위가 낮아야 함', () => {
  const parsed = { productType: '기타', budgetMin: 1_000_000, budgetMax: null, condition: 'any', brands: [], excludeBrands: [], category: 'instrument' };
  const items = [
    P({ title: '프리미엄 딸깍이 키링 9구', url: 'https://a.com/products/1', price: 5_600 }),
    P({ title: '오타마톤 디럭스', url: 'https://a.com/products/2', price: 1_200_000 }),
    P({ title: '야마하 PAC611VFM 일렉기타', url: 'https://a.com/products/3', price: 1_500_000 }),
    P({ title: 'LTD Arrow-1000 일렉기타', url: 'https://a.com/products/4', price: 2_650_000 }),
  ];
  const { ranked, excluded } = rankProducts(items, parsed, { price: 4, sellerTrust: 3, condition: 2 });
  assert.ok(excluded.some((e) => e.title.includes('키링') && /하한/.test(e.excludedReason)));
  assert.equal(ranked[ranked.length - 1].title, '오타마톤 디럭스'); // 종류 미확인 → 맨 아래
  assert.ok(ranked[0].title.includes('일렉기타'));
  const q = parseWithRules('100만원 이상 기타');
  assert.equal(q.searchQuery, '기타 악기');
  assert.equal(q.productType, '기타');
  assert.equal(q.budgetMin, 1_000_000);
});
