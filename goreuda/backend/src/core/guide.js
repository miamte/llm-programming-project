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
  return String(text).split(/(?<=[.!?。])\s+|\n+|(?<=다\.)\s*/).map((s) => clean(s).replace(/^[-•*\d.)\s]+/, '')).filter((s) => s.length >= 12 && s.length <= 180);
}

const LEAD = /^(또한|그리고|하지만|다만|특히|그러나|따라서|결론적으로|요약하면|이 글은|글쓴이는|작성자는|필자는)[,\s]*/;
const POSITIVE = /(강점|장점|좋습|좋아요|좋다|추천|적합|최강|우수|만족)/;
// 모델명(VS350, AZ100, E-100)이나 점수("176점")가 들어간 문장은 특정 제품 이야기로 봅니다.
const MODEL_SPECIFIC = /([A-Za-z]{1,6}-?\d{2,4}[A-Za-z]?\b)|(\d+점\))|(\bPro\b|\bPlus\b)/;

/** Exa 요약에서 "주의:/팁:" 꼬리표 단위로 나눠 각각 분류합니다. 한 줄에 여러 항목이 붙어 와도 처리합니다. */
export function parseSummary(summary) {
  const text = String(summary).replace(/Summary\s*[:：]\s*/gi, ' ').replace(/(^|\n)\s*[-•*]\s*/g, '$1').replace(/\s+-\s+(?=(주의|팁|주)\s*[:：])/g, ' ');
  const parts = text.split(/(?=(?:주의|팁|주)\s*[:：])/).map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const m = part.match(/^(주의|팁|주)\s*[:：]\s*([\s\S]*)$/);
    const body = m ? m[2] : part;
    for (const sent of splitSentences(body).slice(0, m ? 1 : 2)) {
      let kind = m ? (m[1] === '팁' ? 't' : 'c') : CAUTION.test(sent) ? 'c' : 't';
      if (kind === 'c' && POSITIVE.test(sent) && !CAUTION.test(sent)) kind = 't'; // "강점이다"는 주의가 아님
      out.push({ kind, text: tidy(sent) });
    }
  }
  return out;
}

export function tidy(sent) {
  let t = clean(sent).replace(/^[^:：]{0,25}(알아둘 점|주의할 점|팁|요약)\s*[:：]\s*/, '').replace(LEAD, '');
  t = t.replace(/\s*\[\d+\]\s*$/, '').trim();
  return t.length > 70 ? t.slice(0, 68).replace(/\s\S*$/, '') + '…' : t;
}

/** Claude 없이: 글 요약을 주의할 점과 도움이 되는 정보로 나눕니다. 여러 글에서 골고루 뽑습니다. */
export function ruleGuide(sources) {
  const perSource = sources.map((s, i) => {
    const items = parseSummary(s.summary || '');
    if (!items.length) for (const sent of splitSentences(s.highlights.join(' '))) items.push({ kind: CAUTION.test(sent) ? 'c' : 't', text: tidy(sent) });
    return items
      .filter((x) => x.text.length >= 10 && !(/\d[\d,]*\s?원/.test(x.text) && x.text.length < 40))
      .filter((x) => !MODEL_SPECIFIC.test(x.text)) // 특정 제품 리뷰 문장은 일반 조언이 아니므로 뺌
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
  return { summary: null, cautions: cautions.slice(0, 5), tips: tips.slice(0, 4), checklist: [] };
}

export async function buildGuide({ parsed, cfg, fetchImpl }) {
  if (!cfg.exaApiKey) throw new ProviderError('not_configured');
  const topic = [parsed.productType, parsed.purpose].filter(Boolean).join(' ').slice(0, 60);
  const key = `${topic}|${parsed.condition}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, cached: true };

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
  if (sources.length) cache.set(key, { at: Date.now(), value });
  return { ...value, cached: false };
}
