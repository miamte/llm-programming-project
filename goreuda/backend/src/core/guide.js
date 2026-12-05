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

const CAUTION = /(단점|주의|조심|불편|고장|문제|아쉽|아쉬운|후회|비추|불량|하자|확인해야|확인하세요|체크|피하|약하|무겁|시끄럽|소음|발열|배터리 수명|AS|A\/S|가품|짝퉁|사기)/;

export function splitSentences(text = '') {
  return String(text).split(/(?<=[.!?。])\s+|\n+|(?<=다\.)\s*/).map((s) => clean(s).replace(/^[-•*\d.)\s]+/, '')).filter((s) => s.length >= 12 && s.length <= 180);
}

/** Claude 없이: 글 요약 문장을 주의할 점과 도움이 되는 정보로 나눕니다. */
export function ruleGuide(sources) {
  const cautions = [];
  const tips = [];
  const seen = new Set();
  sources.forEach((s, i) => {
    for (const sent of splitSentences(s.summary || s.highlights.join(' '))) {
      const key = sent.replace(/\s+/g, '').slice(0, 24);
      if (seen.has(key)) continue;
      if (/\d[\d,]*\s?원/.test(sent) && sent.length < 40) continue; // 가격만 적힌 판매 문구는 빼기
      seen.add(key);
      (CAUTION.test(sent) ? cautions : tips).push({ text: sent, sources: [i + 1] });
    }
  });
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
  const data = await fetchJson('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': cfg.exaApiKey },
    body: JSON.stringify({
      query: `${topic}${used} 구매 후기 장단점 살 때 주의할 점`,
      type: 'auto',
      numResults: 8,
      startPublishedDate: since,
      excludeDomains: SHOP_DOMAINS,
      contents: {
        highlights: { numSentences: 2, highlightsPerUrl: 3, query: `${topic} 단점 주의할 점 고장 후회 추천 팁` },
        summary: { query: `이 글에서 ${topic}을(를) 사려는 사람이 알아야 할 주의할 점, 단점, 구매 팁만 한국어로 2~3문장으로 요약하세요. 글에 없는 내용은 쓰지 마세요.` },
      },
    }),
  }, { fetchImpl, timeoutMs: 25000 });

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
