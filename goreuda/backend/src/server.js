import { loadConfig } from './config.js';
import { openStore } from './store/db.js';
import { createApp } from './app.js';

const cfg = loadConfig();
const store = openStore(cfg.dbFile);
const app = createApp({ cfg, store });

app.listen(cfg.port, () => {
  const on = (v) => (v ? '연결됨' : '키 없음');
  console.log(`고르다 API 서버: http://localhost:${cfg.port}`);
  console.log(`  Claude(조건 분석): ${on(cfg.anthropicApiKey)} · 모델 ${cfg.llmModel}`);
  console.log(`  Exa 웹 검색     : ${on(cfg.exaApiKey)}`);
  console.log(`  구글 쇼핑(SerpApi): ${on(cfg.serpapiKey)}`);
  console.log(`  쿠팡 파트너스   : ${on(cfg.coupangAccessKey && cfg.coupangSecretKey)}`);
  console.log(`  eBay Browse API : ${on(cfg.ebayClientId && cfg.ebayClientSecret)}`);
});
