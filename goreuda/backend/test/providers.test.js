import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ebayProvider } from '../src/providers/ebay.js';
import { exaProvider } from '../src/providers/exa.js';
import { runSearch } from '../src/core/searchService.js';
import { loadConfig } from '../src/config.js';

test('공급자 오류 코드 → 사용자 메시지, 다른 공급자는 계속 동작', async () => {
  const cfg = { ...loadConfig({}), ebayClientId: 'a', ebayClientSecret: 'b', exaApiKey: 'bad' };
  const fetchImpl = async (url) => {
    if (String(url).includes('exa')) return new Response('{"error":"invalid"}', { status: 401 });
    if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 't', expires_in: 7200 }), { status: 200 });
    return new Response(JSON.stringify({ itemSummaries: [] }), { status: 200 });
  };
  const d = await runSearch({ text: '무선 헤드폰', cfg, fetchImpl });
  assert.equal(d.providers.exa.state, 'error');
  assert.equal(d.providers.exa.code, 'invalid_key');
  assert.equal(d.providers.ebay.state, 'ok');
  assert.equal(d.results.length, 0);
  assert.equal(d.coverage.find((c) => c.id === 'gmarket').state, 'error');
});

test('타임아웃·네트워크 오류 처리', async () => {
  const cfg = { ...loadConfig({}), exaApiKey: 'k' };
  const fetchImpl = async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); };
  await assert.rejects(exaProvider.search({ query: 'x', sites: [{ id: 'bunjang', provider: 'exa', domain: 'bunjang.co.kr', group: 'used', overseas: false }], cfg, fetchImpl }), (e) => e.code === 'timeout');
});

test('키가 없으면 not_configured', async () => {
  await assert.rejects(ebayProvider.search({ query: 'x', parsed: {}, cfg: loadConfig({}) }), (e) => e.code === 'not_configured');
});
