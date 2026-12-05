// 외부 API 호출 공통 처리: 타임아웃, 오류 코드 표준화
export class ProviderError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code; // invalid_key | no_credits | rate_limit | access | timeout | unavailable | not_configured
    this.status = status;
  }
}

export async function fetchJson(url, init = {}, { timeoutMs = 15000, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'follow' });
  } catch (e) {
    throw new ProviderError(e.name === 'AbortError' ? 'timeout' : 'unavailable', e.message);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const code = { 400: 'bad_request', 401: 'invalid_key', 402: 'no_credits', 403: 'access', 429: 'rate_limit' }[res.status] || 'unavailable';
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch {}
    throw new ProviderError(code, `HTTP ${res.status} ${detail}`, res.status);
  }
  return res.json();
}

export const ERROR_MESSAGES = {
  not_configured: 'API 키가 설정되지 않았어요.',
  invalid_key: 'API 키가 올바르지 않아요.',
  no_credits: 'API 크레딧이 부족해요.',
  rate_limit: '요청 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',
  quota: '이번 달 무료 검색 횟수를 다 써서 다음 달까지 쉬어요. 바로가기로 확인해 주세요.',
  access: 'API 접근 권한이 없어요.',
  timeout: '응답 시간이 초과됐어요.',
  bad_request: '요청 형식 오류가 발생했어요.',
  unavailable: '서비스에 연결하지 못했어요.',
};
