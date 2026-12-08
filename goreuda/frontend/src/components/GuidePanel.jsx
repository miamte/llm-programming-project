import { useState } from 'react';

// 후기·커뮤니티 글을 요약한 "구매 전에 알아 두면 좋은 점"
export default function GuidePanel({ guide, productType }) {
  const [open, setOpen] = useState(false);
  if (!guide) return null;
  if (guide === 'loading') {
    return (
      <section className="guide loading" aria-live="polite">
        <h3>구매 전에 알아 두면 좋은 점</h3>
        <p className="hint">{productType} 후기와 커뮤니티 글을 읽고 있어요…</p>
      </section>
    );
  }
  if (guide.unavailable) return null;
  const hasPoints = guide.criteria?.length || guide.cautions?.length || guide.tips?.length;
  if (!hasPoints) return null;
  const Ref = ({ ns }) => (
    <span className="refs">
      {ns.map((n) => {
        const s = guide.sources[n - 1];
        return s ? <a key={n} href={s.url} target="_blank" rel="noopener noreferrer" title={`${s.title} (${s.site})`}>{n}</a> : null;
      })}
    </span>
  );
  return (
    <section className="guide">
      <div className="guide-head">
        <h3>{productType} 살 때 고려할 점</h3>
        <span className="badge" title={guide.by === 'rules' ? '각 글의 요약 문장을 모았어요' : 'AI가 여러 글을 읽고 정리했어요'}>
          후기·글 {guide.sources.length}개 {guide.by === 'rules' ? '요약 모음' : 'AI 정리'}
        </span>
      </div>
      {guide.summary && <p className="guide-summary">{guide.summary}</p>}
      {guide.criteria?.length > 0 && (
        <div className="guide-criteria">
          <h4 className="g-criteria">이렇게 판단하세요</h4>
          <ol>{guide.criteria.map((c) => <li key={c.factor}><b>{c.factor}</b> — {c.how} {c.sources?.length ? <Ref ns={c.sources} /> : null}</li>)}</ol>
        </div>
      )}
      <div className="guide-cols">
        {guide.cautions?.length > 0 && (
          <div>
            <h4 className="g-caution">주의할 점</h4>
            <ul>{guide.cautions.slice(0, open ? 5 : 3).map((p) => <li key={p.text}>{p.text} <Ref ns={p.sources} /></li>)}</ul>
          </div>
        )}
        {guide.tips?.length > 0 && (
          <div>
            <h4 className="g-tip">도움이 되는 정보</h4>
            <ul>{guide.tips.slice(0, open ? 4 : 2).map((p) => <li key={p.text}>{p.text} <Ref ns={p.sources} /></li>)}</ul>
          </div>
        )}
      </div>
      {open && guide.checklist?.length > 0 && (
        <div className="guide-check"><h4>사기 전에 판매 페이지에서 확인하세요</h4><ul>{guide.checklist.map((c) => <li key={c}>{c}</li>)}</ul></div>
      )}
      {open && guide.sources.length > 0 && (
        <ol className="guide-sources">
          {guide.sources.map((s, i) => <li key={s.url} value={i + 1}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> <span className="muted">· {s.site}{s.publishedDate ? ` · ${s.publishedDate.slice(0, 10)}` : ''}</span></li>)}
        </ol>
      )}
      <button className="linkish" onClick={() => setOpen(!open)}>{open ? '접기' : '더 보기 · 출처 글'}</button>
      <p className="guide-note">다른 사람의 후기를 요약한 내용이라 상품마다 다를 수 있어요. '더 보기'에서 원문 글을 볼 수 있어요.</p>
    </section>
  );
}
