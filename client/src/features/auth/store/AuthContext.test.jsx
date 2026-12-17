// @vitest-environment jsdom

import { StrictMode } from "react";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

const meMock = vi.fn();
const refreshSessionMock = vi.fn();

vi.mock("../api/authApi", () => ({
  authApi: {
    me: (...args) => meMock(...args),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("../../../shared/api/apiClient", () => ({
  refreshSession: (...args) => refreshSessionMock(...args),
}));

import { AuthProvider, useAuth } from "./AuthContext";
import ProtectedRoute from "../components/ProtectedRoute";

const meData = {
  user: { _id: "user-1", name: "Ada", email: "ada@example.com" },
  organizations: [
    { _id: "org-1", name: "Acme", slug: "acme", role: "admin" },
  ],
  activeOrganization: { _id: "org-1", name: "Acme", slug: "acme", role: "admin" },
  activeOrganizationId: "org-1",
  hasOrganization: true,
};

function Probe() {
  const { user, organizations, activeOrganization, orgRole, loading, initError } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user">{user?.email ?? "none"}</span>
      <span data-testid="org">{activeOrganization?.name ?? "none"}</span>
      <span data-testid="role">{orgRole ?? "none"}</span>
      <span data-testid="org-count">{organizations.length}</span>
      <span data-testid="init-error">{initError?.message ?? "none"}</span>
    </div>
  );
}

function renderProvider({ route = false } = {}) {
  return render(
    <AuthProvider>
      {route ? (
        <ProtectedRoute>
          <Probe />
        </ProtectedRoute>
      ) : (
        <Probe />
      )}
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("AuthContext session restoration", () => {
  it("terminates loading and restores user + organization when /me succeeds", async () => {
    meMock.mockResolvedValueOnce({ data: meData });

    renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("ada@example.com");
    expect(screen.getByTestId("org")).toHaveTextContent("Acme");
    expect(screen.getByTestId("role")).toHaveTextContent("admin");
    expect(screen.getByTestId("org-count")).toHaveTextContent("1");
    expect(refreshSessionMock).not.toHaveBeenCalled();
  });

  it("uses the shared single-flight refresh once when access has expired", async () => {
    meMock.mockRejectedValueOnce({ status: 401, message: "Access token expired" });
    refreshSessionMock.mockResolvedValueOnce({ data: meData });

    renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("ada@example.com");
    expect(meMock).toHaveBeenCalledTimes(1);
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
  });

  it("terminates as signed out when both access and refresh are rejected", async () => {
    meMock.mockRejectedValueOnce({ status: 401, message: "Access token expired" });
    refreshSessionMock.mockRejectedValueOnce({ status: 401, message: "Invalid refresh token" });

    renderProvider();

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(screen.getByTestId("init-error")).toHaveTextContent("none");
  });

  it("does not call the direct refresh lane for a network failure and exposes retry state", async () => {
    meMock.mockRejectedValueOnce({ status: undefined, message: "Network Error" });

    renderProvider({ route: true });

    expect(await screen.findByText(/Unable to restore your session/i)).toBeInTheDocument();
    expect(screen.getByText(/Retry/i)).toBeInTheDocument();
    expect(refreshSessionMock).not.toHaveBeenCalled();
  });

  it("deduplicates StrictMode initialization instead of issuing concurrent refreshes", async () => {
    let resolveMe;
    meMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve;
        })
    );
    refreshSessionMock.mockResolvedValue({ data: meData });

    render(
      <StrictMode>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </StrictMode>
    );

    // Both dev mounts run effects; the provider must share one bootstrap.
    await waitFor(() => expect(meMock).toHaveBeenCalledTimes(1));
    resolveMe({ data: meData });

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(meMock).toHaveBeenCalledTimes(1);
    expect(refreshSessionMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("user")).toHaveTextContent("ada@example.com");
  });

  it("retries initialization after a backend failure", async () => {
    meMock
      .mockRejectedValueOnce({ status: undefined, message: "Network Error" })
      .mockResolvedValueOnce({ data: meData });

    renderProvider({ route: true });

    const retry = await screen.findByRole("button", { name: /retry/i });
    fireEvent.click(retry);

    await waitFor(() => {
      expect(screen.getByTestId("user")).toHaveTextContent("ada@example.com");
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(meMock).toHaveBeenCalledTimes(2);
  });
});
