export default function StatusBar({ health }) {
  if (!health) return null;
  if (!health.ok) return <p className="statusbar off">서버에 연결되지 않았어요</p>;
  const items = [
    { name: 'AI 조건 분석', on: health.llm.configured, off: '간이 분석 사용 중' },
    ...health.providers.map((p) => ({ name: p.name.replace(' API', ''), on: p.configured, off: '키 미설정' })),
  ];
  return (
    <ul className="statusbar" aria-label="연결된 서비스">
      {items.map((i) => (
        <li key={i.name} className={i.on ? 'on' : 'off'} title={i.on ? '연결됨' : i.off}>
          <span className="dot" />{i.name}{!i.on && <small> · {i.off}</small>}
        </li>
      ))}
    </ul>
  );
}
