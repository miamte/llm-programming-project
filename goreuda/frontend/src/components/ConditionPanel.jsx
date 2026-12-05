import { useEffect, useState } from 'react';
import { budgetLabel } from '../format.js';

const COND = { any: '상관없음', new: '새상품', used: '중고', resale: '리셀' };
const CAT = { electronics: '전자제품', instrument: '악기', fashion: '패션·신발', beauty: '뷰티', living: '가구·생활', food: '식품', general: '일반' };

export default function ConditionPanel({ parsed, onChange, disabled }) {
  const [min, setMin] = useState(parsed.budgetMin ?? '');
  const [max, setMax] = useState(parsed.budgetMax ?? '');
  const [cond, setCond] = useState(parsed.condition);
  const [overseas, setOverseas] = useState(parsed.includeOverseas !== false);
  useEffect(() => { setMin(parsed.budgetMin ?? ''); setMax(parsed.budgetMax ?? ''); setCond(parsed.condition); setOverseas(parsed.includeOverseas !== false); }, [parsed]);

  const apply = () => onChange({ budgetMin: min === '' ? null : Number(min), budgetMax: max === '' ? null : Number(max), condition: cond, includeOverseas: overseas });

  return (
    <section className="panel">
      <div className="panel-head">
        <h3>분석한 구매 조건</h3>
        <span className={parsed.parsedBy === 'llm' ? 'badge llm' : 'badge'} title={parsed.parsedBy === 'llm' ? 'Claude가 문장을 분석했어요' : 'AI 키가 없어 규칙 기반으로 분석했어요'}>
          {parsed.parsedBy === 'llm' ? 'AI 분석' : '간이 분석'}
        </span>
      </div>
      {parsed.summary && <p className="summary">{parsed.summary}</p>}
      <dl className="conds">
        <dt>상품</dt><dd>{parsed.productType}</dd>
        <dt>분야</dt><dd>{CAT[parsed.category] || parsed.category}</dd>
        <dt>예산</dt><dd>{budgetLabel(parsed)}</dd>
        <dt>상태</dt><dd>{COND[parsed.condition]}</dd>
        {parsed.purpose && (<><dt>용도</dt><dd>{parsed.purpose}</dd></>)}
        {parsed.brands?.length > 0 && (<><dt>브랜드</dt><dd>{parsed.brands.join(', ')}</dd></>)}
        {parsed.excludeBrands?.length > 0 && (<><dt>제외</dt><dd>{parsed.excludeBrands.join(', ')}</dd></>)}
      </dl>
      {parsed.mustHave?.length > 0 && <div className="tags"><span className="tag-title">필수</span>{parsed.mustHave.map((m) => <span key={m} className="tag must">{m}</span>)}</div>}
      {parsed.niceToHave?.length > 0 && <div className="tags"><span className="tag-title">선호</span>{parsed.niceToHave.map((m) => <span key={m} className="tag">{m}</span>)}</div>}

      <details className="edit" open>
        <summary>조건 직접 수정</summary>
        <div className="row">
          <label>최소 예산<input type="number" min="0" step="10000" value={min} onChange={(e) => setMin(e.target.value)} placeholder="없음" /></label>
          <label>최대 예산<input type="number" min="0" step="10000" value={max} onChange={(e) => setMax(e.target.value)} placeholder="없음" /></label>
        </div>
        <div className="seg" role="radiogroup" aria-label="상품 상태">
          {Object.entries(COND).map(([k, v]) => <button key={k} type="button" className={cond === k ? 'on' : ''} onClick={() => setCond(k)} aria-pressed={cond === k}>{v}</button>)}
        </div>
        <label className="check"><input type="checkbox" checked={overseas} onChange={(e) => setOverseas(e.target.checked)} /> 해외 직구 사이트 포함</label>
        <button className="primary small block" onClick={apply} disabled={disabled}>이 조건으로 다시 검색</button>
      </details>
    </section>
  );
}
