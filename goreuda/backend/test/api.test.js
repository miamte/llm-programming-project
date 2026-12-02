// 전체 파이프라인 통합 테스트
// 외부 API(네이버·Exa·Claude)는 공식 응답 형식을 흉내 내는 테스트 대역으로 대체합니다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { openStore } from '../src/store/db.js';
import { loadConfig } from '../src/config.js';

const naverFixture = JSON.parse(fs.readFileSync(new URL('./fixtures/naver-shop.json', import.meta.url)));
const exaFixture = JSON.parse(fs.readFileSync(new URL('./fixtures/exa-search.json', import.meta.url)));

const calls = { naver: 0, exa: 0, claude: 0 };
const fakeFetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith('https://openapi.naver.com/')) {
    calls.naver++;
    assert.equal(init.headers['X-Naver-Client-Id'], 'naver-id'); // 키는 서버에서만 붙음
    return new Response(JSON.stringify(naverFixture), { status: 200 });
  }
  if (u.startsWith('https://api.exa.ai/')) {
    calls.exa++;
    const body = JSON.parse(init.body);
    assert.ok(Array.isArray(body.includeDomains) && body.includeDomains.length > 0);
    return new Response(JSON.stringify(exaFixture), { status: 200 });
  }
  throw new Error('unexpected url ' + u);
};

// Claude Messages API 대역
let claudeServer, claudeUrl;
function claudeHandler(req, res) {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    calls.claude++;
    const body = JSON.parse(raw);
    const system = typeof body.system === 'string' ? body.system : JSON.stringify(body.system);
    const userText = body.messages[0].content;
    let out;
    if (system.includes('구매 조건 분석기')) {
      out = { productType: '일렉기타', searchQuery: '일렉기타', englishQuery: 'electric guitar', category: 'instrument', budgetMin: null, budgetMax: 1000000, condition: 'any', brands: [], excludeBrands: [], purpose: '입문용', mustHave: [], niceToHave: ['좋은 음색'], emphasis: ['quality'], includeOverseas: false, summary: '100만 원 이하 일렉기타' };
    } else {
      const json = userText.slice(userText.indexOf('검색된 상품'));
      const ids = [...json.matchAll(/"id":"([0-9a-f]+)"/g)].map((m) => m[1]);
      out = { items: ids.map((id, i) => ({ id, relevant: true, brand: null, model: null, condition: 'unknown', conditionGrade: null, mustHaveMet: 'unknown', mustHaveNote: null,
        scores: i === 0 ? [{ criterion: 'quality', score: 80, evidence: '상태 S급' }] : [], features: [], pros: [], cons: [], reason: '테스트 설명' })) };
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }));
  });
}

let server, base, store;
before(async () => {
  claudeServer = http.createServer(claudeHandler);
  await new Promise((r) => claudeServer.listen(0, r));
  claudeUrl = `http://127.0.0.1:${claudeServer.address().port}`;
  const cfg = { ...loadConfig({}), anthropicApiKey: 'test-key', anthropicBaseUrl: claudeUrl, naverClientId: 'naver-id', naverClientSecret: 'naver-secret', exaApiKey: 'exa-key' };
  store = openStore(':memory:');
  server = http.createServer(createApp({ cfg, store, fetchImpl: fakeFetch }));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); claudeServer.close(); store.close(); });

const H = { 'content-type': 'application/json', 'x-goreuda-client': 'test-client-0001' };

test('health 는 키 값을 노출하지 않는다', async () => {
  const r = await (await fetch(`${base}/api/health`)).json();
  assert.equal(r.llm.configured, true);
  assert.ok(!JSON.stringify(r).includes('naver-secret'));
  assert.ok(!JSON.stringify(r).includes('exa-key'));
});

test('검색 → 분석 → 중복 제거 → 필터 → 점수', async () => {
  const res = await fetch(`${base}/api/search`, { method: 'POST', headers: H, body: JSON.stringify({ query: '100만 원 이하의 일렉기타를 추천해 줘.' }) });
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.parsed.parsedBy, 'llm');
  assert.equal(d.parsed.budgetMax, 1000000);
  assert.ok(calls.naver >= 1 && calls.exa >= 1 && calls.claude >= 2);

  // 예산 초과(185만원) 상품은 제외
  assert.ok(d.excluded.some((e) => e.price === 1850000 && /예산 초과/.test(e.excludedReason)));
  // 등록되지 않은 도메인은 버림
  assert.ok(!JSON.stringify(d).includes('unknown-shop.example.com'));
  // 번개장터 같은 매물 중복(utm, m. 도메인) 제거
  assert.equal(d.results.filter((p) => p.siteId === 'bunjang').length, 1);
  assert.ok(d.stats.duplicatesRemoved >= 1);
  // 검색 결과 페이지는 순위가 아닌 '확인 필요'로
  assert.ok(d.needsCheck.some((p) => p.url.includes('search_result')));

  for (const p of d.results) {
    assert.ok(p.score >= 0 && p.score <= 100);
    assert.ok(p.url.startsWith('https://'));
    assert.ok(p.fetchedAt);
    assert.ok(Array.isArray(p.breakdown));
  }
  // 점수 내림차순
  for (let i = 1; i < d.results.length; i++) assert.ok(d.results[i - 1].score >= d.results[i].score);
  // 같은 모델(TST-100) 판매처별 묶음
  assert.ok(d.groups.length >= 1);
  // 판매처 커버리지에 제한 사이트 표시
  const coupang = d.coverage.find((c) => c.id === 'coupang');
  assert.equal(coupang.state, 'limited');
  assert.ok(coupang.link.includes('coupang.com'));
  // 국내만 원하는 조건(includeOverseas=false) → 해외 사이트 검색 안 함
  assert.equal(d.coverage.find((c) => c.id === 'amazon').state, 'skipped');

  // 가중치 재계산
  const rr = await (await fetch(`${base}/api/search/${d.searchId}/rescore`, { method: 'POST', headers: H, body: JSON.stringify({ weights: { price: 5 } }) })).json();
  assert.equal(rr.results.length, d.results.length);
  const cheapest = Math.min(...rr.results.map((p) => p.totalCost ?? p.price));
  assert.equal(rr.results[0].totalCost ?? rr.results[0].price, cheapest);
});

test('검색 기록과 취향 저장', async () => {
  const h = await (await fetch(`${base}/api/history`, { headers: H })).json();
  assert.ok(h.items.length >= 1);
  assert.equal(h.items[0].query, '100만 원 이하의 일렉기타를 추천해 줘.');
  await fetch(`${base}/api/preferences/instrument`, { method: 'PUT', headers: H, body: JSON.stringify({ weights: { price: 5, quality: 1 } }) });
  const p = await (await fetch(`${base}/api/preferences`, { headers: H })).json();
  assert.equal(p.preferences.instrument.price, 5);
});

test('잘못된 입력과 빈 결과 처리', async () => {
  const bad = await fetch(`${base}/api/search`, { method: 'POST', headers: H, body: JSON.stringify({ query: '' }) });
  assert.equal(bad.status, 400);
});
