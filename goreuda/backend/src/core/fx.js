// 해외 가격 원화 환산용 USD→KRW 환율
// USD_KRW_RATE 를 설정하면 그 값을, 아니면 공개 환율 API(ExchangeRate-API, 키 불필요)에서 받아 12시간 캐시합니다.
// 둘 다 안 되면 원화 환산을 하지 않고 원래 통화로만 표시합니다.
const URL_FX = 'https://open.er-api.com/v6/latest/USD';
let cache = null;

export async function getUsdKrw(cfg, fetchImpl = globalThis.fetch) {
  if (cfg.usdKrw) return { rate: cfg.usdKrw, label: `환율 ${cfg.usdKrw}원/USD (설정값) 기준 환산` };
  if (cache && Date.now() - cache.at < 12 * 3600 * 1000) return cache.value;
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4000);
    const res = await fetchImpl(URL_FX, { signal: controller.signal });
    clearTimeout(t);
    const d = await res.json();
    const rate = Number(d?.rates?.KRW);
    if (!res.ok || !Number.isFinite(rate) || rate <= 0) return null;
    const day = d.time_last_update_utc ? new Date(d.time_last_update_utc).toISOString().slice(0, 10) : '';
    const jpy = Number(d?.rates?.JPY);
    const value = { rate: Math.round(rate * 100) / 100, jpy: Number.isFinite(jpy) && jpy > 0 ? Math.round((rate / jpy) * 1000) / 1000 : null, label: `환율 ${Math.round(rate).toLocaleString('ko-KR')}원/USD (ExchangeRate-API ${day}) 기준 환산` };
    cache = { at: Date.now(), value };
    return value;
  } catch {
    return null;
  }
}
