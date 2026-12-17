import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { authApi } from "../api/authApi";
import { refreshSession } from "../../../shared/api/apiClient";

const AuthContext = createContext(null);

const storeActiveOrgId = (id) => {
  try {
    if (id) window.localStorage.setItem("ws:activeOrganizationId", String(id));
    else window.localStorage.removeItem("ws:activeOrganizationId");
  } catch {
    // ignore storage failures (private mode)
  }
};

const clearAuthState = ({
  setUser,
  setOrganizations,
  setActiveOrganization,
}) => {
  setUser(null);
  setOrganizations([]);
  setActiveOrganization(null);
  storeActiveOrgId(null);
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [activeOrganization, setActiveOrganization] = useState(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState(null);
  const initializationPromiseRef = useRef(null);

  const applyMe = useCallback((data) => {
    if (!data?.user) {
      clearAuthState({ setUser, setOrganizations, setActiveOrganization });
      return;
    }
    setUser(data.user);
    setOrganizations(data.organizations ?? []);
    setActiveOrganization(data.activeOrganization ?? null);
    storeActiveOrgId(data.activeOrganizationId ?? data.activeOrganization?._id);
  }, []);

  const terminateInitialization = useCallback(() => {
    setLoading(false);
  }, []);

  /**
   * Restore the session exactly once.
   *
   * 1. Try /me with the current access token.
   * 2. On a 401, use the apiClient's single-flight refresh lane. Its
   *    response already contains the full /me-shaped payload.
   * 3. Network/server failures (no HTTP response, timeout, or 5xx) are
   *    NOT treated as a definitively logged-out session. They set
   *    initError so ProtectedRoute can offer a retry instead of either
   *    hanging or redirecting to login.
   *
   * The outer finally is deliberate: initialization must terminate on
   * success, authentication failure, and transport failure alike.
   */
  const refresh = useCallback(() => {
    if (initializationPromiseRef.current) {
      return initializationPromiseRef.current;
    }

    const initialize = async () => {
      setLoading(true);
      setInitError(null);

      try {
        try {
          const me = await authApi.me();
          applyMe(me.data);
          return me.data;
        } catch (meError) {
          // Only an authentication response should trigger refresh.
          // Transport failures and 5xx responses are initialization
          // errors, not proof that the refresh cookie is invalid.
          if (meError?.status !== 401) throw meError;

          try {
            const refreshed = await refreshSession();
            applyMe(refreshed.data);
            return refreshed.data;
          } catch (refreshError) {
            if (refreshError?.status && refreshError.status !== 401) {
              throw refreshError;
            }
            applyMe(null);
            return null;
          }
        }
      } catch (error) {
        clearAuthState({ setUser, setOrganizations, setActiveOrganization });
        setInitError({
          status: error?.status ?? null,
          message:
            error?.message ||
            "Unable to connect to WorkSphere. Please check that the backend is running and try again.",
        });
        return null;
      } finally {
        terminateInitialization();
      }
    };

    const promise = initialize().finally(() => {
      if (initializationPromiseRef.current === promise) {
        initializationPromiseRef.current = null;
      }
    });
    initializationPromiseRef.current = promise;
    return promise;
  }, [applyMe, terminateInitialization]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      await refresh();
      if (cancelled) return;
    })();

    const onUnauthorized = () => {
      clearAuthState({ setUser, setOrganizations, setActiveOrganization });
      setInitError(null);
      terminateInitialization();
    };

    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener("auth:unauthorized", onUnauthorized);
    };
  }, [refresh, terminateInitialization]);

  const login = useCallback(
    async (payload) => {
      const res = await authApi.login(payload);
      setInitError(null);
      applyMe(res.data);
      terminateInitialization();
      return res.data;
    },
    [applyMe, terminateInitialization]
  );

  const register = useCallback(
    async (payload) => {
      const res = await authApi.register(payload);
      setInitError(null);
      applyMe(res.data);
      terminateInitialization();
      return res.data;
    },
    [applyMe, terminateInitialization]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearAuthState({ setUser, setOrganizations, setActiveOrganization });
      setInitError(null);
      terminateInitialization();
    }
  }, [terminateInitialization]);

  const switchOrganization = useCallback(
    async (organizationId) => {
      const { organizationsApi } = await import(
        "../../organizations/api/organizationsApi"
      );
      const res = await organizationsApi.switch(organizationId);
      storeActiveOrgId(res.data?._id ?? organizationId);
      initializationPromiseRef.current = null;
      await refresh();
      return res.data;
    },
    [refresh]
  );

  const retryInitialization = useCallback(() => refresh(), [refresh]);

  const value = useMemo(
    () => ({
      user,
      organizations,
      activeOrganization,
      orgRole: activeOrganization?.role ?? null,
      hasOrganization: organizations.length > 0,
      loading,
      initializing: loading,
      initError,
      login,
      register,
      logout,
      refresh,
      retryInitialization,
      switchOrganization,
      setActiveOrganizationHint: storeActiveOrgId,
    }),
    [
      user,
      organizations,
      activeOrganization,
      loading,
      initError,
      login,
      register,
      logout,
      refresh,
      retryInitialization,
      switchOrganization,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export const roleLabel = (role) => (role === "member" ? "Employee" : role);
