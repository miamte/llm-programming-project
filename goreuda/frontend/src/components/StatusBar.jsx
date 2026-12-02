export default function StatusBar({ health }) {
  if (!health) return null;
  if (!health.ok) return <p className="statusbar off">서버에 연결되지 않았어요</p>;
  const items = [
    { name: 'AI 조건 분석', on: health.llm.configured, off: '간이 분석 사용 중' },
    ...health.providers.map((p) => ({ name: p.name.replace(' API', ''), on: p.configured, off: '키 미설정' })),
  ];
  const list = (
    <ul className="statusbar" aria-label="연결된 서비스">
      {items.map((i) => (
        <li key={i.name} className={i.on ? 'on' : 'off'} title={i.on ? '연결됨' : i.off}>
          <span className="dot" />{i.name}{!i.on && <small> · {i.off}</small>}
        </li>
      ))}
    </ul>
  );
  if (!health.preview) return list;
  return (
    <>
      <p className="preview-banner"><b>미리보기 모드</b> · 화면 구성과 조건 분석을 체험할 수 있어요. 서버와 검색 API 키를 연결하면 실제 상품 검색 결과가 표시돼요.</p>
      {list}
    </>
  );
}
