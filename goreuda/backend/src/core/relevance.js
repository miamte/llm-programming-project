// AI 평가를 쓸 수 없을 때(ANTHROPIC_API_KEY 없음·실패) 쓰는 규칙 기반 관련성 판정.
// 찾는 상품이 아닌 액세서리·주변기기, 상품 종류가 제목·본문에 없는 결과를 걸러냅니다.

const ACCESSORY = ['멀티이펙터', '이펙터', '이펙트', '앰프', '케이블', '스트랩', '스트링', '기타줄', '피크', '케이스', '하드케이스', '긱백', '가방', '거치대', '스탠드', '튜너', '카포', '보호필름', '필름', '커버', '충전기', '어댑터', '이어팁', '이어패드', '부품', '교체용', '호환', '리모컨', '페달'];
const BUNDLE = /(증정|포함|사은품|패키지|풀세트|세트|까지|함께|구성)/;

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

  const terms = coreTerms(parsed.productType);
  const acc = ACCESSORY.find((w) => title.includes(w) && !want.includes(w));
  if (acc && !BUNDLE.test(p.title)) {
    // "헥스 일렉기타 E100 ... 헤드폰앰프" 처럼 상품명이 먼저 나오고 한참 뒤에 붙은 구성품은 허용,
    // "일렉기타 케이블"처럼 상품명 바로 뒤에 붙으면 액세서리로 봅니다.
    const core = terms.map((t) => ({ t, i: title.indexOf(t) })).find((x) => x.i >= 0);
    const accIdx = title.indexOf(acc);
    const farAfterCore = core && accIdx > core.i + core.t.length + 4;
    if (!farAfterCore) return { ok: false, reason: `찾는 상품이 아닌 것 같아요 (${acc})` };
  }

  // 상품 종류 단어가 없으면(예: 모델명만 있는 가격비교 제목) 제외하지 않고 확인 필요로 표시합니다.
  // 해외 사이트는 영어 제목이 많아 검사하지 않습니다.
  const typeUnverified = !p.overseas && terms.length > 0 && !terms.some((t) => hay.includes(t));
  return { ok: true, typeUnverified };
}
