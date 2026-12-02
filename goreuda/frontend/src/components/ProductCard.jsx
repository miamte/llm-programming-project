import { useState } from 'react';
import ScoreRing from './ScoreRing.jsx';
import { won, MARKET, BASIS, SOURCE, timeLabel } from '../format.js';

export default function ProductCard({ product: p, rank, compared, saved, onCompare, onSave }) {
  const [open, setOpen] = useState(false);
  const [imgOk, setImgOk] = useState(Boolean(p.image));
  const priceSrc = p.fieldSources?.price;
  const ratingLine = p.rating != null ? `★ ${p.rating.toFixed(1)}${p.reviewCount ? ` (${p.reviewCount.toLocaleString('ko-KR')})` : ''}` : '평점 정보 없음';
  const condition = p.market === 'new' ? '새상품' : p.conditionText || (p.conditionGrade != null ? `상태 점수 ${p.conditionGrade}/100` : '상태 정보 없음');

  return (
    <article className={compared ? 'card compared' : 'card'}>
      <div className="card-media">
        {rank && rank <= 3 && <span className="rank">{rank}위</span>}
        <span className={`market m-${p.market}`}>{MARKET[p.market] || p.market}</span>
        {imgOk ? <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} /> : <div className="noimg">이미지 없음</div>}
      </div>

      <div className="card-body">
        <div className="card-top">
          <div className="seller">{p.siteName}{p.sellerName && p.sellerName !== p.siteName ? ` · ${p.sellerName}` : ''}{p.overseas ? ' · 해외' : ''}</div>
          <ScoreRing score={p.score} />
        </div>
        <h3 className="title" title={p.title}>{p.title}</h3>
        {(p.brand || p.model) && <p className="brandline">{[p.brand, p.model].filter(Boolean).join(' · ')}</p>}

        <div className="pricebox">
          {p.price != null ? (
            <>
              <div className="price">{won(p.price)}{p.originalPrice && <small> ({p.originalPrice.currency} {p.originalPrice.value})</small>}</div>
              <div className="price-sub">
                배송비 {p.shippingFee != null ? (p.shippingFee === 0 ? '무료' : won(p.shippingFee)) : '확인 필요'}
                {p.extraFees ? ` · 수수료 ${won(p.extraFees)}` : ''}
              </div>
              <div className="total">
                예상 총 결제금액 <b>{won(p.totalCost)}</b>{!p.totalCostComplete && <span className="warn-mini" title="배송비·수수료가 확인되지 않아 상품가만 포함했어요">+배송비 별도</span>}
              </div>
            </>
          ) : (
            <div className="price unknown">{p.originalPrice ? `${p.originalPrice.currency} ${p.originalPrice.value} (원화 환산 불가)` : '가격 확인 필요'}</div>
          )}
          {priceSrc && <div className="src">가격 출처: {SOURCE[priceSrc] || priceSrc}{p.fieldSources?.fx ? ` · ${p.fieldSources.fx}` : ''}</div>}
        </div>

        <ul className="facts">
          <li><span>평점</span>{ratingLine}</li>
          <li><span>상태</span>{condition}</li>
          <li><span>적합도</span>{p.score}점 · 정보 충분도 {p.confidence}%</li>
        </ul>

        {p.features?.length > 0 && <div className="features">{p.features.slice(0, 4).map((f) => <span key={f}>{f}</span>)}</div>}

        <p className="reason"><b>추천 이유</b> {p.reason}</p>
        {(p.pros?.length > 0 || p.cons?.length > 0) && (
          <div className="proscons">
            {p.pros?.length > 0 && <ul className="pros">{p.pros.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul>}
            {p.cons?.length > 0 && <ul className="cons">{p.cons.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        )}

        <button className="linkish" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '점수 근거 닫기' : '점수 근거 보기'}</button>
        {open && (
          <table className="breakdown">
            <thead><tr><th>항목</th><th>중요도</th><th>점수</th><th>근거</th></tr></thead>
            <tbody>
              {p.breakdown.map((b) => (
                <tr key={b.key}>
                  <td>{b.label}</td>
                  <td>{b.weight}</td>
                  <td>{b.score ?? '–'}</td>
                  <td><span className={`basis b-${b.basis}`}>{BASIS[b.basis]?.label}</span> <small>{b.note}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p className="checked">정보 확인 {timeLabel(p.fetchedAt)}</p>
        <div className="card-actions">
          <button className={compared ? 'ghost small on' : 'ghost small'} onClick={onCompare} aria-pressed={compared}>{compared ? '비교 중' : '비교 담기'}</button>
          <button className={saved ? 'ghost small on' : 'ghost small'} onClick={onSave} aria-pressed={saved}>{saved ? '찜함' : '찜'}</button>
          <a className="primary small buy" href={p.url} target="_blank" rel="noopener noreferrer">구매하러 가기</a>
        </div>
      </div>
    </article>
  );
}
