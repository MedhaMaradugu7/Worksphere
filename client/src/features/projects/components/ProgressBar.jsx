export default function ProgressBar({ value = 0, label }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || `Progress ${pct}%`}
        style={{ display: "inline-block", width: 110, height: 8, background: "#e5e7eb", borderRadius: 4, overflow: "hidden" }}
      >
        <span style={{ display: "block", height: "100%", width: `${pct}%`, background: "#1a56db" }} />
      </span>
      <span>{pct}%</span>
    </span>
  );
}
