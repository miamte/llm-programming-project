import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { coupangProvider, coupangAuthHeader } from '../src/providers/coupang.js';
import { extractJpyPrice } from '../src/core/product.js';
import { selectSites } from '../src/sites/catalog.js';
import { runSearch } from '../src/core/searchService.js';
import { loadConfig } from '../src/config.js';

test('쿠팡 CEA 서명 형식', () => {
  const now = new Date('2026-12-05T18:06:27.000Z');
  const h = coupangAuthHeader({ method: 'GET', path: '/p', query: 'keyword=a&limit=10', accessKey: 'AK', secretKey: 'SK', now });
  const sig = crypto.createHmac('sha256', 'SK').update('261205T180627ZGET/pkeyword=a&limit=10').digest('hex');
  assert.equal(h, `CEA algorithm=HmacSHA256, access-key=AK, signed-date=261205T180627Z, signature=${sig}`);
});

const coupangBody = { rCode: '0', rMessage: '', data: { productData: [
  { productId: 1, productName: '콜트 일렉기타 G110', productPrice: 289000, productImage: 'https://thumbnail.coupangcdn.com/a.jpg', productUrl: 'https://link.coupang.com/re/AFFSDP?pageKey=1', isRocket: true, isFreeShipping: true, categoryName: '악기' },
] } };

test('쿠팡 파트너스 검색 결과 → 상품 (공식 가격·이미지, 페이지 재확인 안 함)', async () => {
  const cfg = { ...loadConfig({}), coupangAccessKey: 'AK', coupangSecretKey: 'SK' };
  let seen;
  const fetchImpl = async (url, init) => { seen = { url: String(url), auth: init.headers.authorization }; return new Response(JSON.stringify(coupangBody)); };
  const [p] = await coupangProvider.search({ query: '일렉기타 테스트1', parsed: {}, cfg, fetchImpl });
  assert.match(seen.url, /api-gateway\.coupang\.com\/v2\/providers\/affiliate_open_api\/apis\/openapi\/products\/search\?keyword=/);
  assert.match(seen.auth, /^CEA algorithm=HmacSHA256, access-key=AK, signed-date=\d{6}T\d{6}Z, signature=[0-9a-f]{64}$/);
  assert.equal(p.price, 289000);
  assert.equal(p.shippingFee, 0);
  assert.equal(p.fieldSources.price, 'api');
  assert.equal(p.image, 'https://thumbnail.coupangcdn.com/a.jpg');
  assert.equal(p.verification.state, 'api');
});

test('쿠팡 오류 응답·키 없음 처리', async () => {
  const cfg = { ...loadConfig({}), coupangAccessKey: 'AK', coupangSecretKey: 'SK' };
  await assert.rejects(coupangProvider.search({ query: '한도 테스트', cfg, fetchImpl: async () => new Response(JSON.stringify({ rCode: '1', rMessage: 'Request limit exceeded' })) }), (e) => e.code === 'rate_limit');
  await assert.rejects(coupangProvider.search({ query: 'x', cfg: loadConfig({}) }), (e) => e.code === 'not_configured');
  const d = await runSearch({ text: '일렉기타', cfg: { ...loadConfig({}), verifyPages: false }, fetchImpl: async () => new Response('{}') });
  assert.equal(d.coverage.find((c) => c.id === 'coupang').state, 'not_configured');
});

test('엔화 가격 추출, 중고 검색에서 가격비교 사이트 제외', () => {
  assert.equal(extractJpyPrice('iPhone 15 128GB ¥68,000 送料込み'), 68000);
  assert.equal(extractJpyPrice('価格 45,800円'), 45800);
  assert.equal(extractJpyPrice('Price: 52000 JPY'), 52000);
  assert.equal(extractJpyPrice('15 Pro'), null);
  const ids = selectSites({ category: 'electronics', condition: 'used' }).map((s) => s.id);
  assert.ok(!ids.includes('danawa') && !ids.includes('enuri'));
  assert.ok(selectSites({ category: 'electronics', condition: 'any' }).some((s) => s.id === 'danawa'));
});
