// 화면 테스트용 서버: 외부 API를 테스트 대역(fixtures)으로 대체해 프론트엔드 빌드와 함께 띄웁니다.
// 실제 서비스 실행에는 사용하지 않습니다.  사용법: node test/e2e-server.mjs [포트]
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { openStore } from '../src/store/db.js';
import { loadConfig } from '../src/config.js';

const naver = JSON.parse(fs.readFileSync(new URL('./fixtures/naver-shop.json', import.meta.url)));
const exa = JSON.parse(fs.readFileSync(new URL('./fixtures/exa-search.json', import.meta.url)));
const fakeFetch = async (url) => {
  const u = String(url);
  if (u.includes('openapi.naver.com')) return new Response(JSON.stringify(naver));
  if (u.includes('api.exa.ai')) return new Response(JSON.stringify(exa));
  return new Response('{}', { status: 404 });
};
const claude = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = JSON.parse(raw);
    const sys = JSON.stringify(body.system);
    const text = body.messages[0].content;
    const out = sys.includes('구매 조건 분석기')
      ? { productType: '일렉기타', searchQuery: '일렉기타', englishQuery: 'electric guitar', category: 'instrument', budgetMin: null, budgetMax: 1000000, condition: 'any', brands: [], excludeBrands: [], purpose: '입문·연습용', mustHave: [], niceToHave: ['좋은 음색'], emphasis: ['quality'], includeOverseas: true, summary: '100만 원 이하의 일렉기타를 찾고 있어요.' }
      : { items: [...text.slice(text.indexOf('검색된 상품')).matchAll(/"id":"([0-9a-f]+)"/g)].map((m, i) => ({ id: m[1], relevant: true, brand: null, model: null, condition: 'unknown', conditionGrade: null, mustHaveMet: 'unknown', mustHaveNote: null, scores: i === 0 ? [{ criterion: 'quality', score: 80, evidence: '상태 S급' }] : [], features: [], pros: i === 0 ? ['상태 S급 표기'] : [], cons: ['배송비 정보 확인 필요'], reason: '[테스트 대역] 예산 안의 후보예요.' })) };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_e2e', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});
claude.listen(0, () => {
  const cfg = { ...loadConfig({}), anthropicApiKey: 'e2e', anthropicBaseUrl: `http://127.0.0.1:${claude.address().port}`, naverClientId: 'e2e', naverClientSecret: 'e2e', exaApiKey: 'e2e', staticDir: fileURLToPath(new URL('../../frontend/dist', import.meta.url)) };
  const port = Number(process.argv[2] || 4100);
  http.createServer(createApp({ cfg, store: openStore(':memory:'), fetchImpl: fakeFetch })).listen(port, () => console.log(`e2e server http://localhost:${port}`));
});
