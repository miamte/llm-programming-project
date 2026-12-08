import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSituationQuery, parseSituationAnswer, runSituation } from '../src/core/situation.js';
import { loadConfig } from '../src/config.js';

test('상황 설명과 상품 검색 구분', () => {
  for (const q of ['책상정리가 필요해', '자취 시작하는데 뭐가 필요해?', '캠핑 처음 가려는데 준비물 알려줘', '이사 가는데 필요한 물건 추천해줘', '홈카페 하고 싶어', '책상 정리 용품 추천해줘']) {
    assert.equal(isSituationQuery(q), true, q);
  }
  for (const q of ['100만 원 이하의 일렉기타를 추천해 줘', '의자가 필요해', '30만원대 사무용 의자, 허리 지지 잘 되는 걸로', '상태 좋은 중고 아이폰 16을 찾아줘', '운동화 필요해', '청소기 추천', '캠핑 의자 추천', '수납장이 필요해']) {
    assert.equal(isSituationQuery(q), false, q);
  }
});

test('Exa 답변에서 "물건: 이름 | 이유" 줄 읽기 (모델명·중복 제외)', () => {
  const items = parseSituationAnswer('책상 정리에 좋은 물건입니다.\n**물건: 모니터 받침대 | 아래 공간에 물건을 둘 수 있어요 [1]**\n물건: 케이블 정리함 | 선이 엉키지 않아요\n물건: 모니터받침대 | 중복\n물건: ABC-200 | 모델명\n물건: 서랍형 수납함(3단) | 작은 물건을 나눠 담아요');
  assert.deepEqual(items.map((x) => x.name), ['모니터 받침대', '케이블 정리함', '서랍형 수납함']);
  assert.equal(items[0].reason, '아래 공간에 물건을 둘 수 있어요');
  // "물건:" 머리말이 없는 답변 (실제 Exa 응답 형태)
  const bare = parseSituationAnswer('모니터 받침대 | 공간을 확보합니다 [1][2].\n데스크 오거나이저 | 문구류를 칸별로 보관합니다 [4].');
  assert.deepEqual(bare.map((x) => x.name), ['모니터 받침대', '데스크 오거나이저']);
});

test('runSituation: 물건별 가벼운 검색 (SerpApi·eBay 끄고 판매 페이지 확인 8개)', async () => {
  const cfg = { ...loadConfig({}), exaApiKey: 'k', serpapiKey: 's', anthropicApiKey: '' };
  const calls = [];
  const r = await runSituation({
    text: '책상정리가 필요해 테스트',
    cfg,
    fetchImpl: async () => new Response(JSON.stringify({ answer: '물건: 모니터 받침대 | 공간 확보\n물건: 케이블 정리함 | 선 정리\n물건: 데스크 오거나이저 | 소품 정리' })),
    searchImpl: async ({ text, cfg: c, overrides }) => {
      calls.push({ text, serp: c.serpapiKey, limit: c.verifyLimit, overseas: overrides.includeOverseas });
      return { searchId: 'x', results: [1, 2, 3, 4].map((i) => ({ id: `${text}${i}`, title: `${text} ${i}`, url: 'https://e.com', price: 10000 * i, score: 90 - i })) };
    },
  });
  assert.equal(r.mode, 'situation');
  assert.equal(r.items.length, 3);
  assert.equal(r.items[0].products.length, 3);
  assert.ok(calls.every((c) => c.serp === '' && c.limit === 8 && c.overseas === false));
});
