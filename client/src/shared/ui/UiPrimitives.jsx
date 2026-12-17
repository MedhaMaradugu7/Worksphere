export function StatCard({ label, value, sub, accent = "navy" }) {
  const color = accent === "teal" ? "var(--ws-teal)" : accent === "danger" ? "var(--ws-danger)" : "var(--ws-navy)";
  return (
    <div className="ws-stat-card">
      <div className="ws-stat-label">{label}</div>
      <div className="ws-stat-value" style={{ color }}>{value}</div>
      {sub ? <div className="ws-stat-sub">{sub}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || "").toLowerCase();
  let cls = "ws-badge-neutral";
  if (["active", "approved", "accepted", "done", "completed", "available"].includes(s)) cls = "ws-badge-success";
  else if (["in-progress", "in-review", "planning", "admin"].includes(s)) cls = "ws-badge-info";
  else if (["pending", "on-hold", "on-leave", "on leave", "high", "manager"].includes(s)) cls = "ws-badge-warning";
  else if (["blocked", "rejected", "cancelled", "revoked", "expired", "inactive", "unavailable", "critical", "overdue"].includes(s)) cls = "ws-badge-danger";
  return <span className={`ws-badge ${cls}`}>{status || "—"}</span>;
}

export function EmptyState({ title, description, action = null }) {
  return (
    <div className="ws-card" style={{ textAlign: "center", padding: "32px 20px" }}>
      <h3 style={{ marginBottom: 6 }}>{title}</h3>
      {description ? <p className="ws-muted" style={{ marginBottom: action ? 14 : 0 }}>{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry = null }) {
  return (
    <div className="ws-alert ws-alert-error" role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <span>{message || "Something went wrong."}</span>
      {onRetry ? (
        <button type="button" className="ws-btn ws-btn-sm" onClick={onRetry}>Retry</button>
      ) : null}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }) {
  return (
    <div className="ws-card" aria-busy="true" aria-label="Loading">
      <div style={{ display: "grid", gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="ws-skeleton" style={{ width: `${92 - (i % 3) * 14}%` }} />
        ))}
      </div>
    </div>
  );
}

export function BarChartCard({ title, items = [], labelKey = "label", valueKey = "count", emptyText = "No data yet." }) {
  const max = Math.max(1, ...items.map((item) => Number(item[valueKey] || 0)));
  return (
    <div className="ws-card">
      <h3 style={{ marginBottom: 14 }}>{title}</h3>
      {items.length === 0 ? (
        <p className="ws-muted">{emptyText}</p>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {items.map((item, idx) => {
            const val = Number(item[valueKey] || 0);
            const pct = Math.round((val / max) * 100);
            return (
              <div key={item.id || item[labelKey] || idx}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: 4 }}>
                  <span>{item[labelKey]}</span>
                  <strong>{val}</strong>
                </div>
                <div style={{ height: 8, background: "#E2E8F0", borderRadius: 999, overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "var(--ws-teal)", borderRadius: 999 }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
