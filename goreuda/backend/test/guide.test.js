import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuide, ruleGuide, splitSentences } from '../src/core/guide.js';
import { loadConfig } from '../src/config.js';

const exaBody = { results: [
  { url: 'https://blog.example.com/guitar-review', title: '입문용 일렉기타 6개월 사용 후기', publishedDate: '2026-03-01T00:00:00Z',
    summary: '입문용 일렉기타는 넥 휨과 플랫 마감 불량 후기가 많아 받자마자 셋업을 받는 것이 좋다. 풀패키지에 포함된 앰프는 품질이 낮다는 평이 많다.', highlights: [] },
  { url: 'https://community.example.com/123', title: '일렉기타 처음 살 때 팁', publishedDate: '2025-11-02T00:00:00Z',
    summary: '처음에는 싱글 픽업 모델이 다양한 장르를 연습하기에 무난하다는 의견이 많다. 중고로 살 때는 넥 상태와 픽업 잡음을 꼭 확인해야 한다.', highlights: [] },
] };

test('후기 글 요약 → 주의할 점/팁 분류 (Claude 없이)', async () => {
  let sent;
  const cfg = { ...loadConfig({}), exaApiKey: 'k' };
  const g = await buildGuide({ parsed: { productType: '일렉기타 가이드1', condition: 'any' }, cfg, fetchImpl: async (u, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify(exaBody)); } });
  assert.ok(sent.excludeDomains?.includes('coupang.com') || sent.includeDomains?.includes('clien.net'));
  assert.ok(sent.contents.summary.query.includes('"주의:"'));
  assert.equal(g.by, 'rules');
  assert.equal(g.sources.length, 2);
  assert.ok(g.cautions.some((c) => c.text.includes('넥 휨') && c.sources[0] === 1));
  assert.ok(g.cautions.some((c) => c.text.includes('확인해야') && c.sources[0] === 2));
  assert.ok(g.tips.some((t) => t.text.includes('싱글 픽업')));
  // 24시간 캐시
  const again = await buildGuide({ parsed: { productType: '일렉기타 가이드1', condition: 'any' }, cfg, fetchImpl: async () => { throw new Error('호출되면 안 됨'); } });
  assert.equal(again.cached, true);
});

test('글이 없으면 빈 가이드, 키 없으면 not_configured', async () => {
  const cfg = { ...loadConfig({}), exaApiKey: 'k' };
  const g = await buildGuide({ parsed: { productType: '없는상품xyz', condition: 'any' }, cfg, fetchImpl: async () => new Response(JSON.stringify({ results: [] })) });
  assert.equal(g.sources.length, 0);
  assert.equal(g.cautions.length, 0);
  await assert.rejects(buildGuide({ parsed: { productType: 'x' }, cfg: loadConfig({}) }), (e) => e.code === 'not_configured');
});

test('문장 나누기·중복 제거', () => {
  assert.equal(splitSentences('짧음. 이 문장은 충분히 길어서 하나의 항목이 됩니다. 두 번째 문장도 충분히 길어서 항목이 됩니다.').length, 2);
  const g = ruleGuide([{ summary: '배터리 발열 문제가 있다는 후기가 꽤 있습니다.', highlights: [] }, { summary: '배터리 발열 문제가 있다는 후기가 꽤 있습니다.', highlights: [] }]);
  assert.equal(g.cautions.length, 1);
});

test('"주의:/팁:" 형식 요약과 군더더기 정리', async () => {
  const { tidy } = await import('../src/core/guide.js');
  const g = ruleGuide([{ summary: '주의: 저가 이어폰은 연결이 자주 끊길 수 있어요.\n팁: 커널형과 오픈형 중 귀에 맞는 형태를 먼저 고르세요.', highlights: [] }]);
  assert.equal(g.cautions[0].text, '저가 이어폰은 연결이 자주 끊길 수 있어요.');
  assert.equal(g.tips[0].text, '커널형과 오픈형 중 귀에 맞는 형태를 먼저 고르세요.');
  assert.equal(tidy('또한 배터리 수명을 확인하세요.'), '배터리 수명을 확인하세요.');
  assert.equal(tidy('다음은 이어폰 구매 시 알아둘 점: 착용감을 먼저 보세요.'), '착용감을 먼저 보세요.');
});

test('한 줄에 붙은 주의/팁 꼬리표, Summary 표기, 특정 모델 문장 처리', async () => {
  const { parseSummary } = await import('../src/core/guide.js');
  const items = parseSummary('Summary: - 입문용은 넥 상태와 무게가 중요합니다. 주의: 앰프·케이블 포함 여부를 확인하세요. 팁: 픽업 구성을 먼저 정하세요. 주의: EQ 자유도가 이 가격대에서 가장 큰 강점이다.');
  assert.deepEqual(items.map((x) => x.kind), ['t', 'c', 't', 't']);
  assert.ok(items.every((x) => !/주의:|팁:|Summary/.test(x.text)));
  const g = ruleGuide([{ summary: '주의: 입문자용으로 마크제임스 VS350이 적합합니다. 팁: 구매 전 넥이 휘었는지 꼭 확인하세요.', highlights: [] }]);
  assert.equal(g.cautions.length + g.tips.length, 1);
  assert.match(g.tips[0]?.text || g.cautions[0].text, /넥이 휘었는지/);
});
