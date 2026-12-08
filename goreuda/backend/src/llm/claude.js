// Claude 를 이용한 (1) 자연어 구매 조건 분석, (2) 상품별 근거 기반 평가·추천 설명
// 필요 키: ANTHROPIC_API_KEY (서버 환경변수)
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ParsedQuerySchema, ProductAnalysisSchema, GuideSchema, SituationSchema } from './schemas.js';

let client = null;
let clientKey = null;
function getClient(cfg) {
  if (!client || clientKey !== cfg.anthropicApiKey) {
    client = new Anthropic({ apiKey: cfg.anthropicApiKey, baseURL: cfg.anthropicBaseUrl || undefined, maxRetries: 1, timeout: 60_000 });
    clientKey = cfg.anthropicApiKey;
  }
  return client;
}

export const isLlmConfigured = (cfg) => Boolean(cfg.anthropicApiKey);

const PARSE_SYSTEM = `당신은 한국어 쇼핑 도우미 '고르다'의 구매 조건 분석기입니다.
사용자의 문장에서 구매 조건을 추출합니다.
- 금액은 원 단위 정수로 변환합니다 (예: "100만 원 이하" → budgetMax 1000000, "50만원대" → budgetMin 500000, budgetMax 599999).
- 사용자가 말하지 않은 조건은 만들지 않습니다. 언급이 없으면 null 또는 빈 배열로 둡니다.
- "상태 좋은 중고" 처럼 중고를 원하면 condition 은 used, 리셀/한정판 시세를 원하면 resale 입니다.
- searchQuery 는 쇼핑몰에서 실제 상품이 잘 검색되도록 상품명·모델명·핵심 속성 위주로 짧게 씁니다.`;

const ANALYZE_SYSTEM = `당신은 쇼핑 추천 서비스 '고르다'의 상품 평가자입니다.
각 상품에 대해 주어진 제목·판매처·가격·본문 발췌만 근거로 평가합니다.
절대 규칙:
- 주어진 텍스트에 없는 사양, 평점, 후기, 가격, 상태를 지어내지 않습니다.
- scores 에는 원문에 근거 문구가 있는 항목만 넣고, evidence 에 그 문구를 그대로 인용합니다.
- 근거가 부족하면 해당 항목을 넣지 않습니다. 장단점도 확인된 사실에서만 씁니다.
- 확인할 수 없는 정보는 cons 에 "~ 정보 확인 필요"처럼 적을 수 있습니다.
- 사용자가 찾는 상품이 아니거나(액세서리, 다른 모델, 기사·블로그) 판매 페이지가 아니면 relevant=false 입니다.
- 필수 조건 충족 여부는 근거가 있으면 yes/no, 없으면 unknown 입니다.
모든 문장은 한국어로 씁니다.`;

function ensureOk(response) {
  if (response.stop_reason === 'refusal') throw Object.assign(new Error('llm_refusal'), { code: 'llm_refusal' });
  if (!response.parsed_output) throw Object.assign(new Error('llm_parse_failed'), { code: 'llm_parse_failed' });
  return response.parsed_output;
}

export async function parseQueryWithClaude(text, cfg) {
  const response = await getClient(cfg).messages.parse({
    model: cfg.llmModel,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(ParsedQuerySchema) },
    system: PARSE_SYSTEM,
    messages: [{ role: 'user', content: text }],
  });
  return ensureOk(response);
}

export async function analyzeProductsWithClaude({ parsed, products }, cfg) {
  if (!products.length) return { items: [] };
  const payload = products.map((p) => ({
    id: p.id,
    title: p.title,
    site: p.siteName,
    price: p.price,
    priceSource: p.fieldSources?.price ?? null,
    market: p.market,
    brandFromApi: p.brand,
    category: p.category,
    text: (p.snippet || '').slice(0, 500),
  }));
  const userContent = `사용자 조건:
${JSON.stringify({
    상품: parsed.productType, 예산상한: parsed.budgetMax, 예산하한: parsed.budgetMin, 상태: parsed.condition,
    브랜드: parsed.brands, 용도: parsed.purpose, 필수조건: parsed.mustHave, 선호조건: parsed.niceToHave,
  }, null, 0)}

검색된 상품 (${payload.length}개):
${JSON.stringify(payload, null, 0)}

모든 상품 id 에 대해 items 를 하나씩 반환하세요.`;
  const response = await getClient(cfg).messages.parse({
    model: cfg.llmModel,
    max_tokens: 16000,
    output_config: { effort: 'low', format: zodOutputFormat(ProductAnalysisSchema) },
    system: ANALYZE_SYSTEM,
    messages: [{ role: 'user', content: userContent }],
  });
  return ensureOk(response);
}

const GUIDE_SYSTEM = `당신은 쇼핑 도우미 '고르다'의 구매 가이드 작성자입니다.
주어진 후기·커뮤니티 글 요약만 근거로, 이 상품을 사려는 사람에게 도움이 되는 정보를 짧게 정리합니다.
절대 규칙:
- 글에 없는 내용, 수치, 모델 평가를 지어내지 않습니다. 각 항목에 근거 글 번호를 답니다.
- 여러 글에서 공통으로 나온 내용을 우선합니다. 특정 판매자 광고 문구는 쓰지 않습니다.
- 근거가 약하면 항목 수를 줄입니다. 모든 문장은 쉬운 한국어로 씁니다.
- criteria 에는 이 물건을 살 때 따져 봐야 할 기준(예: 크기, 소재, 소음)과 그 기준을 판단하는 방법을 씁니다. 특정 제품명은 쓰지 않습니다.`;

export async function summarizeGuideWithClaude({ topic, parsed, sources }, cfg) {
  const docs = sources.map((s, i) => `[${i + 1}] ${s.title} (${s.site}${s.publishedDate ? ', ' + s.publishedDate.slice(0, 10) : ''})\n요약: ${s.summary}\n발췌: ${s.highlights.join(' / ')}`).join('\n\n');
  const response = await getClient(cfg).messages.parse({
    model: cfg.llmModel,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(GuideSchema) },
    system: GUIDE_SYSTEM,
    messages: [{ role: 'user', content: `찾는 상품: ${topic}${parsed.condition === 'used' ? ' (중고)' : ''}\n예산: ${parsed.budgetMax ?? '제한 없음'}\n\n글 목록:\n${docs}` }],
  });
  const out = ensureOk(response);
  const valid = (pts) => pts.map((p) => ({ ...p, sources: p.sources.filter((n) => n >= 1 && n <= sources.length) })).filter((p) => p.sources.length);
  return { criteria: (out.criteria || []).map((c) => ({ ...c, sources: c.sources.filter((n) => n >= 1 && n <= sources.length) })).slice(0, 4), summary: out.summary, cautions: valid(out.cautions).slice(0, 5), tips: valid(out.tips).slice(0, 4), checklist: out.checklist.slice(0, 4) };
}

const SITUATION_SYSTEM = `당신은 쇼핑 도우미 '고르다'입니다. 사용자가 상품 이름 대신 상황이나 목적을 말하면,
그 상황에 실제로 도움이 되는 물건 3~5가지를 꼭 필요한 것부터 고릅니다.
- 물건 이름은 쇼핑몰에서 검색할 일반 명칭으로 씁니다. 브랜드·모델명은 쓰지 않습니다.
- searchQuery는 다른 상품과 헷갈리지 않게 씁니다. 예: 기타 연주 상황의 '피크'는 '기타 피크' (피크라는 신발 브랜드가 있음).
- 서로 겹치지 않는 물건을 고르고, 이유는 짧은 한국어 한 문장으로 씁니다.`;

export async function suggestSituationItemsWithClaude(text, cfg) {
  const response = await getClient(cfg).messages.parse({
    model: cfg.llmModel,
    max_tokens: 2000,
    output_config: { effort: 'low', format: zodOutputFormat(SituationSchema) },
    system: SITUATION_SYSTEM,
    messages: [{ role: 'user', content: text }],
  });
  return ensureOk(response);
}
