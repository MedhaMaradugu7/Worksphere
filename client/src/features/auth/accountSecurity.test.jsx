// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { evaluatePassword } from "./utils/passwordPolicy";
import PasswordInput from "./components/PasswordInput";
import ForgotPasswordPage from "../../pages/ForgotPasswordPage";
import ResetPasswordPage from "../../pages/ResetPasswordPage";
import LoginPage from "../../pages/LoginPage";
import RegisterPage from "../../pages/RegisterPage";
import AccountSecurityPage from "../../pages/AccountSecurityPage";
import LandingPage from "../../pages/LandingPage";

const forgotMock = vi.fn();
const resetMock = vi.fn();
const validateEmailMock = vi.fn();
const checkPasswordBreachMock = vi.fn();
const setPasswordMock = vi.fn();
const startGoogleLinkMock = vi.fn();
const unlinkGoogleMock = vi.fn();
const getProvidersMock = vi.fn();

const mockAuthState = {
  user: {
    _id: "user-sec-1",
    name: "Google Only",
    email: "google-only@gmail.com",
    emailVerifiedAt: "2026-12-17T00:00:00.000Z",
    googleLinked: true,
    googleEmail: "google-only@gmail.com",
    hasPassword: false,
  },
  hasOrganization: true,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  refresh: vi.fn().mockResolvedValue({}),
};

vi.mock("./api/authApi", () => ({
  authApi: {
    forgotPassword: (...args) => forgotMock(...args),
    resetPassword: (...args) => resetMock(...args),
    validateEmail: (...args) => validateEmailMock(...args),
    checkPasswordBreach: (...args) => checkPasswordBreachMock(...args),
    setPassword: (...args) => setPasswordMock(...args),
    startGoogleLink: (...args) => startGoogleLinkMock(...args),
    unlinkGoogle: (...args) => unlinkGoogleMock(...args),
    getProviders: (...args) => getProvidersMock(...args),
    getGoogleStartUrl: (next) => `/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`,
  },
}));

vi.mock("./store/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("Account security: password policy & input", () => {
  it("evaluates password rules and strength consistently with backend", () => {
    expect(evaluatePassword("Short1!").valid).toBe(false);
    expect(evaluatePassword("password123").valid).toBe(false);
    expect(evaluatePassword("Password123").valid).toBe(false);
    expect(evaluatePassword("Str0ng!Passphrase").valid).toBe(true);
    expect(evaluatePassword(`Aa1!${"x".repeat(130)}`).valid).toBe(false);
  });

  it("toggles password visibility and renders live checklist", () => {
    render(
      <PasswordInput
        id="pw"
        label="Password"
        value="abc"
        onChange={() => {}}
        showPolicy
      />
    );
    const input = screen.getByLabelText("Password");
    expect(input.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show Password" }));
    expect(input.type).toBe("text");
    expect(screen.getByText(/At least 8 characters/i)).toBeTruthy();
  });
});

describe("Account security pages", () => {
  it("ForgotPasswordPage submits email and shows generic confirmation", async () => {
    forgotMock.mockResolvedValueOnce({
      success: true,
      message: "If an account exists for that email, a password reset link has been sent.",
    });

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => expect(forgotMock).toHaveBeenCalledWith("user@example.com"));
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/if an account exists/i);
  });

  it("ResetPasswordPage validates matching passwords before calling API", async () => {
    render(
      <MemoryRouter initialEntries={["/reset-password?token=validtoken123"]}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "Str0ng!Pass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Mismatch1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeTruthy();
    expect(resetMock).not.toHaveBeenCalled();
  });

  it("LoginPage renders Continue with Google and shows link_required warning", () => {
    render(
      <MemoryRouter initialEntries={["/login?oauthError=link_required"]}>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: /continue with google/i })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/link google from account security/i);
  });

  it("RegisterPage displays email typo suggestions without auto-changing input and renders Continue with Google", async () => {
    validateEmailMock.mockResolvedValueOnce({
      success: true,
      data: {
        valid: false,
        normalizedEmail: "alex@gmial.com",
        disposable: false,
        dnsStatus: "invalid",
        suggestion: "alex@gmail.com",
        message: "Email domain appears unable to receive mail. Did you mean alex@gmail.com?",
      },
    });
    validateEmailMock.mockResolvedValueOnce({
      success: true,
      data: { valid: true, normalizedEmail: "alex@gmail.com", dnsStatus: "valid" },
    });

    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: /continue with google/i })).toBeTruthy();
    const emailInput = screen.getByLabelText(/work email/i);
    fireEvent.change(emailInput, { target: { value: "alex@gmial.com" } });
    fireEvent.blur(emailInput);

    expect(await screen.findByRole("button", { name: /use suggestion/i })).toBeTruthy();
    // Must not overwrite user's input automatically
    expect(emailInput.value).toBe("alex@gmial.com");

    fireEvent.click(screen.getByRole("button", { name: /use suggestion/i }));
    await waitFor(() => expect(emailInput.value).toBe("alex@gmail.com"));
  });

  it("AccountSecurityPage renders Create Local Password and blocks unlinking sole Google auth method", async () => {
    getProvidersMock.mockResolvedValueOnce({ success: true, data: { googleEnabled: true } });

    render(
      <MemoryRouter>
        <AccountSecurityPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Connected Authentication Methods/i)).toBeTruthy();
    expect(screen.getByText(/No local password/i)).toBeTruthy();
    expect(screen.getByText(/Create a local password below before unlinking Google/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /create password/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /unlink google account/i })).toBeNull();
  });

  it("LandingPage shows Open Workspace and Sign Out when authenticated, updates to Sign In and Register after logout, and handles errors", async () => {
    const savedUser = mockAuthState.user;
    let resolveLogout;
    mockAuthState.logout.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLogout = () => {
            mockAuthState.user = null;
            resolve();
          };
        })
    );

    const { rerender } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /open workspace/i })).toBeTruthy();
    const signOutBtn = screen.getByRole("button", { name: /sign out/i });
    fireEvent.click(signOutBtn);

    expect(await screen.findByRole("button", { name: /signing out/i })).toHaveProperty("disabled", true);
    resolveLogout();
    await waitFor(() => expect(mockAuthState.logout).toHaveBeenCalledTimes(1));

    rerender(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: /^sign in$/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^register$/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /open workspace/i })).toBeNull();

    // Error handling path
    mockAuthState.user = savedUser;
    mockAuthState.logout.mockRejectedValueOnce(new Error("Session logout failed"));
    rerender(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/session logout failed/i);
  });
});
