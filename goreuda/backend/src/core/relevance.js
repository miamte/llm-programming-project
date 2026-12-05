// AI 평가를 쓸 수 없을 때(ANTHROPIC_API_KEY 없음·실패) 쓰는 규칙 기반 관련성 판정.
// 찾는 상품이 아닌 액세서리·주변기기, 상품 종류가 제목·본문에 없는 결과를 걸러냅니다.

const ACCESSORY = ['멀티이펙터', '이펙터', '이펙트', '앰프', '케이블', '스트랩', '스트링', '기타줄', '피크', '케이스', '하드케이스', '긱백', '가방', '거치대', '스탠드', '튜너', '카포', '보호필름', '필름', '커버', '충전기', '어댑터', '이어팁', '이어패드', '부품', '교체용', '호환', '리모컨', '페달'];
const BUNDLE = /(증정|포함|사은품|패키지|풀세트|세트)/;

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

/** 상품 종류에서 핵심 단어를 뽑습니다. "무선 헤드폰" → ['무선헤드폰', '헤드폰'] */
export function coreTerms(productType) {
  const words = String(productType || '').split(/\s+/).filter((w) => w.length >= 2 && !/^\d+$/.test(w));
  const terms = new Set();
  if (words.length) terms.add(norm(words.join('')));
  if (words.length) terms.add(norm(words[words.length - 1])); // 한국어 명사구는 마지막 단어가 핵심인 경우가 많음
  return [...terms].filter(Boolean);
}

export function ruleRelevance(p, parsed) {
  const want = norm(parsed.productType);
  const title = norm(p.title);
  const hay = norm(`${p.title} ${p.snippet}`);

  const acc = ACCESSORY.find((w) => title.includes(w) && !want.includes(w));
  if (acc && !BUNDLE.test(p.title)) return { ok: false, reason: `찾는 상품이 아닌 것 같아요 (${acc})` };

  // 해외 사이트는 영어 제목이 많아 한국어 핵심어 검사를 하지 않습니다.
  if (!p.overseas) {
    const terms = coreTerms(parsed.productType);
    if (terms.length && !terms.some((t) => hay.includes(t))) return { ok: false, reason: '상품 종류가 제목·본문에서 확인되지 않아요' };
  }
  return { ok: true };
}
