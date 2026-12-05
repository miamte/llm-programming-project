import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serpapiProvider, mapSource } from '../src/providers/serpapi.js';
import { runSearch } from '../src/core/searchService.js';
import { loadConfig } from '../src/config.js';

const body = { shopping_results: [
  { title: '콜트 G110 일렉기타 입문용', product_link: 'https://www.google.com/shopping/product/1', source: '쿠팡', price: '₩239,000', extracted_price: 239000, thumbnail: 'https://encrypted-tbn0.gstatic.com/a.jpg', delivery: '무료 배송', rating: 4.6, reviews: 120 },
  { title: '데임 일렉기타 SE', link: 'https://smartstore.naver.com/shop/products/123', source: '네이버 스마트스토어', price: '₩189,000', extracted_price: 189000, thumbnail: 'https://encrypted-tbn0.gstatic.com/b.jpg' },
  { title: 'Squier Sonic Stratocaster', product_link: 'https://www.google.com/shopping/product/3', source: 'Some US Shop', price: '$199.99', extracted_price: 199.99 },
] };

test('구글 쇼핑 결과 → 판매처 매핑, 원화만 가격 인정, 사진 포함', async () => {
  const usage = { month: new Date().toISOString().slice(0, 7), count: 0 };
  const cfg = { ...loadConfig({}), serpapiKey: 'K', serpapiUsage: usage };
  let calledUrl;
  const items = await serpapiProvider.search({ query: '일렉기타 구글1', cfg, fetchImpl: async (u) => { calledUrl = String(u); return new Response(JSON.stringify(body)); } });
  assert.match(calledUrl, /engine=google_shopping/);
  assert.match(calledUrl, /gl=kr/);
  assert.equal(items.length, 3);
  assert.equal(items[0].siteId, 'coupang');
  assert.equal(items[0].price, 239000);
  assert.equal(items[0].shippingFee, 0);
  assert.equal(items[0].image, 'https://encrypted-tbn0.gstatic.com/a.jpg');
  assert.equal(items[1].siteId, 'smartstore');
  assert.equal(items[1].url, 'https://smartstore.naver.com/shop/products/123');
  assert.equal(items[2].siteId, 'googleshop');
  assert.equal(items[2].price, null); // 달러 가격은 원화로 확인되지 않아 비움
  assert.equal(usage.count, 1);
  // 같은 검색어는 재사용 → 사용량 증가 없음
  await serpapiProvider.search({ query: '일렉기타 구글1', cfg, fetchImpl: async () => { throw new Error('호출되면 안 됨'); } });
  assert.equal(usage.count, 1);
});

test('월 무료 한도에 닿으면 호출하지 않음', async () => {
  const cfg = { ...loadConfig({}), serpapiKey: 'K', serpapiMonthlyLimit: 5, serpapiUsage: { month: new Date().toISOString().slice(0, 7), count: 5 } };
  await assert.rejects(serpapiProvider.search({ query: '한도 테스트', cfg, fetchImpl: async () => { throw new Error('호출되면 안 됨'); } }), (e) => e.code === 'quota');
});

test('판매처 이름 매핑', () => {
  assert.equal(mapSource('쿠팡').id, 'coupang');
  assert.equal(mapSource('11번가').id, '11st');
  assert.equal(mapSource('G마켓').id, 'gmarket');
  assert.equal(mapSource('어떤 쇼핑몰'), null);
});

test('구글 쇼핑으로 찾은 쿠팡 상품은 판매처 현황에서 검색됨으로 표시', async () => {
  const cfg = { ...loadConfig({}), serpapiKey: 'K', serpapiUsage: { month: new Date().toISOString().slice(0, 7), count: 0 }, verifyPages: false };
  const fetchImpl = async (u) => (String(u).includes('serpapi.com') ? new Response(JSON.stringify(body)) : new Response('{}', { status: 500 }));
  const d = await runSearch({ text: '일렉기타 추천', cfg, fetchImpl });
  const cp = d.coverage.find((c) => c.id === 'coupang');
  assert.equal(cp.state, 'searched');
  assert.ok(cp.count >= 1);
  assert.ok(d.results.some((p) => p.siteId === 'coupang' && p.image));
});

test('구글 쇼핑 액세서리·다른 상품 제외, 모델명 뒤 구성품은 허용', async () => {
  const { hardFilter } = await import('../src/core/scoring.js');
  const { makeProduct } = await import('../src/core/product.js');
  const parsed = { productType: '일렉기타', category: 'instrument' };
  const mk = (title, provider = 'serpapi') => makeProduct({ title, url: `https://x.com/${encodeURIComponent(title)}`, siteName: 'x', provider });
  assert.equal(hardFilter(mk('일렉기타걸이 조립식 거치대'), parsed).ok, false);
  assert.equal(hardFilter(mk('케라스타즈 헤어오일'), parsed).ok, false);
  assert.equal(hardFilter(mk('기타 교본 일렉기타 입문'), parsed).ok, false);
  assert.equal(hardFilter(mk('헥스 일렉기타 E100 STD 헤드폰앰프'), parsed).ok, true);
  assert.equal(hardFilter(mk('콜트 G100 일렉기타'), parsed).ok, true);
  // Exa 결과는 종류 단어가 없어도 '확인 필요'로 남김 (기존 동작)
  assert.equal(hardFilter(mk('스윙 SS-2 블랙', 'exa'), parsed).ok, true);
});
