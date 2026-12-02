// 검색 공급자 레지스트리. 새 공식 API(예: 11번가, 쿠팡 파트너스)를 붙일 때
// 같은 인터페이스({ id, name, kind, isConfigured, search })로 파일을 만들고 여기에 등록하면 됩니다.
import { naverProvider } from './naver.js';
import { exaProvider } from './exa.js';
import { ebayProvider } from './ebay.js';

export const PROVIDERS = [naverProvider, exaProvider, ebayProvider];
export const providerById = new Map(PROVIDERS.map((p) => [p.id, p]));
