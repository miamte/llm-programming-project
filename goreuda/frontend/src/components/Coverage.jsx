const STATE = {
  searched: { label: '검색함', tone: 'ok' },
  limited: { label: '검색 제한', tone: 'limited' },
  not_configured: { label: 'API 미연결', tone: 'off' },
  error: { label: '검색 실패', tone: 'err' },
  skipped: { label: '이번엔 제외', tone: 'skip' },
};

export default function Coverage({ coverage }) {
  const groups = [];
  for (const c of coverage) {
    let g = groups.find((x) => x.key === c.group);
    if (!g) groups.push((g = { key: c.group, label: c.groupLabel, items: [] }));
    g.items.push(c);
  }
  const searched = coverage.filter((c) => c.state === 'searched').length;
  const limited = coverage.filter((c) => c.state === 'limited').length;
  return (
    <section className="panel coverage">
      <h3>판매처별 검색 현황</h3>
      <p className="hint">
        {searched}곳을 고르다 안에서 검색했고, {limited}곳은 접근 제한으로 바로가기만 제공해요.
        ‘웹 검색’ 판매처는 검색 엔진에 노출된 페이지만 찾을 수 있어 실제 판매 목록보다 적을 수 있어요.
      </p>
      {groups.map((g) => (
        <div key={g.key} className="cov-group">
          <h4>{g.label}</h4>
          <ul>
            {g.items.map((c) => {
              const s = STATE[c.state] || STATE.skipped;
              return (
                <li key={c.id} className={`cov ${s.tone}`} title={c.message || c.limitation || ''}>
                  <div className="cov-top">
                    <b>{c.name}</b>
                    <span className="cov-state">{s.label}{c.state === 'searched' ? ` ${c.count}건` : ''}</span>
                  </div>
                  <small className="cov-kind">{c.access === 'api' ? '공식 API' : c.access === 'web' ? '웹 검색' : '제한'}</small>
                  {(c.state === 'limited' || c.state === 'error' || c.state === 'not_configured') && <p className="cov-msg">{c.message}</p>}
                  <a href={c.link} target="_blank" rel="noopener noreferrer">{c.name}에서 직접 검색 ↗</a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
