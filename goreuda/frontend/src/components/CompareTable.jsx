import { useEffect } from 'react';
import { won, MARKET } from '../format.js';

export default function CompareTable({ items, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const minTotal = Math.min(...items.map((p) => p.totalCost ?? Infinity));
  const maxScore = Math.max(...items.map((p) => p.score));
  const crit = items[0]?.breakdown.map((b) => ({ key: b.key, label: b.label })) || [];
  const cell = (p, key) => p.breakdown.find((b) => b.key === key);

  const rows = [
    ['판매처', (p) => p.siteName],
    ['유형', (p) => MARKET[p.market] || p.market],
    ['상품 가격', (p) => won(p.price) ?? '확인 필요'],
    ['배송비', (p) => (p.shippingFee == null ? '확인 필요' : p.shippingFee === 0 ? '무료' : won(p.shippingFee))],
    ['예상 총액', (p) => (p.totalCost == null ? '–' : <span className={p.totalCost === minTotal ? 'best' : ''}>{won(p.totalCost)}{!p.totalCostComplete && <small> (+배송비)</small>}</span>)],
    ['상태', (p) => (p.market === 'new' ? '새상품' : p.conditionText || (p.conditionGrade != null ? `${p.conditionGrade}/100` : '확인 불가'))],
    ['평점', (p) => (p.rating != null ? `★ ${p.rating.toFixed(1)}` : '정보 없음')],
    ['보증', (p) => cell(p, 'warranty')?.note ?? '–'],
    ['추천 점수', (p) => <b className={p.score === maxScore ? 'best' : ''}>{p.score}점</b>],
    ['정보 충분도', (p) => `${p.confidence}%`],
  ];

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="상품 비교" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>상품 비교</h2>
          <button className="ghost small" onClick={onClose} aria-label="닫기">닫기</button>
        </div>
        <div className="table-wrap">
          <table className="compare">
            <thead>
              <tr>
                <th />
                {items.map((p) => (
                  <th key={p.id}>
                    {p.image ? <img src={p.image} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                    <div className="ct">{p.title}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, fn]) => (
                <tr key={label}><th>{label}</th>{items.map((p) => <td key={p.id}>{fn(p)}</td>)}</tr>
              ))}
              <tr className="section"><th colSpan={items.length + 1}>항목별 점수 (– 는 확인 불가)</th></tr>
              {crit.map((c) => (
                <tr key={c.key}><th>{c.label}</th>{items.map((p) => <td key={p.id}>{cell(p, c.key)?.score ?? '–'}</td>)}</tr>
              ))}
              <tr>
                <th />
                {items.map((p) => <td key={p.id}><a className="primary small buy" href={p.url} target="_blank" rel="noopener noreferrer">구매하러 가기</a></td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
