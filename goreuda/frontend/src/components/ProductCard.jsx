import { useState } from 'react';
import { won, MARKET, BASIS, SOURCE, timeLabel } from '../format.js';

const safeHost = (u) => { try { return new URL(u).hostname; } catch { return ''; } };

// 카드에는 고르는 데 꼭 필요한 것만 보여 주고(사진·가격·판매처·추천 이유·구매 버튼), 나머지는 '자세히'에 둡니다.
export default function ProductCard({ product: p, rank, compared, saved, onCompare, onSave }) {
  const [open, setOpen] = useState(false);
  const [imgOk, setImgOk] = useState(Boolean(p.image));
  const priceSrc = p.fieldSources?.price;
  const verified = p.verification?.state === 'ok';
  const shipping = p.shippingFee == null ? '배송비 별도 확인' : p.shippingFee === 0 ? '무료배송' : `배송비 ${won(p.shippingFee)}`;
  const condition = p.market === 'new' ? '새상품' : p.conditionText || (p.conditionGrade != null ? `상태 점수 ${p.conditionGrade}/100` : '상태 정보 없음');

  return (
    <article className={compared ? 'card compared' : 'card'}>
      <a className="card-media" href={p.url} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden>
        {rank && <span className={rank <= 3 ? 'rank top' : 'rank'}>{rank}</span>}
        {p.market !== 'unknown' && <span className={`market m-${p.market}`}>{MARKET[p.market] || p.market}</span>}
        {imgOk ? <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} /> : <div className="noimg">{p.siteName}<small>사진은 판매 페이지에서 확인</small></div>}
      </a>

      <div className="card-body">
        <div className="seller">
          <span>{p.siteName}{p.overseas ? ' · 해외' : ''}</span>
          <span className="score" title={`우선순위 기준 적합도 (정보 충분도 ${p.confidence}%)`}>{p.score}점</span>
        </div>
        <h3 className="title" title={p.title}>{p.title}</h3>

        {p.price != null ? (
          <div className="price-line">
            <span className="price">{won(p.price)}</span>
            <span className="ship">{shipping}</span>
          </div>
        ) : (
          <div className="price-line"><span className="price unknown">{p.originalPrice ? `${p.originalPrice.currency} ${p.originalPrice.value}` : '가격은 판매 페이지에서 확인'}</span></div>
        )}
        {verified && <p className="verified">✓ {timeLabel(p.verification.at)}에 판매 페이지 확인</p>}

        <p className="reason">{p.reason}</p>

        <div className="card-actions">
          <a className="primary small buy" href={p.url} target="_blank" rel="noopener noreferrer">{/(^|\.)google\./.test(safeHost(p.url)) ? '구글에서 판매처 보기' : '구매하러 가기'}</a>
          <button className={saved ? 'icon on' : 'icon'} onClick={onSave} aria-pressed={saved} title={saved ? '찜 해제' : '찜하기'}>{saved ? '♥' : '♡'}</button>
          <button className={compared ? 'icon on' : 'icon'} onClick={onCompare} aria-pressed={compared} title="비교에 담기">{compared ? '✓' : '⇄'}</button>
        </div>
        <button className="linkish more-btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '접기' : '자세히 보기'}</button>

        {open && (
          <div className="details">
            <ul className="facts">
              {(p.brand || p.model) && <li><span>브랜드</span>{[p.brand, p.model].filter(Boolean).join(' · ')}</li>}
              <li><span>상태</span>{condition}</li>
              <li><span>평점</span>{p.rating != null ? `★ ${p.rating.toFixed(1)}${p.reviewCount ? ` (${p.reviewCount.toLocaleString('ko-KR')})` : ''}` : '정보 없음'}</li>
              {p.price != null && <li><span>총액</span>{won(p.totalCost)}{!p.totalCostComplete ? ' + 배송비' : ''}</li>}
              {p.originalPrice && <li><span>원래 가격</span>{p.originalPrice.currency} {p.originalPrice.value}{p.fieldSources?.fx ? ` · ${p.fieldSources.fx}` : ''}</li>}
              {priceSrc && <li><span>가격 출처</span>{SOURCE[priceSrc] || priceSrc}</li>}
              <li><span>확인 시각</span>{timeLabel(p.fetchedAt)}</li>
            </ul>
            {p.features?.length > 0 && <div className="features">{p.features.slice(0, 4).map((f) => <span key={f}>{f}</span>)}</div>}
            {(p.pros?.length > 0 || p.cons?.length > 0) && (
              <div className="proscons">
                {p.pros?.length > 0 && <ul className="pros">{p.pros.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul>}
                {p.cons?.length > 0 && <ul className="cons">{p.cons.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul>}
              </div>
            )}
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
          </div>
        )}
      </div>
    </article>
  );
}
