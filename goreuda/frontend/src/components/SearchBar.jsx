export default function SearchBar({ value, onChange, onSubmit, loading }) {
  return (
    <form className="searchbar" onSubmit={(e) => { e.preventDefault(); onSubmit(); }} role="search">
      <svg className="search-icon" viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="예: 책상정리가 필요해 · 100만 원 이하 일렉기타 추천해 줘"
        aria-label="원하는 상품과 조건을 문장으로 입력"
        maxLength={300}
      />
      <button type="submit" className="primary" disabled={loading || !value.trim()}>
        {loading ? '고르는 중…' : '골라줘'}
      </button>
    </form>
  );
}
