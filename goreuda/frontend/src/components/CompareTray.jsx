export default function CompareTray({ items, onOpen, onRemove, onClear }) {
  if (!items.length) return null;
  return (
    <div className="tray" role="region" aria-label="비교함">
      <div className="tray-items">
        {items.map((p) => (
          <span key={p.id} className="tray-item">
            {p.title.slice(0, 18)}{p.title.length > 18 ? '…' : ''}
            <button onClick={() => onRemove(p.id)} aria-label="비교에서 빼기">×</button>
          </span>
        ))}
      </div>
      <div className="tray-actions">
        <button className="ghost small" onClick={onClear}>비우기</button>
        <button className="primary small" onClick={onOpen} disabled={items.length < 2}>{items.length < 2 ? '2개 이상 담아 주세요' : `${items.length}개 비교하기`}</button>
      </div>
    </div>
  );
}
