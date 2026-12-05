// LLM 키가 없거나 LLM 호출이 실패했을 때 쓰는 규칙 기반 조건 분석기.
// 결과는 parsedBy: 'rules' 로 표시되어 화면에서 "간이 분석"임을 알립니다.

const CATEGORY_WORDS = {
  instrument: ['기타', '베이스', '드럼', '피아노', '키보드', '신디', '우쿨렐레', '바이올린', '첼로', '앰프', '이펙터', '페달', '마이크', '오디오 인터페이스', '펜더', '깁슨', '야마하'],
  electronics: ['아이폰', '갤럭시', '휴대폰', '스마트폰', '노트북', '맥북', '태블릿', '아이패드', '헤드폰', '이어폰', '버즈', '에어팟', '모니터', '키보드', '마우스', '카메라', '렌즈', 'tv', '티비', '냉장고', '세탁기', '청소기', '에어컨', '스피커', '그래픽카드', '그래픽 카드', 'ssd', '닌텐도', '플스', '플레이스테이션', '워치', '공기청정기', '로봇청소기', '드라이기'],
  fashion: ['신발', '운동화', '러닝화', '슬리퍼', '샌들', '스니커즈', '구두', '부츠', '자켓', '재킷', '패딩', '코트', '셔츠', '티셔츠', '바지', '청바지', '원피스', '가방', '백팩', '지갑', '시계', '모자', '니트', '후드', '나이키', '아디다스', '뉴발란스', '조던'],
  beauty: ['화장품', '스킨', '로션', '크림', '선크림', '쿠션', '파운데이션', '립', '향수', '샴푸', '세럼', '토너', '클렌징'],
  living: ['의자', '책상', '소파', '침대', '매트리스', '수납', '조명', '커튼', '러그', '식탁', '선반', '이불', '베개', '냄비', '프라이팬', '텀블러'],
  food: ['커피', '원두', '쌀', '과일', '고기', '견과', '라면', '간식', '차', '생수', '우유', '김치'],
};

const BRANDS = ['애플', 'apple', '삼성', 'samsung', '엘지', 'lg', '소니', 'sony', '보스', 'bose', '젠하이저', '펜더', 'fender', '깁슨', 'gibson', '야마하', 'yamaha', '아이바네즈', 'ibanez', '에피폰', 'epiphone', '나이키', 'nike', '아디다스', 'adidas', '뉴발란스', '다이슨', 'dyson', '로지텍', 'logitech', '샤오미', '레노버', 'asus', '에이수스', '닌텐도', '캐논', '니콘', '후지필름', '이케아', '시디즈'];

const KO_NUM = { 천: 1_000, 만: 10_000, 십만: 100_000, 백만: 1_000_000, 천만: 10_000_000, 억: 100_000_000 };

function parseAmount(numStr, unit = '') {
  const n = Number(String(numStr).replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const u = unit.replace(/\s/g, '');
  if (u.startsWith('천만')) return n * KO_NUM.천만;
  if (u.startsWith('백만')) return n * KO_NUM.백만;
  if (u.startsWith('십만')) return n * KO_NUM.십만;
  if (u.startsWith('만')) return n * KO_NUM.만;
  if (u.startsWith('억')) return n * KO_NUM.억;
  if (u.startsWith('천')) return n * KO_NUM.천;
  return n;
}

export function parseBudget(text) {
  const t = text.replace(/\s+/g, ' ');
  const amt = '([0-9][0-9,.]*)\\s*(천만|백만|십만|만|억|천)?\\s*원?';
  let m = t.match(new RegExp(`${amt}\\s*(?:~|-|에서)\\s*${amt}`));
  if (m) return { budgetMin: parseAmount(m[1], m[2] || m[4] || ''), budgetMax: parseAmount(m[3], m[4] || '') };
  m = t.match(new RegExp(`${amt}\\s*대`));
  if (m && m[2]) {
    const base = parseAmount(m[1], m[2]);
    const step = m[2] === '만' && Number(m[1]) >= 10 ? 10 ** (String(Math.floor(Number(m[1]))).length - 1) * 10_000 : parseAmount(1, m[2]);
    return { budgetMin: base, budgetMax: base + step - 1 };
  }
  m = t.match(new RegExp(`${amt}\\s*(이하|미만|아래|안쪽|까지|내|이내|선)`));
  if (m) return { budgetMin: null, budgetMax: parseAmount(m[1], m[2] || '') };
  m = t.match(new RegExp(`${amt}\\s*(이상|넘는|초과)`));
  if (m) return { budgetMin: parseAmount(m[1], m[2] || ''), budgetMax: null };
  m = t.match(new RegExp(`(?:예산|가격)\\s*(?:은|는|이)?\\s*${amt}`));
  if (m) return { budgetMin: null, budgetMax: parseAmount(m[1], m[2] || '') };
  return { budgetMin: null, budgetMax: null };
}

const ADJ = /^(좋|편|가볍|가벼|예쁘|예쁜|튼튼|저렴|싼|괜찮|빠른|빠르|조용|깨끗|멋진|귀여운|무난|가성비|최고|인기|상태)/;
const DROP = /^(추천|찾아|알려|사고|사려고|구매|원해|있을까|좀|해줘|해|줘|주세요|부탁|싶어|싶어요|어떤|뭐|무슨|제일|가장|정말|진짜|사이|정도|쯤|중고|새상품|미개봉|사이의|예산|가격|이하|이상|미만|이내|내외|까지|짜리|용으로)/;
const JOSA = /(을|를|은|는|의|으로|로|이랑|랑|과|와|에서|도)$/;

function buildSearchQuery(raw, condition) {
  const withoutBudget = raw
    .replace(/[0-9][0-9,.]*\s*(천만|백만|십만|만|억|천)?\s*원?\s*(~|-|에서)\s*(?=[0-9])/g, ' ')
    .replace(/[0-9][0-9,.]*\s*(천만|백만|십만|만|억|천)\s*원?\s*(대|이하|미만|아래|안쪽|까지|이내|내|이상|선|짜리)?(의|인|으로|로|에)?/g, ' ')
    .replace(/[0-9][0-9,.]*\s*원\s*(대|이하|미만|아래|안쪽|까지|이내|내|이상|선|짜리)?(의|인|으로|로|에)?/g, ' ')
    .replace(/[~\-?!.,]/g, ' ');
  const tokens = withoutBudget.split(/\s+/).filter(Boolean);
  const kept = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1] || '';
    if (DROP.test(tok) || ADJ.test(tok)) continue;
    if (/(이|가)$/.test(tok) && ADJ.test(next)) continue; // "음질이 좋고" 의 '음질이'
    let w = tok;
    if (w.length > 2 && JOSA.test(w)) w = w.replace(JOSA, '');
    else if (w.length > 1 && /(을|를)$/.test(w)) w = w.slice(0, -1);
    if (w) kept.push(w);
  }
  const q = kept.join(' ').trim() || raw;
  return condition === 'used' ? `${q} 중고` : q;
}

export function parseWithRules(text) {
  const raw = String(text).trim();
  const lower = raw.toLowerCase();
  const { budgetMin, budgetMax } = parseBudget(raw);

  let category = 'general';
  let best = 0;
  for (const [cat, words] of Object.entries(CATEGORY_WORDS)) {
    const hits = words.filter((w) => lower.includes(w)).length;
    if (hits > best) { best = hits; category = cat; }
  }

  let condition = 'any';
  if (/(중고|used|리퍼)/i.test(raw)) condition = 'used';
  else if (/(리셀|한정판|크림|kream)/i.test(raw)) condition = 'resale';
  else if (/(새상품|새\s?제품|미개봉|새 거|새거)/.test(raw)) condition = 'new';

  const brands = BRANDS.filter((b) => lower.includes(b));

  let q = buildSearchQuery(raw, condition);
  // '기타'는 '그 밖의'라는 뜻도 있어 악기임을 검색어에 명시합니다.
  if (category === 'instrument' && /^기타( 중고)?$/.test(q)) q = q.replace('기타', '기타 악기');

  const emphasis = [];
  if (/(음질|성능|화질|속도|사양)/.test(raw)) emphasis.push('performance');
  if (/(착용감|편한|편리|사용감|무게|가벼)/.test(raw)) emphasis.push('usability');
  if (/(디자인|예쁜|색상)/.test(raw)) emphasis.push('design');
  if (/(가성비)/.test(raw)) emphasis.push('value');
  if (/(저렴|싼|최저가)/.test(raw)) emphasis.push('price');
  if (/(상태)/.test(raw)) emphasis.push('condition');
  if (/(튼튼|내구|품질)/.test(raw)) emphasis.push('quality');
  if (/(정품)/.test(raw)) emphasis.push('authenticity');
  if (/(빠른 배송|빨리|당일|내일)/.test(raw)) emphasis.push('shippingSpeed');

  const niceToHave = [];
  const prefRe = /([가-힣A-Za-z]+이|[가-힣A-Za-z]+가)\s*(좋고|좋은|편하고|편한|가볍고|가벼운|예쁜|예쁘고)/g;
  for (const m of raw.matchAll(prefRe)) niceToHave.push(`${m[1].slice(0, -1)} ${m[2].replace(/고$/, '은').replace(/하은$/, '한')}`.trim());

  return {
    productType: q.replace(/ 중고$/, '').replace(/^기타 악기$/, '기타') || raw,
    searchQuery: q || raw,
    englishQuery: null,
    category,
    budgetMin,
    budgetMax,
    condition,
    brands,
    excludeBrands: [],
    purpose: null,
    mustHave: [],
    niceToHave,
    emphasis: [...new Set(emphasis)],
    includeOverseas: !/(국내|국내만|직구\s*말고)/.test(raw),
    summary: '',
  };
}
