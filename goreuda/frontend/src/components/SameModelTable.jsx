import { won } from '../format.js';

export default function SameModelTable({ groups, products }) {
  const byId = new Map(products.map((p) => [p.id, p]));
  return (
    <section className="panel">
      <h3>같은 모델, 판매처별 가격</h3>
      <p className="hint">제목·모델명이 같은 상품을 묶었어요. 최종 구매비용 기준으로 정렬했어요.</p>
      {groups.map((g) => {
        const rows = g.members.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => (a.totalCost ?? Infinity) - (b.totalCost ?? Infinity));
        if (rows.length < 2) return null;
        return (
          <div key={g.id} className="same-model">
            <h4>{g.modelKey || rows[0].title}</h4>
            <div className="table-wrap">
              <table className="compare slim">
                <thead><tr><th>판매처</th><th>유형</th><th>상품가</th><th>배송비</th><th>예상 총액</th><th>점수</th><th /></tr></thead>
                <tbody>
                  {rows.map((p, i) => (
                    <tr key={p.id}>
                      <td>{p.siteName}{p.sellerName && p.sellerName !== p.siteName ? ` · ${p.sellerName}` : ''}</td>
                      <td>{p.market === 'new' ? '새상품' : p.market === 'used' ? '중고' : p.market === 'resale' ? '리셀' : '–'}</td>
                      <td>{won(p.price) ?? '–'}</td>
                      <td>{p.shippingFee == null ? '확인 필요' : p.shippingFee === 0 ? '무료' : won(p.shippingFee)}</td>
                      <td className={i === 0 ? 'best' : ''}>{won(p.totalCost) ?? '–'}</td>
                      <td>{p.score}</td>
                      <td><a href={p.url} target="_blank" rel="noopener noreferrer">보기</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}
