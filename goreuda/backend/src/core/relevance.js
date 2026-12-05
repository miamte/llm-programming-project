// AI 평가를 쓸 수 없을 때(ANTHROPIC_API_KEY 없음·실패) 쓰는 규칙 기반 관련성 판정.
// 찾는 상품이 아닌 액세서리·주변기기, 상품 종류가 제목·본문에 없는 결과를 걸러냅니다.

const ACCESSORY = ['멀티이펙터', '이펙터', '이펙트', '앰프', '케이블', '스트랩', '스트링', '기타줄', '피크', '케이스', '하드케이스', '긱백', '가방', '거치대', '스탠드', '튜너', '카포', '보호필름', '필름', '커버', '충전기', '어댑터', '이어팁', '이어패드', '부품', '교체용', '호환', '리모컨', '페달',
  '걸이', '받침', '교본', '악보', '교재', '기타현', '코팅현', '트레몰로', '브릿지', '픽업', '노브', '클리너', '폴리시', '이어캡', '파우치', '스킨', '케이스커버'];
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
    // 상품명 뒤에 모델명(E100, GRG170 등)이 나온 다음 붙은 구성품만 허용합니다.
    // "일렉기타걸이 조립식 거치대"처럼 모델명 없이 이어지면 액세서리로 봅니다.
    const between = core && accIdx > core.i ? title.slice(core.i + core.t.length, accIdx) : '';
    const modelBetween = /[a-z]+-?\d|\d+[a-z]/.test(between);
    if (!(core && accIdx > core.i + core.t.length + 4 && modelBetween)) return { ok: false, reason: `찾는 상품이 아닌 것 같아요 (${acc})` };
  }

  // 상품 종류 단어가 없으면(예: 모델명만 있는 가격비교 제목) 제외하지 않고 확인 필요로 표시합니다.
  // 해외 사이트는 영어 제목이 많아 검사하지 않습니다.
  const typeUnverified = !p.overseas && terms.length > 0 && !terms.some((t) => hay.includes(t));
  // 구글 쇼핑 결과는 제목이 정식 상품명이라, 상품 종류 단어가 없으면 다른 상품으로 봅니다 (헤어오일·넥타이 등).
  if (typeUnverified && p.provider === 'serpapi') return { ok: false, reason: '찾는 상품 종류가 상품명에 없어요' };
  return { ok: true, typeUnverified };
}
