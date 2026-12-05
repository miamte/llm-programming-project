import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProductPage, checkPage, verifyProducts } from '../src/core/verify.js';
import { makeProduct } from '../src/core/product.js';
import { hardFilter } from '../src/core/scoring.js';

const html = (head, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`;

test('JSON-LD 상품 정보에서 이미지·가격·평점 추출', () => {
  const r = parseProductPage(html(ld({ '@context': 'https://schema.org', '@type': 'Product', name: '펜더 스트라토캐스터', image: ['https://img.example.com/a.jpg'], brand: { name: 'Fender' }, aggregateRating: { ratingValue: '4.7', reviewCount: '31' }, offers: { '@type': 'Offer', price: '1290000', priceCurrency: 'KRW', availability: 'https://schema.org/InStock' } })), 'https://shop.example.com/p/1');
  assert.equal(r.state, 'ok');
  assert.equal(r.image, 'https://img.example.com/a.jpg');
  assert.equal(r.price, 1290000);
  assert.equal(r.rating, 4.7);
  assert.equal(r.reviewCount, 31);
  assert.equal(r.brand, 'Fender');
});

test('@graph 안의 상품과 품절 표시', () => {
  const r = parseProductPage(html(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', name: 'x', offers: { price: 10, priceCurrency: 'USD', availability: 'http://schema.org/OutOfStock' } }] })), 'https://a.com/p');
  assert.equal(r.state, 'soldout');
  assert.equal(r.price, null);
  assert.deepEqual(r.foreignPrice, { value: 10, currency: 'USD' });
});

test('og 메타 태그만 있는 페이지, 상대 경로·http 이미지는 처리', () => {
  const r = parseProductPage(html('<meta property="og:title" content="중고 기타"><meta property="og:image" content="/img/g.png"><meta property="product:price:amount" content="350000"><meta property="product:price:currency" content="KRW">'), 'https://used.example.com/item/9');
  assert.equal(r.image, 'https://used.example.com/img/g.png');
  assert.equal(r.price, 350000);
  const r2 = parseProductPage(html('<meta property="og:image" content="http://insecure.example.com/a.jpg">'), 'https://x.com/1');
  assert.equal(r2.image, null);
});

test('삭제된 상품·거래완료 표시 감지', () => {
  assert.equal(parseProductPage(html('<title>쇼핑몰</title><meta name="description" content="삭제된 상품입니다.">'), 'https://a.com/p').state, 'removed');
  assert.equal(parseProductPage(html('<title>[거래완료] 깁슨 레스폴</title>'), 'https://a.com/p').state, 'soldout');
  assert.equal(parseProductPage(html('<title>깁슨 레스폴</title>', '<p>품절 시 알림 받기</p>'), 'https://a.com/p').state, 'ok');
});

test('404·차단·시간 초과 처리', async () => {
  assert.equal((await checkPage('https://a.com/p/1', { fetchImpl: async () => new Response('', { status: 404 }) })).state, 'removed');
  assert.equal((await checkPage('https://a.com/p/1', { fetchImpl: async () => new Response('', { status: 403 }) })).state, 'unverified');
  const slow = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
  const r = await checkPage('https://a.com/p/1', { fetchImpl: slow, timeoutMs: 20 });
  assert.equal(r.state, 'unverified');
  assert.equal(r.reason, '시간 초과');
  // 상품 페이지가 홈으로 이동하면 삭제된 것으로 봅니다.
  const redirected = async () => Object.defineProperty(new Response('<html></html>', { headers: { 'content-type': 'text/html' } }), 'url', { value: 'https://a.com/' });
  assert.equal((await checkPage('https://a.com/p/1', { fetchImpl: redirected })).state, 'removed');
});

test('verifyProducts: 정보 보강, 삭제 상품은 필수 조건에서 제외', async () => {
  const a = makeProduct({ url: 'https://a.com/p/1', title: '기타 A', siteName: 'A', provider: 'exa', price: 500000, fieldSources: { price: 'text' } });
  const b = makeProduct({ url: 'https://a.com/p/2', title: '기타 B', siteName: 'A', provider: 'exa' });
  const c = makeProduct({ url: 'https://a.com/p/3', title: '기타 C', siteName: 'A', provider: 'exa' });
  const pages = {
    'https://a.com/p/1': html('<meta property="og:image" content="https://a.com/1.jpg"><meta property="product:price:amount" content="480000"><meta property="product:price:currency" content="KRW">'),
    'https://a.com/p/2': html(ld({ '@type': 'Product', offers: { price: 99.5, priceCurrency: 'USD' } })),
  };
  const fetchImpl = async (url) => (pages[url] ? new Response(pages[url], { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('', { status: 410 }));
  const stats = await verifyProducts([a, b, c], { fetchImpl, fx: { rate: 1400, label: '테스트 환율' } });
  assert.deepEqual(stats, { checked: 3, enriched: 2, removed: 1, unverified: 0 });
  assert.equal(a.image, 'https://a.com/1.jpg');
  assert.equal(a.price, 480000);
  assert.equal(a.fieldSources.price, 'page');
  assert.equal(a.totalCost, 480000);
  assert.equal(b.price, 139300);
  assert.deepEqual(b.originalPrice, { value: 99.5, currency: 'USD' });
  assert.equal(c.verification.state, 'removed');
  assert.equal(hardFilter(c, {}).ok, false);
  assert.match(hardFilter(c, {}).reason, /삭제/);
});

test('숨은 404 템플릿 문구로 판매 중 상품을 삭제로 오판하지 않음 (중고나라 회귀)', () => {
  const body = '<div style="display:none"><p>페이지를 찾을 수 없습니다.</p></div><h1>일렉기타 + 기타케이스 세트</h1>';
  const live = parseProductPage(html('<title>일렉기타 + 기타케이스 세트 | 중고나라</title>' + '<script id="__NEXT_DATA__">{"productStatus":0}</script>', body), 'https://web.joongna.com/product/221700841');
  assert.equal(live.state, 'ok');
  const sold = parseProductPage(html('<title>쉑터 C-1 | 중고나라</title><script id="__NEXT_DATA__">{"product":{"productStatus":3}}</script>', body), 'https://web.joongna.com/product/1');
  assert.equal(sold.state, 'soldout');
  // 일반 사이트도 본문 깊숙한 문구가 아니라 제목·설명·h1 기준으로만 판단
  assert.equal(parseProductPage(html('<title>상품</title>', body.replace('<h1>일렉기타 + 기타케이스 세트</h1>', '')), 'https://a.com/p').state, 'ok');
  assert.equal(parseProductPage(html('<title>쇼핑몰</title>', '<h1>삭제된 상품입니다</h1>'), 'https://a.com/p').state, 'removed');
});
