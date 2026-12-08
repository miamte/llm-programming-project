// 가중치 기반 추천 엔진
//
// 1) 필수 조건(예산, 상태, 제외 브랜드, LLM이 확인한 필수 조건 불충족)을 만족하지 않으면 제외
// 2) 각 평가 항목 점수(0~100)를 계산. 근거가 없는 항목은 null → 중립 50점으로 계산하고 "확인 불가"로 표시
// 3) 사용자 가중치로 가중 평균 → 100점 만점 추천 점수
// 4) 정보 충분도(confidence) = 실제 데이터로 확인된 항목의 가중치 비율

import { CRITERIA } from './criteria.js';
import { siteById } from '../sites/catalog.js';
import { ruleRelevance } from './relevance.js';

const NEUTRAL = 50;

function priceRange(products) {
  const costs = products.map((p) => p.totalCost ?? p.price).filter((v) => v != null);
  return costs.length ? { min: Math.min(...costs), max: Math.max(...costs) } : null;
}

const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

/** 각 항목의 점수와 근거 유형을 돌려줍니다. basis: data | text | llm | estimate | unknown */
export function criterionScores(p, ctx) {
  const site = siteById.get(p.siteId);
  const out = {};
  const set = (key, score, basis, note) => { out[key] = { score: score == null ? null : clamp(score), basis: score == null ? 'unknown' : basis, note }; };
  const cost = p.totalCost ?? p.price;

  // 가격
  if (cost != null && ctx.range) {
    const { min, max } = ctx.range;
    // 하한만 있는 예산("100만 원 이상")에서는 싼 것이 꼭 좋은 게 아니므로 가격 차이의 영향을 줄입니다.
    const spread = ctx.lowerBoundOnly ? 25 : 70;
    const s = max === min ? 85 : 100 - spread * ((cost - min) / (max - min));
    set('price', s, ['api', 'page'].includes(p.fieldSources.price) ? 'data' : 'text', `후보 중 최저가 대비 ${min ? Math.round(((cost - min) / min) * 100) : 0}% 높음`);
  } else set('price', null, null, '가격 정보 없음');

  // LLM 근거 기반 항목
  const llm = p.llm?.scoresByCriterion ?? {};
  for (const key of ['quality', 'performance', 'design', 'usability']) {
    if (llm[key]) set(key, llm[key].score, 'llm', `근거: "${llm[key].evidence}"`);
    else set(key, null, null, '원문에서 근거를 찾지 못함');
  }

  // 구매자 후기
  if (p.rating != null) {
    const countFactor = p.reviewCount ? Math.min(1, Math.log10(p.reviewCount + 1) / 3) : 0.6;
    set('reviews', (p.rating / 5) * 100 * (0.7 + 0.3 * countFactor), 'data', `평점 ${p.rating.toFixed(1)}${p.reviewCount ? ` · ${p.reviewCount.toLocaleString('ko-KR')}건` : ''}`);
  } else set('reviews', null, null, '평점 정보 없음');

  // 가성비: 확인된 품질·성능(또는 평점)과 가격 점수의 조합
  const qp = [out.quality.score, out.performance.score].filter((v) => v != null);
  const merit = qp.length ? qp.reduce((a, b) => a + b, 0) / qp.length : out.reviews.score;
  if (merit != null && out.price.score != null) set('value', merit * 0.55 + out.price.score * 0.45, 'llm', '확인된 품질·성능(또는 평점) 대비 가격');
  else set('value', null, null, '품질·성능 근거 부족');

  // 브랜드
  if (ctx.brands.length) {
    const hay = `${p.brand ?? ''} ${p.title}`.toLowerCase();
    const hit = ctx.brands.some((b) => hay.includes(b.toLowerCase()));
    set('brand', hit ? 100 : 35, 'data', hit ? '선호 브랜드 일치' : '선호 브랜드 아님');
  } else set('brand', p.brand ? 60 : null, 'data', p.brand ? `브랜드 확인: ${p.brand}` : '브랜드 정보 없음');

  // 판매처 신뢰도 (판매 구조 기준)
  if (site) set('sellerTrust', site.trust, 'estimate', `${site.name} 판매 구조 기준`);
  else set('sellerTrust', null, null, '판매처 정보 없음');

  // 배송
  if (p.overseas) set('shippingSpeed', 30, 'estimate', '해외 배송 (보통 1~3주)');
  else if (p.market === 'used') set('shippingSpeed', 60, 'estimate', '개인 거래 (직거래·택배 협의)');
  else set('shippingSpeed', 75, 'estimate', '국내 배송');
  if (p.shippingFee != null) set('shippingFee', p.shippingFee === 0 ? 100 : p.shippingFee <= 3000 ? 80 : p.shippingFee <= 6000 ? 60 : 35, 'data', p.shippingFee === 0 ? '무료배송' : `배송비 ${p.shippingFee.toLocaleString('ko-KR')}원`);
  else set('shippingFee', null, null, '배송비 정보 없음 (판매 페이지 확인)');

  // A/S·보증
  if (site?.officialStore) set('warranty', 95, 'estimate', '공식 판매처');
  else if (p.overseas) set('warranty', 30, 'estimate', '해외 구매 (국내 A/S 제한 가능)');
  else if (p.market === 'used' || p.market === 'resale') set('warranty', 35, 'estimate', '중고·리셀 (보증 승계 여부 확인 필요)');
  else if (p.market === 'new') set('warranty', 70, 'estimate', '국내 새상품 (보증 조건은 원문 확인)');
  else set('warranty', null, null, '보증 정보 없음');

  // 상품 상태
  if (p.market === 'new') set('condition', 100, p.fieldSources.market === 'api' ? 'data' : 'text', '새상품');
  else if (p.conditionGrade != null) set('condition', p.conditionGrade, p.fieldSources.conditionGrade ?? 'text', p.conditionText || '원문의 상태 표기 기준');
  else set('condition', null, null, '상태 정보 없음');

  // 정품 여부
  if (site?.officialStore) set('authenticity', 100, 'estimate', '공식 판매처');
  else if (site?.authenticityCheck) set('authenticity', 90, 'estimate', `${site.name} 검수 후 거래`);
  else if (p.market === 'used') set('authenticity', 45, 'estimate', '개인 거래 (정품 인증 직접 확인 필요)');
  else if (site) set('authenticity', site.trust >= 75 ? 75 : 55, 'estimate', '판매처 유형 기준');
  else set('authenticity', null, null, '확인 불가');

  return out;
}

export function hardFilter(p, parsed) {
  const cost = p.price;
  if (p.verification?.state === 'removed') return { ok: false, reason: `삭제되었거나 없는 상품 (판매 페이지 확인${p.verification.reason ? `: ${p.verification.reason}` : ''})` };
  if (p.verification?.state === 'soldout') return { ok: false, reason: '품절·판매 완료 (판매 페이지 확인)' };
  if (p.llm && p.llm.relevant === false) return { ok: false, reason: '찾는 상품과 관련이 적은 결과' };
  if (parsed.budgetMax != null && cost != null && cost > parsed.budgetMax) return { ok: false, reason: `예산 초과 (${cost.toLocaleString('ko-KR')}원)` };
  if (parsed.budgetMin != null && cost != null && cost < parsed.budgetMin) return { ok: false, reason: `예산 하한 미만 (${cost.toLocaleString('ko-KR')}원)` };
  if (parsed.condition === 'new' && (p.market === 'used' || p.market === 'resale')) return { ok: false, reason: '새상품 조건 불충족' };
  if (parsed.condition === 'used' && p.market === 'new') return { ok: false, reason: '중고 조건 불충족' };
  const hay = `${p.brand ?? ''} ${p.title}`.toLowerCase();
  const banned = (parsed.excludeBrands || []).find((b) => hay.includes(b.toLowerCase()));
  if (banned) return { ok: false, reason: `제외 브랜드 (${banned})` };
  if (p.llm?.mustHaveMet === 'no') return { ok: false, reason: `필수 조건 불충족${p.llm.mustHaveNote ? `: ${p.llm.mustHaveNote}` : ''}` };
  // 상황 추천의 물건 검색: "기타 피크"라면 제목·본문에 '기타'가 있어야 합니다 (피크 신발, 카포 가방 방지).
  if (parsed.requiredAny?.length) {
    const hay2 = `${p.title} ${p.snippet ?? ''}`.toLowerCase().replace(/\s+/g, '');
    if (!parsed.requiredAny.some((w) => hay2.includes(String(w).toLowerCase().replace(/\s+/g, '')))) return { ok: false, reason: `'${parsed.requiredAny.join('·')}'와 관련 없는 상품` };
  }
  // 관련성 규칙은 예산·상태 등 모든 필수 조건을 확인한 뒤 마지막에 봅니다.
  if (!p.llm && parsed.productType) {
    const r = ruleRelevance(p, parsed);
    if (!r.ok) return r;
    if (r.typeUnverified) return { ok: true, typeUnverified: true };
  }
  return { ok: true };
}

function templateReason(p, breakdown, parsed) {
  const bits = [];
  if (breakdown.price?.score != null && breakdown.price.score >= 80) bits.push('후보 중 가격이 낮은 편이에요');
  if (parsed.budgetMax && p.price != null) bits.push(`예산(${parsed.budgetMax.toLocaleString('ko-KR')}원) 안에 있어요`);
  if (breakdown.brand?.note === '선호 브랜드 일치') bits.push('선호 브랜드 상품이에요');
  if (p.market === 'new') bits.push('새상품이에요');
  if (p.conditionGrade >= 80) bits.push('상태 표기가 좋아요');
  return bits.length ? bits.join(', ') + '.' : '확인된 정보가 적어 판매 페이지에서 세부 조건을 확인해 주세요.';
}

export function rankProducts(products, parsed, weights) {
  const included = [];
  const excluded = [];
  const needsCheck = [];
  for (let p of products) {
    const f = hardFilter(p, parsed);
    if (!f.ok) { excluded.push({ ...p, excludedReason: f.reason }); continue; }
    if (f.typeUnverified) p = { ...p, typeUnverified: true };
    if (!p.isListing || ((parsed.budgetMax != null || parsed.budgetMin != null) && p.price == null)) {
      needsCheck.push({ ...p, checkReason: !p.isListing ? '상품 상세 페이지가 아닐 수 있어요' : '가격을 확인할 수 없어 예산 충족 여부를 알 수 없어요' });
      continue;
    }
    included.push(p);
  }

  const ctx = { range: priceRange(included), brands: parsed.brands || [], lowerBoundOnly: parsed.budgetMin != null && parsed.budgetMax == null };
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0) || 1;

  const ranked = included.map((p) => {
    const scores = criterionScores(p, ctx);
    let sum = 0, verifiedW = 0;
    const breakdown = [];
    for (const [key, w] of Object.entries(weights)) {
      if (!w) continue;
      const c = scores[key] ?? { score: null, basis: 'unknown', note: '' };
      sum += w * (c.score ?? NEUTRAL);
      if (c.score != null && c.basis !== 'estimate') verifiedW += w;
      breakdown.push({ key, label: CRITERIA[key].label, weight: w, ...c });
    }
    // 상품 종류가 제목·본문에서 확인되지 않은 결과는 순위를 낮춥니다 (AI 평가가 없을 때만 발생).
    const score = Math.max(0, Math.round(sum / totalWeight) - (p.typeUnverified ? 20 : 0));
    const confidence = Math.round((verifiedW / totalWeight) * 100);
    const scored = Object.fromEntries(breakdown.map((b) => [b.key, b]));
    const autoPros = breakdown.filter((b) => b.score != null && b.score >= 80 && b.basis !== 'estimate').map((b) => `${b.label}: ${b.note}`);
    const autoCons = breakdown.filter((b) => b.weight >= 3 && b.score == null).map((b) => `${b.label} 확인 필요`);
    return {
      ...p,
      score,
      confidence,
      breakdown,
      pros: p.llm?.pros?.length ? p.llm.pros : autoPros.slice(0, 3),
      cons: [...(p.typeUnverified ? [`${parsed.productType}인지 판매 페이지에서 확인 필요`] : []), ...(p.llm?.cons ?? []), ...autoCons].slice(0, 4),
      reason: p.llm?.reason || templateReason(p, scored, parsed),
    };
  });
  ranked.sort((a, b) => b.score - a.score || b.confidence - a.confidence || (a.totalCost ?? Infinity) - (b.totalCost ?? Infinity));
  return { ranked, excluded, needsCheck };
}
