const LEVEL = ['안 봄', '조금', '보통', '중요', '매우 중요', '최우선'];

export default function PriorityPanel({ criteria, weights, suggested, onChange, onSave, busy, fromSaved }) {
  const set = (k, v) => onChange({ ...weights, [k]: v });
  return (
    <details className="panel priority" open={typeof window === 'undefined' || window.innerWidth > 960}>
      <summary className="panel-head">
        <h3>내 우선순위</h3>
        {busy ? <span className="badge">계산 중…</span> : fromSaved ? <span className="badge llm">저장한 취향</span> : <span className="badge">{criteria.filter((c) => (weights[c.key] ?? 0) >= 4).map((c) => c.label).slice(0, 2).join('·') || '조절하기'}</span>}
      </summary>
      <p className="hint">상품 분야에 맞는 항목만 보여요. 조절하면 바로 다시 점수를 매겨요.</p>
      <ul className="sliders">
        {criteria.map((c) => {
          const v = weights[c.key] ?? 0;
          return (
            <li key={c.key}>
              <div className="slider-top">
                <label htmlFor={`w-${c.key}`} title={c.hint}>{c.label}</label>
                <span className={v >= 4 ? 'lvl hi' : v === 0 ? 'lvl off' : 'lvl'}>{LEVEL[v]}</span>
              </div>
              <input id={`w-${c.key}`} type="range" min="0" max="5" step="1" value={v} onChange={(e) => set(c.key, Number(e.target.value))} />
            </li>
          );
        })}
      </ul>
      <div className="row gap">
        <button className="ghost small" onClick={() => onChange({ ...suggested })}>추천값으로</button>
        <button className="ghost small" onClick={onSave}>내 취향으로 저장</button>
      </div>
    </details>
  );
}
