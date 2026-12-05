export const won = (n) => (n == null ? null : `${Math.round(n).toLocaleString('ko-KR')}원`);
export const MARKET = { new: '새상품', used: '중고', resale: '리셀', unknown: '유형 미확인', mixed: '혼합' };
export const BASIS = {
  data: { label: '확인된 데이터', tone: 'data' },
  text: { label: '원문 추출', tone: 'text' },
  llm: { label: 'AI 근거 분석', tone: 'llm' },
  estimate: { label: '판매처 유형 추정', tone: 'estimate' },
  unknown: { label: '확인 불가', tone: 'unknown' },
};
export const SOURCE = { api: '공식 API', text: '판매 페이지 본문', llm: 'AI가 원문에서 정리', catalog: '판매처 정보', page: '판매 페이지에서 직접 확인' };
export function timeLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function budgetLabel(p) {
  if (!p) return '';
  if (p.budgetMin != null && p.budgetMax != null) return `${won(p.budgetMin)} ~ ${won(p.budgetMax)}`;
  if (p.budgetMax != null) return `${won(p.budgetMax)} 이하`;
  if (p.budgetMin != null) return `${won(p.budgetMin)} 이상`;
  return '제한 없음';
}
