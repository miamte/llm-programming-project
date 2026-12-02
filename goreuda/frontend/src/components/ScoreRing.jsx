export default function ScoreRing({ score, size = 64 }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const tone = score >= 75 ? 'hi' : score >= 55 ? 'mid' : 'lo';
  return (
    <div className={`ring ${tone}`} style={{ width: size, height: size }} aria-label={`추천 점수 ${score}점 (100점 만점)`}>
      <svg width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span><b>{score}</b><small>/100</small></span>
    </div>
  );
}
