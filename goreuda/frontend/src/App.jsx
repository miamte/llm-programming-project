import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import SearchBar from './components/SearchBar.jsx';
import ConditionPanel from './components/ConditionPanel.jsx';
import PriorityPanel from './components/PriorityPanel.jsx';
import ProductCard from './components/ProductCard.jsx';
import CompareTray from './components/CompareTray.jsx';
import CompareTable from './components/CompareTable.jsx';
import SameModelTable from './components/SameModelTable.jsx';
import Coverage from './components/Coverage.jsx';
import SidePanel from './components/SidePanel.jsx';
import StatusBar from './components/StatusBar.jsx';
import GuidePanel from './components/GuidePanel.jsx';
import SituationView from './components/SituationView.jsx';
import { budgetLabel } from './format.js';

const EXAMPLES = [
  '책상정리가 필요해',
  '100만 원 이하의 일렉기타를 추천해 줘',
  '음질이 좋고 착용감이 편한 무선 헤드폰을 찾아줘',
  '상태 좋은 중고 아이폰 16을 찾아줘',
  '30만원대 사무용 의자, 허리 지지 잘 되는 걸로',
];

export default function App() {
  const [health, setHealth] = useState(null);
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [weights, setWeights] = useState(null);
  const [loading, setLoading] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const [error, setError] = useState('');
  const [compareIds, setCompareIds] = useState([]);
  const [showCompare, setShowCompare] = useState(false);
  const [sort, setSort] = useState('score');
  const [panel, setPanel] = useState(null); // 'history' | 'saved'
  const [savedIds, setSavedIds] = useState(new Set());
  const [toast, setToast] = useState('');
  const [tuneOpen, setTuneOpen] = useState(false);
  const [guide, setGuide] = useState(null); // null | 'loading' | 결과
  const rescoreTimer = useRef(null);
  const reqSeq = useRef(0);
  const inFlight = useRef(null); // 진행 중인 같은 검색은 다시 보내지 않음
  const recent = useRef([]); // 최근 검색 시각 (무한 재요청 방지)

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth({ ok: false }));
    api.saved().then((r) => setSavedIds(new Set(r.items.map((x) => x.id)))).catch(() => {});
  }, []);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); } }, [toast]);

  async function search(text, opts = {}) {
    const q = (text ?? query).trim();
    if (!q) return;
    // 같은 요청이 이미 진행 중이거나 10초에 6번 넘게 검색하면 막습니다 (외부 API 비용 보호).
    const reqKey = JSON.stringify([q, opts]);
    if (inFlight.current === reqKey) return;
    const now = Date.now();
    recent.current = recent.current.filter((t) => now - t < 10_000);
    if (recent.current.length >= 6) { setError('검색 요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.'); return; }
    recent.current.push(now);
    inFlight.current = reqKey;
    setQuery(q);
    setLoading(true);
    setError('');
    setCompareIds([]);
    const seq = ++reqSeq.current;
    try {
      const d = await api.search(q, opts);
      if (seq !== reqSeq.current) return;
      setData(d);
      if (d.mode === 'situation') { setWeights(null); setGuide(null); setTuneOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      setWeights(d.weights);
      // 후기 요약은 따로 불러와 결과 화면을 늦추지 않습니다. 조건만 바꾼 재검색이면 다시 부르지 않습니다.
      if (!opts.overrides) {
        setGuide('loading');
        api.guide(q, d.parsed).then((g) => { if (seq === reqSeq.current) setGuide(g); }).catch(() => { if (seq === reqSeq.current) setGuide({ unavailable: true, message: '후기를 불러오지 못했어요.' }); });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      if (seq === reqSeq.current) setError(e.message);
    } finally {
      if (inFlight.current === reqKey) inFlight.current = null;
      if (seq === reqSeq.current) setLoading(false);
    }
  }

  function changeWeights(next) {
    setWeights(next);
    clearTimeout(rescoreTimer.current);
    rescoreTimer.current = setTimeout(async () => {
      if (!data?.searchId) return;
      setRescoring(true);
      try {
        const r = await api.rescore(data.searchId, next);
        setData((d) => ({ ...d, results: r.results, weights: r.weights }));
      } catch (e) {
        setError(e.message);
      } finally {
        setRescoring(false);
      }
    }, 250);
  }

  function changeConditions(overrides) {
    search(query, { overrides, weights });
  }

  async function savePreference() {
    if (!data) return;
    await api.savePreference(data.parsed.category, weights);
    setToast('이 분야의 우선순위를 내 취향으로 저장했어요');
  }

  async function toggleSave(p) {
    const next = new Set(savedIds);
    if (next.has(p.id)) { next.delete(p.id); await api.unsave(p.id); setToast('찜 목록에서 뺐어요'); }
    else { next.add(p.id); await api.save(p); setToast('찜 목록에 담았어요'); }
    setSavedIds(next);
  }

  function toggleCompare(id) {
    setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 4 ? (setToast('비교는 최대 4개까지 할 수 있어요'), ids) : [...ids, id]));
  }

  const results = useMemo(() => {
    if (!data?.results) return [];
    const list = [...data.results];
    if (sort === 'price') list.sort((a, b) => (a.totalCost ?? Infinity) - (b.totalCost ?? Infinity));
    if (sort === 'confidence') list.sort((a, b) => b.confidence - a.confidence || b.score - a.score);
    return list;
  }, [data, sort]);

  const compareItems = (data?.results || []).filter((p) => compareIds.includes(p.id));
  const hasResults = data?.results?.length > 0;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => { setData(null); setQuery(''); setError(''); }} aria-label="고르다 처음으로">
          <span className="brand-mark" aria-hidden>✓</span>고르다
        </button>
        <nav className="top-actions">
          <button className="ghost" onClick={() => setPanel('history')}>검색 기록</button>
          <button className="ghost" onClick={() => setPanel('saved')}>찜 {savedIds.size ? <b>{savedIds.size}</b> : null}</button>
        </nav>
      </header>

      <section className={data ? 'hero compact' : 'hero'}>
        {!data && (
          <>
            <p className="eyebrow">AI 쇼핑 에이전트</p>
            <h1>사고 싶은 걸 말하면,<br />나에게 맞는 상품을 <em>골라</em>드려요</h1>
            <p className="sub">조건과 우선순위를 분석해 여러 쇼핑몰·중고·리셀·해외 직구의 실제 상품을 비교합니다.</p>
          </>
        )}
        <SearchBar value={query} onChange={setQuery} onSubmit={() => search()} loading={loading} />
        {!data && (
          <div className="examples">
            {EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => search(e)}>{e}</button>)}
          </div>
        )}
        <StatusBar health={health} />
      </section>

      {error && <div className="alert error" role="alert">{error}</div>}

      {loading && !data && <LoadingState />}

      {data?.mode === 'situation' && (
        <main className={loading ? 'results-page is-loading' : 'results-page'}>
          <SituationView data={data} loading={loading} onPick={(name) => search(name, { mode: 'product' })} />
        </main>
      )}

      {data && data.mode !== 'situation' && (
        <main className={loading ? 'results-page is-loading' : 'results-page'}>
          <ConditionBar parsed={data.parsed} criteria={data.criteria} weights={weights} open={tuneOpen} onToggle={() => setTuneOpen(!tuneOpen)} />

          {tuneOpen && (
            <div className="tune">
              <ConditionPanel parsed={data.parsed} onChange={(o) => { setTuneOpen(false); changeConditions(o); }} disabled={loading} />
              {weights && (
                <PriorityPanel
                  criteria={data.criteria}
                  weights={weights}
                  suggested={data.suggestedWeights}
                  onChange={changeWeights}
                  onSave={savePreference}
                  busy={rescoring}
                  fromSaved={data.weightsFrom === 'saved'}
                />
              )}
            </div>
          )}

          {data.warnings.map((w) => <div key={w} className="alert warn">{w}</div>)}

          <GuidePanel guide={guide} productType={data.parsed.productType} />

          <div className="results-head">
            <h2>추천 상품 <span className="count">{data.results.length}개</span></h2>
            <label className="sort">
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="정렬">
                <option value="score">추천순</option>
                <option value="price">낮은 가격순</option>
              </select>
            </label>
          </div>

          <QuickLinks coverage={data.coverage} />

          {!hasResults && <EmptyState data={data} />}

          <div className="grid">
            {results.map((p, i) => (
              <ProductCard
                key={p.id}
                product={p}
                rank={sort === 'score' ? i + 1 : null}
                compared={compareIds.includes(p.id)}
                saved={savedIds.has(p.id)}
                onCompare={() => toggleCompare(p.id)}
                onSave={() => toggleSave(p)}
              />
            ))}
          </div>

          {data.results.some((p) => p.affiliate === 'coupang') && (
            <p className="disclosure">쿠팡 상품 링크는 쿠팡 파트너스 활동의 일환으로, 이를 통해 구매하면 운영자가 일정액의 수수료를 받을 수 있어요. 구매 가격에는 영향이 없어요.</p>
          )}

          {data.groups?.length > 0 && <SameModelTable groups={data.groups} products={data.results} />}

          <details className="panel subtle more">
            <summary>검색 과정 자세히 보기</summary>
            <p className="meta">
              검색어 “{data.searchQuery}” · 수집 {data.stats.raw}건 · 중복 {data.stats.duplicatesRemoved}건 제거 · 조건 불충족 {data.stats.excluded}건 제외
              {data.stats.verified ? ` · 판매 페이지 ${data.stats.verified.checked}곳 확인 (판매 종료·삭제 ${data.stats.verified.removed}건 제외)` : ''}
              {data.stats.cached ? ' · 10분 내 같은 검색 결과 재사용' : ''}
            </p>
            {data.needsCheck?.length > 0 && (
              <>
                <h4>가격이나 상세 정보를 확인하지 못한 결과 {data.needsCheck.length}건</h4>
                <ul className="plain-list">
                  {data.needsCheck.map((p) => (
                    <li key={p.id}><a href={p.url} target="_blank" rel="noopener noreferrer">{p.title}</a> <span className="muted">· {p.siteName} · {p.checkReason}</span></li>
                  ))}
                </ul>
              </>
            )}
            {data.excluded?.length > 0 && (
              <>
                <h4>조건에 맞지 않거나 판매가 끝나 뺀 상품 {data.stats.excluded}건</h4>
                <ul className="plain-list">
                  {data.excluded.map((p) => (
                    <li key={p.id}><a href={p.url} target="_blank" rel="noopener noreferrer">{p.title}</a> <span className="muted">· {p.siteName} · {p.excludedReason}</span></li>
                  ))}
                </ul>
              </>
            )}
            <Coverage coverage={data.coverage} />
          </details>
        </main>
      )}

      {!data && !loading && <Intro />}

      <CompareTray items={compareItems} onOpen={() => setShowCompare(true)} onRemove={toggleCompare} onClear={() => setCompareIds([])} />
      {showCompare && <CompareTable items={compareItems} criteria={data?.criteria || []} onClose={() => setShowCompare(false)} />}
      {panel && <SidePanel kind={panel} onClose={() => setPanel(null)} onSearch={(q) => { setPanel(null); search(q); }} onUnsave={(id) => { api.unsave(id); const n = new Set(savedIds); n.delete(id); setSavedIds(n); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}

      <footer className="footer">
        고르다는 판매처의 공개 정보와 공식 API를 기반으로 추천하며, 가격·재고·배송 조건은 수시로 바뀔 수 있어요. 구매 전 판매 페이지에서 최종 정보를 꼭 확인해 주세요.
      </footer>
    </div>
  );
}

const COND = { any: '새상품·중고 모두', new: '새상품만', used: '중고만', resale: '리셀' };

function ConditionBar({ parsed, criteria, weights, open, onToggle }) {
  const top = (criteria || []).filter((c) => (weights?.[c.key] ?? 0) >= 4).map((c) => c.label).slice(0, 3);
  return (
    <div className="condbar">
      <div className="condchips">
        <span className="cchip strong">{parsed.productType}</span>
        <span className="cchip">예산 {budgetLabel(parsed)}</span>
        <span className="cchip">{COND[parsed.condition] || parsed.condition}</span>
        {parsed.includeOverseas === false && <span className="cchip">국내만</span>}
        {parsed.brands?.length > 0 && <span className="cchip">{parsed.brands.join(', ')}</span>}
        {parsed.mustHave?.map((m) => <span key={m} className="cchip must">필수: {m}</span>)}
        {top.length > 0 && <span className="cchip soft">중요: {top.join('·')}</span>}
      </div>
      <button className={open ? 'ghost small on' : 'ghost small'} onClick={onToggle} aria-expanded={open}>{open ? '닫기' : '조건·우선순위 바꾸기'}</button>
    </div>
  );
}

const MAJOR = ['coupang', 'naver', 'smartstore', '11st', 'gmarket'];
function QuickLinks({ coverage }) {
  const items = (coverage || []).filter((c) => MAJOR.includes(c.id) && (c.state === 'limited' || c.state === 'not_configured' || c.state === 'error' || (c.state === 'searched' && !c.count)));
  if (!items.length) return null;
  return (
    <p className="quicklinks">
      <span>여기서 결과를 가져오지 못한 곳도 바로 볼 수 있어요</span>
      {items.map((c) => <a key={c.id} href={c.link} target="_blank" rel="noopener noreferrer" title={c.message || ''}>{c.name}에서 보기 ↗</a>)}
    </p>
  );
}

function LoadingState() {
  return (
    <div className="loading-state" aria-live="polite">
      <div className="spinner" />
      <ol>
        <li>구매 조건을 분석하고 있어요</li>
        <li>여러 판매처에서 실제 상품을 찾고 있어요</li>
        <li>판매 페이지를 열어 사진·가격·판매 여부를 확인해요</li>
        <li>우선순위에 맞춰 순위를 매겨요</li>
      </ol>
    </div>
  );
}

function EmptyState({ data }) {
  const noKeys = Object.entries(data.providers).filter(([k]) => k !== 'llm').every(([, v]) => v.state !== 'ok');
  return (
    <div className="empty">
      <h3>{data.preview ? '미리보기에서는 실제 상품을 보여주지 않아요' : noKeys ? '아직 실제 상품 검색이 연결되지 않았어요' : '조건에 맞는 상품을 찾지 못했어요'}</h3>
      <p>
        {data.preview
          ? '가상의 상품을 실제 결과처럼 보여주지 않도록, 검색 API가 연결되기 전에는 결과를 비워 둬요. 분석된 조건과 우선순위를 확인하고, 아래 판매처 바로가기로 직접 검색해 보세요.'
          : noKeys
          ? '관리자가 서버에 검색 API 키를 설정하면 고르다 안에서 바로 결과를 볼 수 있어요. 지금은 아래 판매처 바로가기로 직접 확인해 주세요.'
          : '예산이나 상태 조건을 조금 넓히거나 검색어를 바꿔 보세요. 제외된 상품과 판매처별 검색 상태도 아래에서 확인할 수 있어요.'}
      </p>
    </div>
  );
}

function Intro() {
  return (
    <section className="intro">
      <div className="intro-item"><b>1</b><h3>말하듯 입력</h3><p>예산·용도·브랜드·필수 조건을 AI가 정리해요.</p></div>
      <div className="intro-item"><b>2</b><h3>실제 상품 검색</h3><p>종합몰·중고·리셀·전문몰·해외 직구를 한 번에 찾아요.</p></div>
      <div className="intro-item"><b>3</b><h3>내 우선순위로 점수</h3><p>가격·성능·상태·배송 등 중요도를 직접 조절해요.</p></div>
      <div className="intro-item"><b>4</b><h3>근거와 함께 비교</h3><p>확인된 정보와 확인 불가 정보를 구분해 보여줘요.</p></div>
    </section>
  );
}
