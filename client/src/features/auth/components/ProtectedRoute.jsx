import { Navigate } from "react-router-dom";
import { useAuth } from "../store/AuthContext";

export default function ProtectedRoute({ children }) {
  const { user, loading, initError, retryInitialization } = useAuth();

  if (loading) return <p style={{ padding: 40 }}>Loading session…</p>;

  if (initError) {
    return (
      <main style={{ maxWidth: 520, margin: "72px auto", padding: 24, fontFamily: "Arial" }}>
        <h1>Unable to restore your session</h1>
        <p>{initError.message}</p>
        <p>Please check that the backend is running, then try again.</p>
        <button type="button" onClick={() => retryInitialization()}>
          Retry
        </button>
      </main>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  return children;
}
