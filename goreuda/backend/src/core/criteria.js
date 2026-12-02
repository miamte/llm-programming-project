// 평가 항목과 상품 분야별 기본 가중치
// 가중치는 0~5 (0 = 고려하지 않음). 사용자가 화면에서 조절합니다.

export const CRITERIA = {
  price:        { label: '가격', hint: '예상 총 결제금액이 낮을수록 높은 점수' },
  value:        { label: '가성비', hint: '확인된 성능·평점 대비 가격' },
  quality:      { label: '품질·내구성', hint: '원문에 근거가 있는 경우에만 평가' },
  performance:  { label: '성능', hint: '원문에 근거가 있는 경우에만 평가' },
  design:       { label: '디자인', hint: '원문에 근거가 있는 경우에만 평가' },
  brand:        { label: '브랜드', hint: '선호 브랜드와 일치하는지' },
  usability:    { label: '사용 편의성', hint: '원문에 근거가 있는 경우에만 평가' },
  reviews:      { label: '구매자 후기', hint: '평점·후기 수가 확인될 때만 평가' },
  sellerTrust:  { label: '판매처 신뢰도', hint: '공식몰·대형몰·개인거래 등 판매 구조 기준' },
  shippingSpeed:{ label: '배송 속도', hint: '국내/해외 배송 여부 기준' },
  shippingFee:  { label: '배송비', hint: '배송비가 확인될 때만 평가' },
  warranty:     { label: 'A/S·보증', hint: '새상품·국내 정식 판매 여부 기준' },
  condition:    { label: '상품 상태', hint: '새상품 / 중고 상태 등급' },
  authenticity: { label: '정품 여부', hint: '공식몰·검수 플랫폼 여부 기준' },
};

const W = (o) => o;
export const CATEGORY_PROFILES = {
  electronics: { label: '전자제품', weights: W({ price: 4, value: 4, performance: 5, quality: 4, brand: 3, reviews: 3, sellerTrust: 3, warranty: 4, condition: 3, shippingSpeed: 2, shippingFee: 2, authenticity: 3, design: 2, usability: 2 }) },
  instrument:  { label: '악기', weights: W({ price: 4, value: 4, quality: 5, performance: 4, brand: 3, condition: 4, sellerTrust: 3, warranty: 3, reviews: 2, design: 3, shippingFee: 2, authenticity: 3 }) },
  fashion:     { label: '패션·신발', weights: W({ price: 4, design: 5, brand: 4, quality: 3, authenticity: 4, condition: 3, reviews: 2, sellerTrust: 3, shippingSpeed: 2, shippingFee: 2, usability: 3 }) },
  beauty:      { label: '뷰티', weights: W({ price: 4, value: 3, quality: 4, brand: 3, reviews: 4, authenticity: 5, sellerTrust: 4, shippingSpeed: 3, shippingFee: 2 }) },
  living:      { label: '가구·생활', weights: W({ price: 4, value: 3, quality: 4, design: 4, usability: 4, reviews: 3, sellerTrust: 3, shippingSpeed: 2, shippingFee: 3, warranty: 2 }) },
  food:        { label: '식품', weights: W({ price: 4, value: 4, quality: 5, reviews: 4, sellerTrust: 4, shippingSpeed: 4, shippingFee: 3 }) },
  general:     { label: '일반', weights: W({ price: 4, value: 3, quality: 3, performance: 2, design: 2, brand: 2, usability: 2, reviews: 3, sellerTrust: 3, shippingSpeed: 2, shippingFee: 2, warranty: 2, condition: 2, authenticity: 2 }) },
};

export function profileFor(category) {
  return CATEGORY_PROFILES[category] ?? CATEGORY_PROFILES.general;
}

/** 분야별로 의미 있는 평가 항목만 노출합니다. 중고·리셀이면 상태·정품 항목을 추가합니다. */
export function criteriaFor(category, condition = 'any') {
  const weights = { ...profileFor(category).weights };
  if (condition === 'used' || condition === 'resale') {
    weights.condition = Math.max(weights.condition ?? 0, 5);
    weights.authenticity = Math.max(weights.authenticity ?? 0, 4);
    weights.sellerTrust = Math.max(weights.sellerTrust ?? 0, 4);
  }
  return Object.entries(weights).map(([key, weight]) => ({ key, weight, ...CRITERIA[key] }));
}

export function normalizeWeights(input, category, condition) {
  const base = Object.fromEntries(criteriaFor(category, condition).map((c) => [c.key, c.weight]));
  if (!input || typeof input !== 'object') return base;
  const out = {};
  for (const key of Object.keys(CRITERIA)) {
    const v = Number(input[key] ?? 0); // 보낸 가중치에 없는 항목은 고려하지 않음
    if (Number.isFinite(v) && v > 0) out[key] = Math.min(5, Math.max(0, v));
  }
  return out;
}
