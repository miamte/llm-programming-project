import { won } from '../format.js';

// 상황 설명 검색 결과: 상황에 맞는 물건과 물건별 대표 상품
export default function SituationView({ data, onPick, loading }) {
  return (
    <section className="situation">
      <div className="situation-head">
        <h2>이런 물건이 필요해요</h2>
        <span className="badge" title={data.by === 'llm' ? 'Claude가 상황을 분석했어요' : '웹의 추천 글과 후기를 바탕으로 골랐어요'}>{data.by === 'llm' ? 'AI 분석' : '추천 글 기반'}</span>
      </div>
      {data.summary && <p className="hint">{data.summary} 물건을 누르면 그 물건만 자세히 비교하고, 살 때 따져 볼 기준도 알려 드려요.</p>}
      <div className="sit-list">
        {data.items.map((it, i) => (
          <article key={it.name} className="sit-item">
            <div className="sit-top">
              <div>
                <h3><span className="sit-num">{i + 1}</span>{it.name}</h3>
                <p className="sit-reason">{it.reason}</p>
              </div>
              <button className="primary small" disabled={loading} onClick={() => onPick(it.searchQuery || it.name)}>이 물건 자세히 고르기</button>
            </div>
            {it.products.length > 0 ? (
              <ul className="sit-products">
                {it.products.map((p) => (
                  <li key={p.id}>
                    <a href={p.url} target="_blank" rel="noopener noreferrer">
                      {p.image ? <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span className="sit-noimg" aria-hidden>📦</span>}
                      <span className="sit-title">{p.title}</span>
                      <span className="sit-meta"><b>{won(p.totalCost ?? p.price) ?? '가격 확인 필요'}</b> · {p.siteName}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">{it.error || '바로 보여 드릴 상품을 찾지 못했어요. 자세히 고르기를 눌러 보세요.'}</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
