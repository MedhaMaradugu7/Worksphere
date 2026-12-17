import { Navigate } from "react-router-dom";
import { useAuth } from "../store/AuthContext";

/**
 * Org-area guard: authenticated users without any organization are
 * sent to onboarding; users with an organization proceed. Auth itself
 * is enforced by ProtectedRoute wrapping this component.
 */
export default function RequireOrganization({ children }) {
  const { user, loading, hasOrganization } = useAuth();
  if (loading) return <p style={{ padding: 40 }}>Loading session…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (!hasOrganization) return <Navigate to="/onboarding" replace />;
  return children;
}
