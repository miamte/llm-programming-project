// 구매 가이드: 후기·커뮤니티 글을 찾아 "구매 전에 알아 두면 좋은 점"을 짧게 정리합니다.
//
// 1) Exa 로 최근 2년 안의 후기·블로그·커뮤니티 글을 찾습니다 (쇼핑몰 판매 페이지는 제외).
//    각 글에 대해 Exa 가 주의할 점 중심의 짧은 요약(summary)과 핵심 문장(highlights)을 돌려줍니다.
// 2) Claude 키가 있으면 여러 글을 종합해 주의할 점·팁·구매 전 확인할 것으로 정리합니다.
//    키가 없으면 글 요약 문장을 주의/팁으로 나눠 그대로 보여 줍니다.
// 모든 항목은 출처 글 번호를 달고, 글에 없는 내용은 만들지 않습니다.

import { fetchJson, ProviderError } from '../providers/http.js';
import { SITES } from '../sites/catalog.js';
import { clean } from './product.js';
import { isLlmConfigured, summarizeGuideWithClaude } from '../llm/claude.js';

const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

// 판매 페이지만 나오는 쇼핑몰·가격비교 사이트는 후기 검색에서 뺍니다.
const SHOP_DOMAINS = [...new Set(SITES.filter((s) => !['google.com'].includes(s.domain)).map((s) => s.domain))];

const COMMUNITY_DOMAINS = ['clien.net', 'ppomppu.co.kr', 'ruliweb.com', 'fmkorea.com', 'dcinside.com', 'theqoo.net', 'mlbpark.donga.com', 'reddit.com', 'quasarzone.com', 'dvdprime.com', 'tistory.com', 'brunch.co.kr', 'velog.io'];

const CAUTION = /(단점|주의|조심|불편|고장|문제|아쉽|아쉬운|후회|비추|불량|하자|확인해야|확인하세요|체크|피하|약하|무겁|시끄럽|소음|발열|배터리 수명|AS|A\/S|가품|짝퉁|사기)/;

export function splitSentences(text = '') {
  return String(text).split(/(?<=[.!?。])\s+|\n+|(?<=다\.)\s*/).map((s) => clean(s).replace(/^(?:[-•*]|\d{1,2}[.)](?!\d))\s*/, '').replace(/^[-•*\s]+/, '')).filter((s) => s.length >= 12 && s.length <= 180);
}

const LEAD = /^(또한|그리고|하지만|다만|특히|그러나|따라서|결론적으로|요약하면|이 글은|글쓴이는|작성자는|필자는)[,\s]*/;
const META = /(비교\s?글|정리한\s?글|소개합니다|글이에요|글입니다|점수표|리뷰입니다|평가됐|평가됨|평가되었|종\s?중)/;
// 갤럭시 버즈·에어팟처럼 이름 있는 제품, 스위치 이름 등
const NAMED = /(갤럭시|버즈|에어팟|소니|보스|다이나믹스|QCY|베이스어스)/i;
const POSITIVE = /(강점|장점|좋습|좋아요|좋다|추천|적합|최강|우수|만족)/;
// 모델명(VS350, AZ100, E-100)이나 점수("176점")가 들어간 문장은 특정 제품 이야기로 봅니다.
const MODEL_SPECIFIC = /([A-Za-z]{1,6}-?\d{2,4}[A-Za-z]?\b)|(\d+점\))|(\bPro\b|\bPlus\b)/;

/** Exa 요약에서 "주의:/팁:" 꼬리표 단위로 나눠 각각 분류합니다. 한 줄에 여러 항목이 붙어 와도 처리합니다. */
export function parseSummary(summary) {
  const text = String(summary).replace(/Summary\s*[:：]\s*/gi, ' ').replace(/(^|\n)\s*[-•*]\s*/g, '$1').replace(/\s+-\s+(?=(주의|팁|주|기준)\s*[:：])/g, ' ');
  const parts = text.split(/(?=(?:주의|팁|주|기준)\s*[:：])/).map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const m = part.match(/^(주의|팁|주|기준)\s*[:：]\s*([\s\S]*)$/);
    const body = m ? m[2] : part;
    if (m && m[1] === '기준') {
      const k = parseCriterion(body.split('\n')[0]);
      if (k) out.push({ kind: 'k', ...k, text: `${k.factor}: ${k.how}`, raw: body.split('\n')[0] });
      continue;
    }
    for (const sent of splitSentences(body).slice(0, m ? 1 : 2)) {
      let kind = m ? (m[1] === '팁' ? 't' : 'c') : CAUTION.test(sent) ? 'c' : 't';
      if (kind === 'c' && POSITIVE.test(sent) && !CAUTION.test(sent)) kind = 't'; // "강점이다"는 주의가 아님
      out.push({ kind, text: tidy(sent), raw: sent });
    }
  }
  return out;
}

/** Exa 답변이 "기준/주의/팁"을 제목 줄로 묶어 쓰면, 아래 줄마다 꼬리표("기준: ")를 붙여 같은 형식으로 맞춥니다. */
export function normalizeSections(answer) {
  let section = null;
  const out = [];
  for (const raw of String(answer || '').replace(/\*\*/g, '').split('\n')) {
    const line = raw.replace(/^\s*(#+|[-•*]|\d{1,2}[.)])\s*/, '').trim();
    if (!line) continue;
    const head = line.match(/^(?:[^:：]{0,8}\s)?(기준|주의|팁)(?:할\s*점|사항)?\s*(?:\(\d\))?\s*[:：]?\s*$/);
    if (head) { section = head[1]; continue; }
    if (/^(기준|주의|팁|주)\s*[:：]/.test(line) || !section) { out.push(line); continue; }
    out.push(`${section}: ${line}`);
  }
  // 제목 줄로 나뉜 답변이면 첫 제목 앞의 인사·소개 문장은 버립니다.
  return (section ? out.filter((l) => /^(기준|주의|팁|주)\s*[:：]/.test(l)) : out).join('\n');
}

/** "크기 - 책상 폭을 재고 여유 10cm를 두세요" → { factor, how } */
export function parseCriterion(line) {
  const t = clean(String(line).replace(/\*\*/g, '')).replace(/\s*(\[\d{1,2}\]\s*)+/g, ' ').replace(/\s+([.。])/g, '$1').trim();
  const m = t.match(/^(.{1,18}?)\s*(?:\s[-–—]\s|[:：]|\s?→\s?)\s*(.+)$/);
  if (!m) return null;
  const factor = m[1].replace(/^[-•*\d.)\s]+/, '').replace(/\s*(확인|판단|고르는|선택)?\s*(방법|기준)$/, '').trim();
  let how = m[2].trim();
  if (factor.length < 2 || how.length < 6) return null;
  if (how.length > 90) how = how.slice(0, 88).replace(/\s\S*$/, '') + '…';
  return { factor, how };
}

export function tidy(sent) {
  let t = clean(sent).replace(/^[^:：]{0,25}(알아둘 점|주의할 점|팁|요약)\s*[:：]\s*/, '').replace(LEAD, '');
  t = t.replace(/^(.{2,25}?)\s*(확인|판단|고르는|선택)?\s*방법\s*[:：]\s*/, '$1: ');
  t = t.replace(/\s*(\[\d{1,2}\]\s*)+(?=[.。]?\s*$)/, '').replace(/\s*(\[\d{1,2}\])+/g, '').trim();
  return t.length > 70 ? t.slice(0, 68).replace(/\s\S*$/, '') + '…' : t;
}

/** Claude 없이: 글 요약을 주의할 점과 도움이 되는 정보로 나눕니다. 여러 글에서 골고루 뽑습니다. */
export function ruleGuide(sources) {
  const perSource = sources.map((s, i) => {
    const items = parseSummary(s.summary || '');
    if (!items.length) for (const sent of splitSentences(s.highlights.join(' '))) items.push({ kind: CAUTION.test(sent) ? 'c' : 't', text: tidy(sent) });
    return items
      .filter((x) => x.text.length >= 10 && !(/\d[\d,]*\s?원/.test(x.text) && x.text.length < 40))
      .filter((x) => !MODEL_SPECIFIC.test(x.text) && !META.test(x.text) && !NAMED.test(x.text)) // 특정 제품·글 소개 문장은 조언이 아니므로 뺌
      .map((x) => ({ ...x, src: i + 1 }));
  });
  const cautions = [];
  const tips = [];
  const seen = new Set();
  for (let round = 0; round < 4; round++) {
    for (const items of perSource) {
      const x = items[round];
      if (!x) continue;
      const key = x.text.replace(/\s+/g, '').slice(0, 20);
      if (seen.has(key)) continue;
      seen.add(key);
      (x.kind === 'c' ? cautions : tips).push({ text: x.text, sources: [x.src] });
    }
  }
  return { criteria: [], summary: null, cautions: cautions.slice(0, 5), tips: tips.slice(0, 4), checklist: [] };
}

/** Exa Answer: Exa가 웹 글을 읽고 출처와 함께 답을 씁니다 (Exa 키만으로 동작). */
async function exaAnswerGuide({ topic, used, cfg, fetchImpl }) {
  const data = await fetchJson('https://api.exa.ai/answer', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.exaApiKey },
    body: JSON.stringify({
      query: `${topic}${used}을(를) 사려는 사람을 위한 구매 가이드를 실제 사용 후기와 커뮤니티 글을 근거로 정리해 주세요.
형식: 한 줄에 하나씩, "기준:" 4줄, "주의:" 4줄, "팁:" 3줄.
- "기준:" 줄은 "기준: 따져 볼 요소 - 그 요소를 판단하는 방법" 형식입니다. 요소는 10자 이내(예: 크기, 소재, 소음), 판단 방법은 50자 이내의 구체적인 한국어 문장(무엇을 재거나 확인하고 어떤 값이면 좋은지).
- "주의:"는 흔한 단점·불량·후회 포인트, "팁:"은 고르는 요령이며 각 40자 이내의 쉬운 한국어 문장입니다.
규칙: 특정 제품명·모델명·점수·순위는 쓰지 말고, 누구에게나 해당되는 조언만 쓰세요. 근거 없는 내용은 쓰지 마세요.`,
      text: false,
    }),
  }, { fetchImpl, timeoutMs: 30000 });
  const all = parseSummary(normalizeSections(data.answer));
  const criteria = all.filter((x) => x.kind === 'k' && !MODEL_SPECIFIC.test(x.how) && !NAMED.test(x.how)).slice(0, 4);
  const items = all.filter((x) => x.kind !== 'k')
    .filter((x) => x.text.length >= 8 && !MODEL_SPECIFIC.test(x.text) && !META.test(x.text) && !NAMED.test(x.text));
  const seen = new Set();
  const uniq = items.filter((x) => { const k = x.text.replace(/\s+/g, '').slice(0, 12); if (seen.has(k)) return false; seen.add(k); return true; });
  const sources = (data.citations || []).filter((c) => c.url).slice(0, 8).map((c) => {
    let host = '';
    try { host = new URL(c.url).hostname.replace(/^www\./, ''); } catch { /* 무시 */ }
    return { title: clean(c.title || host).slice(0, 100), url: c.url, site: host, publishedDate: c.publishedDate || null };
  });
  // 답변 문장 끝의 "[1][2]" 인용 번호를 출처 번호로 옮깁니다.
  const withRefs = (x) => {
    const refs = [...x.raw.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= sources.length);
    return { text: x.text, sources: [...new Set(refs)].slice(0, 3) };
  };
  const cautions = uniq.filter((x) => x.kind === 'c').slice(0, 4).map(withRefs);
  const tips = uniq.filter((x) => x.kind === 't').slice(0, 3).map(withRefs);
  return { criteria: criteria.map((x) => ({ ...withRefs(x), factor: x.factor, how: x.how, text: undefined })), summary: null, cautions, tips, checklist: [], sources };
}

export async function buildGuide({ parsed, cfg, fetchImpl }) {
  if (!cfg.exaApiKey) throw new ProviderError('not_configured');
  const topic = [parsed.productType, parsed.purpose].filter(Boolean).join(' ').slice(0, 60);
  const key = `${topic}|${parsed.condition}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, cached: true };

  const usedWord = parsed.condition === 'used' ? ' 중고' : '';
  if (!isLlmConfigured(cfg) && cfg.guideMode !== 'search') {
    try {
      const g = await exaAnswerGuide({ topic, used: usedWord, cfg, fetchImpl });
      if (g.cautions.length + g.tips.length + g.criteria.length >= 3) {
        const value = { topic, by: 'exa-answer', ...g, fetchedAt: new Date().toISOString() };
        cache.set(key, { at: Date.now(), value });
        return { ...value, cached: false };
      }
    } catch (e) { console.warn('[guide] Exa answer 실패, 검색+요약 방식으로 전환:', e.code || e.message); }
  }

  const since = new Date(Date.now() - 2 * 365 * 24 * 3600 * 1000).toISOString();
  const used = parsed.condition === 'used' ? ' 중고 거래' : '';
  const contents = {
    highlights: { numSentences: 2, highlightsPerUrl: 3, query: `${topic} 단점 주의할 점 고장 후회 추천 팁` },
    summary: { query: `이 글에서 ${topic}을(를) 사려는 사람에게 도움이 되는 내용만 뽑아, 한 줄에 하나씩 최대 4줄로 쓰세요. 각 줄은 "주의:" 또는 "팁:"으로 시작하고 40자 이내의 쉬운 한국어 문장입니다. 글에 없는 내용은 쓰지 마세요.` },
  };
  const call = (body) => fetchJson('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.exaApiKey },
    body: JSON.stringify({ type: 'auto', startPublishedDate: since, contents, ...body }),
  }, { fetchImpl, timeoutMs: 25000 });
  // 실제 사용자 글이 많은 커뮤니티와 일반 후기 글을 나눠 찾아 섞습니다.
  const [community, general] = await Promise.allSettled([
    call({ query: `${topic}${used} 후기 단점 추천`, numResults: 4, includeDomains: COMMUNITY_DOMAINS }),
    call({ query: `${topic}${used} 구매 후기 장단점 살 때 주의할 점`, numResults: 6, excludeDomains: [...SHOP_DOMAINS, ...COMMUNITY_DOMAINS] }),
  ]);
  if (community.status === 'rejected' && general.status === 'rejected') throw general.reason;
  const results = [];
  const a = community.status === 'fulfilled' ? community.value.results || [] : [];
  const b = general.status === 'fulfilled' ? general.value.results || [] : [];
  const seenUrl = new Set();
  const push = (r) => { if (r && !seenUrl.has(r.url)) { seenUrl.add(r.url); results.push(r); } };
  for (let i = 0; i < Math.max(a.length, b.length); i++) { push(a[i]); push(b[i]); }
  const data = { results };

  const sources = (data.results || [])
    .filter((r) => r.url && r.title)
    .map((r) => {
      let host = '';
      try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch { /* 무시 */ }
      return { title: clean(r.title).slice(0, 100), url: r.url, site: host, publishedDate: r.publishedDate || null, summary: clean(r.summary || ''), highlights: (r.highlights || []).map(clean) };
    })
    .filter((s) => s.summary || s.highlights.length)
    .slice(0, 8);

  let guide;
  let by = 'rules';
  if (sources.length && isLlmConfigured(cfg)) {
    try {
      guide = await summarizeGuideWithClaude({ topic, parsed, sources }, cfg);
      by = 'llm';
    } catch { guide = null; }
  }
  if (!guide) guide = ruleGuide(sources);

  const value = {
    topic,
    by,
    ...guide,
    sources: sources.map(({ title, url, site, publishedDate }) => ({ title, url, site, publishedDate })),
    fetchedAt: new Date().toISOString(),
  };
  // 예비 방식(rules) 결과는 10분만 저장해, 일시적인 실패가 하루 동안 남지 않게 합니다.
  if (sources.length) cache.set(key, { at: by === 'rules' ? Date.now() - CACHE_MS + 10 * 60 * 1000 : Date.now(), value });
  return { ...value, cached: false };
}
