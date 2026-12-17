import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { evaluatePassword } from "../utils/passwordPolicy";
import { authApi } from "../api/authApi";

export default function PasswordInput({
  label,
  value,
  onChange,
  required = true,
  placeholder = "",
  autoComplete = "current-password",
  showPolicy = false,
  checkBreach = showPolicy,
  onBreachStateChange = null,
  id,
}) {
  const [visible, setVisible] = useState(false);
  const [breachState, setBreachState] = useState(null);
  const breachCallbackRef = useRef(onBreachStateChange);
  breachCallbackRef.current = onBreachStateChange;
  const policy = showPolicy ? evaluatePassword(value) : null;

  useEffect(() => {
    let active = true;
    const shouldCheck =
      Boolean(showPolicy && checkBreach && policy?.valid && typeof authApi?.checkPasswordBreach === "function");

    if (!shouldCheck) {
      setBreachState(null);
      if (typeof breachCallbackRef.current === "function") breachCallbackRef.current(null);
      return undefined;
    }

    setBreachState({ status: "checking", message: "Checking password against breach database…" });
    const timer = setTimeout(async () => {
      try {
        const res = await authApi.checkPasswordBreach(value);
        if (!active) return;
        const nextState = res?.data || {
          status: "unavailable",
          compromised: null,
          message: "Unable to verify password against breach database right now.",
        };
        setBreachState(nextState);
        if (typeof breachCallbackRef.current === "function") breachCallbackRef.current(nextState);
      } catch {
        if (!active) return;
        const unavailableState = {
          status: "unavailable",
          compromised: null,
          message: "Unable to verify password against breach database right now.",
        };
        setBreachState(unavailableState);
        if (typeof breachCallbackRef.current === "function") breachCallbackRef.current(unavailableState);
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, showPolicy, checkBreach, policy?.valid]);

  return (
    <div className="ws-field">
      <label htmlFor={id}>{label}</label>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          id={id}
          type={visible ? "text" : "password"}
          required={required}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="ws-input"
          style={{ paddingRight: 40 }}
        />
        <button
          type="button"
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          onClick={() => setVisible((v) => !v)}
          className="ws-btn ws-btn-ghost ws-btn-sm"
          style={{ position: "absolute", right: 4, padding: "4px 6px" }}
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {showPolicy && value.length > 0 && policy && (
        <div style={{ marginTop: 6, fontSize: "0.8rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <span className="ws-muted">Password strength</span>
            <strong style={{ color: policy.strengthColor }}>{policy.strength}</strong>
          </div>
          <div style={{ height: 6, background: "#E2E8F0", borderRadius: 999, overflow: "hidden", marginBottom: 8 }}>
            <div
              style={{
                width: `${policy.percent}%`,
                height: "100%",
                background: policy.strengthColor,
                transition: "width 0.2s ease",
              }}
            />
          </div>
          {policy.tooLong && (
            <p style={{ color: "var(--ws-danger)", margin: "0 0 4px" }}>
              Password must be at most 128 characters.
            </p>
          )}
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 3 }}>
            {policy.rules.map((r) => (
              <li key={r.id} style={{ color: r.passed ? "#047857" : "#64748B" }}>
                {r.passed ? "✓" : "○"} {r.label}
              </li>
            ))}
          </ul>

          {breachState?.status === "checking" && (
            <p className="ws-muted" style={{ margin: "8px 0 0", fontSize: "0.78rem" }}>
              {breachState.message}
            </p>
          )}
          {breachState?.status === "compromised" && (
            <div className="ws-alert ws-alert-error" role="alert" style={{ marginTop: 8, marginBottom: 0, padding: "8px 10px", fontSize: "0.8rem" }}>
              {breachState.message}
            </div>
          )}
          {breachState?.status === "unavailable" && (
            <div className="ws-alert ws-alert-warning" role="status" style={{ marginTop: 8, marginBottom: 0, padding: "8px 10px", fontSize: "0.8rem" }}>
              {breachState.message}
            </div>
          )}
          {breachState?.status === "clean" && (
            <p style={{ color: "#047857", margin: "8px 0 0", fontSize: "0.78rem" }}>
              ✓ {breachState.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
