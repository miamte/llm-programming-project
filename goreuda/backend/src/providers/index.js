// 검색 공급자 레지스트리. 새 공식 API(예: 11번가, 쿠팡 파트너스)를 붙일 때
// 같은 인터페이스({ id, name, kind, isConfigured, search })로 파일을 만들고 여기에 등록하면 됩니다.
import { exaProvider } from './exa.js';
import { ebayProvider } from './ebay.js';
import { coupangProvider } from './coupang.js';
import { serpapiProvider } from './serpapi.js';

// 참고: 네이버 쇼핑 검색 API(openapi.naver.com/v1/search/shop.json)는 2026-07-31 종료되었고
// NAVER API HUB에도 후속 API가 없어 사용하지 않습니다. 네이버쇼핑·스마트스토어는 Exa 웹 검색으로 찾습니다.
export const PROVIDERS = [exaProvider, serpapiProvider, coupangProvider, ebayProvider];
export const providerById = new Map(PROVIDERS.map((p) => [p.id, p]));
