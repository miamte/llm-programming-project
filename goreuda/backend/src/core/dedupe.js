// 검색 결과 중복 제거 및 "같은 모델" 묶기

const TRACKING = /^(utm_|n_|nv_|nt_|ref|tracking|src|from|NaPm|cmpid|gclid|fbclid|spm|_trkparms|_trksid|itemPosition|campaign)/i;

export function canonicalUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = '';
    u.hostname = u.hostname.replace(/^(www|m|mobile)\./, '');
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    let s = u.toString();
    if (s.endsWith('/')) s = s.slice(0, -1);
    return s.toLowerCase();
  } catch {
    return String(raw).toLowerCase();
  }
}

const NOISE = /(무료배송|당일발송|당일출고|정품|공식|국내정품|새상품|특가|할인|최저가|쿠폰|best|hot|new|sale|이벤트|사은품|증정|정식수입|병행수입|빠른배송|로켓배송|오늘출발)/gi;

export function titleKey(title = '') {
  return String(title)
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, ' ')
    .replace(NOISE, ' ')
    .replace(/[^0-9a-z가-힣]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 0)
    .join(' ')
    .trim();
}

function tokens(s) {
  return new Set(titleKey(s).split(' ').filter((w) => w.length > 1 || /\d/.test(w)));
}

export function similarity(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** 같은 URL, 같은 판매처의 같은 제목+가격 상품을 하나로 합칩니다. 정보가 더 많은 쪽을 남깁니다. */
export function dedupeProducts(products) {
  const richness = (p) => ['price', 'image', 'brand', 'shippingFee', 'rating', 'conditionGrade'].filter((k) => p[k] != null).length + (p.provider === 'exa' ? 0 : 1);
  const byKey = new Map();
  let removed = 0;
  for (const p of products) {
    const keys = [canonicalUrl(p.url), `${p.siteName}|${titleKey(p.title)}|${p.price ?? '-'}`];
    const existingKey = keys.find((k) => byKey.has(k));
    if (existingKey) {
      removed++;
      const prev = byKey.get(existingKey);
      if (richness(p) > richness(prev)) for (const k of keys) byKey.set(k, p);
      continue;
    }
    for (const k of keys) byKey.set(k, p);
  }
  const unique = [...new Set(byKey.values())];
  return { products: unique, removed };
}

/**
 * 여러 판매처에서 파는 같은 모델을 묶습니다.
 * LLM이 브랜드·모델명을 확인한 경우 그것을, 아니면 제목 유사도(Jaccard ≥ 0.6)를 사용합니다.
 */
export function groupSameModel(products, threshold = 0.6) {
  const groups = [];
  for (const p of products) {
    const modelKey = p.brand && p.model ? `${p.brand} ${p.model}`.toLowerCase().replace(/\s+/g, ' ') : null;
    let g = modelKey ? groups.find((x) => x.modelKey === modelKey) : null;
    if (!g) g = groups.find((x) => !modelKey && !x.modelKey && x.market === p.market && similarity(x.title, p.title) >= threshold);
    if (!g) {
      g = { id: `g${groups.length + 1}`, modelKey, title: p.title, market: p.market, members: [] };
      groups.push(g);
    }
    g.members.push(p.id);
    p.groupId = g.id;
  }
  return groups.filter((g) => g.members.length > 1);
}
