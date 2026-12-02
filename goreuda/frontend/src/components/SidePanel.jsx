import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { won, timeLabel } from '../format.js';

export default function SidePanel({ kind, onClose, onSearch, onUnsave }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    (kind === 'history' ? api.history() : api.saved()).then((r) => setItems(r.items)).catch((e) => setErr(e.message));
  }, [kind]);

  return (
    <div className="modal-bg" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label={kind === 'history' ? '검색 기록' : '찜한 상품'}>
        <div className="modal-head">
          <h2>{kind === 'history' ? '최근 검색 기록' : '찜한 상품'}</h2>
          <button className="ghost small" onClick={onClose}>닫기</button>
        </div>
        {err && <p className="alert error">{err}</p>}
        {!items && !err && <p className="muted">불러오는 중…</p>}
        {items?.length === 0 && <p className="muted">{kind === 'history' ? '아직 검색 기록이 없어요.' : '찜한 상품이 없어요.'}</p>}
        {kind === 'history' && items?.length > 0 && (
          <>
            <ul className="hist">
              {items.map((h) => (
                <li key={h.id}>
                  <button className="linkish" onClick={() => onSearch(h.query)}>{h.query}</button>
                  <small className="muted">{timeLabel(h.createdAt)} · 결과 {h.resultCount}개{h.top?.[0] ? ` · 1위 ${h.top[0].title.slice(0, 20)}` : ''}</small>
                </li>
              ))}
            </ul>
            <button className="ghost small" onClick={async () => { await api.clearHistory(); setItems([]); }}>기록 모두 지우기</button>
          </>
        )}
        {kind === 'saved' && items?.length > 0 && (
          <ul className="hist">
            {items.map((p) => (
              <li key={p.id} className="saved-item">
                {p.image && <img src={p.image} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />}
                <div>
                  <a href={p.url} target="_blank" rel="noopener noreferrer">{p.title}</a>
                  <small className="muted">{p.siteName} · {won(p.totalCost ?? p.price) ?? '가격 확인 필요'} · {timeLabel(p.fetchedAt)} 기준</small>
                </div>
                <button className="ghost small" onClick={() => { onUnsave(p.id); setItems(items.filter((x) => x.id !== p.id)); }}>삭제</button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
