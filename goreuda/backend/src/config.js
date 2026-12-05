// 환경변수 → 설정. API 키는 서버에만 존재하며 응답으로 내보내지 않습니다.
import 'dotenv/config';
import { fileURLToPath } from 'node:url';

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT || 4000),
    anthropicApiKey: env.ANTHROPIC_API_KEY || '',
    verifyPages: env.GOREUDA_VERIFY_PAGES !== '0', // 판매 페이지 직접 확인 (0이면 끔)
    anthropicBaseUrl: env.ANTHROPIC_BASE_URL || '',
    llmModel: env.GOREUDA_LLM_MODEL || 'claude-opus-5-5',
    exaApiKey: env.EXA_API_KEY || '',
    serpapiKey: env.SERPAPI_API_KEY || '',
    serpapiMonthlyLimit: Number(env.SERPAPI_MONTHLY_LIMIT) > 0 ? Number(env.SERPAPI_MONTHLY_LIMIT) : 90,
    coupangAccessKey: env.COUPANG_ACCESS_KEY || '',
    coupangSecretKey: env.COUPANG_SECRET_KEY || '',
    ebayClientId: env.EBAY_CLIENT_ID || '',
    ebayClientSecret: env.EBAY_CLIENT_SECRET || '',
    usdKrw: Number(env.USD_KRW_RATE || 0) || null, // 해외 가격 원화 환산용. 비워 두면 원화 환산을 하지 않습니다.
    dbFile: env.GOREUDA_DB || 'data/goreuda.db',
    corsOrigin: env.CORS_ORIGIN || '',
    // 프론트엔드 빌드 결과(frontend/dist)가 있으면 같은 서버에서 함께 제공합니다.
    staticDir: env.GOREUDA_STATIC_DIR || fileURLToPath(new URL('../../frontend/dist', import.meta.url)),
  };
}
