const OAUTH_ERROR_MESSAGES = {
  link_required:
    "An account already exists with this email address. Sign in with your password first, then link Google from Account Security.",
  access_denied: "Google sign-in was cancelled.",
  invalid_state: "Your Google sign-in session expired or could not be verified. Please try again.",
  oauth_verification_failed: "Could not verify your Google sign-in response. Please try again.",
  google_not_configured: "Google sign-in is not configured on this server yet.",
  google_already_linked_other: "This Google account is already linked to a different WorkSphere user.",
  google_already_linked: "A different Google account is already linked to your profile.",
  oauth_failed: "Unable to complete Google authentication. Please try again.",
};

export function getOAuthErrorMessage(code) {
  if (!code) return "";
  return OAUTH_ERROR_MESSAGES[code] || "Google authentication could not be completed.";
}
