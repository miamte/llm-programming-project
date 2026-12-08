import { test } from 'node:test';
import assert from 'node:assert/strict';
import { situationSubject, withContext, parseSituationAnswer } from '../src/core/situation.js';
import { hardFilter } from '../src/core/scoring.js';
import { makeProduct } from '../src/core/product.js';

test('상황의 대상 단어를 물건 검색어에 붙임 (피크 → 기타 피크)', () => {
  assert.equal(situationSubject('기타를 치는데 필요한 물건들'), '기타');
  assert.equal(situationSubject('책상정리가 필요해'), null);
  assert.deepEqual(withContext({ name: '피크' }, '기타를 치는데 필요한 물건들'), { query: '기타 피크', required: ['기타'] });
  assert.deepEqual(withContext({ name: '카포', searchQuery: '기타 카포' }, '기타 입문 준비물'), { query: '기타 카포', required: ['기타'] });
  assert.deepEqual(withContext({ name: '모니터 받침대' }, '책상정리가 필요해'), { query: '모니터 받침대', required: [] });
});

test('"물건 | 검색어 | 이유" 3칸 형식 읽기', () => {
  const items = parseSituationAnswer('물건: 피크 | 기타 피크 | 줄을 튕길 때 필요해요\n물건: 튜너 | 기타 튜너 | 음을 정확히 맞춰요');
  assert.equal(items[0].searchQuery, '기타 피크');
  assert.equal(items[1].reason, '음을 정확히 맞춰요');
});

test('필수 대상 단어가 없는 상품 제외 (피크 신발, 카포 가방)', () => {
  const parsed = { productType: '피크', requiredAny: ['기타'] };
  const mk = (title) => makeProduct({ title, url: `https://x.com/${encodeURIComponent(title)}`, siteName: 'x', provider: 'exa' });
  assert.equal(hardFilter(mk('피크 농구화 남성 운동화'), parsed).ok, false);
  assert.equal(hardFilter(mk('카포 백팩 여성 가방'), { productType: '카포', requiredAny: ['기타'] }).ok, false);
  assert.equal(hardFilter(mk('던롭 기타 피크 12개 세트'), parsed).ok, true);
});
