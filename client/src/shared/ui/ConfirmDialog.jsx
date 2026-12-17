export default function ConfirmDialog({
  open,
  title,
  message,
  details = [],
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  pending = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  return (
    <div className="ws-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div className="ws-modal">
        <h3 id="confirm-dialog-title" style={{ marginBottom: 8 }}>{title}</h3>
        <p className="ws-muted" style={{ marginTop: 0 }}>{message}</p>
        {details.length > 0 && (
          <ul style={{ margin: "8px 0 16px", paddingLeft: 20, fontSize: "0.875rem", color: "#92400E" }}>
            {details.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button type="button" className="ws-btn" disabled={pending} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ws-btn ${danger ? "ws-btn-danger" : "ws-btn-primary"}`}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
