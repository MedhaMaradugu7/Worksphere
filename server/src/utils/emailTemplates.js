function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBrandedLayout({ preheader, title, badge, introHtml, ctaLabel, ctaUrl, detailsHtml = "", footerNote }) {
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader || title);
  const safeBadge = escapeHtml(badge || "WorkSphere Account");
  const safeCtaLabel = escapeHtml(ctaLabel);
  const safeCtaUrl = escapeHtml(ctaUrl);
  const safeFooter = escapeHtml(
    footerNote || "This is an automated security and operations message from WorkSphere."
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#172B4D;padding:20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:7px;background-color:#0F766E;color:#FFFFFF;font-weight:700;font-size:15px;vertical-align:middle;">W</span>
                    <span style="color:#FFFFFF;font-size:18px;font-weight:700;vertical-align:middle;margin-left:10px;letter-spacing:-0.01em;">WorkSphere</span>
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(255,255,255,0.14);color:#E2E8F0;font-size:12px;font-weight:600;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px;">
              <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#0F172A;font-weight:700;">${safeTitle}</h1>
              <div style="font-size:15px;line-height:1.6;color:#334155;margin-bottom:20px;">
                ${introHtml}
              </div>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td align="center" style="border-radius:8px;background-color:#0F766E;">
                    <a href="${safeCtaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">${safeCtaLabel}</a>
                  </td>
                </tr>
              </table>
              ${detailsHtml}
              <div style="margin-top:20px;padding:12px 14px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
                <div style="font-size:12px;color:#64748B;margin-bottom:4px;font-weight:600;">Or copy and paste this link into your browser:</div>
                <div style="font-size:12px;color:#0F766E;word-break:break-all;">${safeCtaUrl}</div>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.5;color:#64748B;">
              ${safeFooter}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPasswordResetTemplate({ resetUrl, ttlMinutes = 30 }) {
  const subject = "Reset your WorkSphere password";
  const text = [
    "You requested a password reset for your WorkSphere account.",
    "",
    `Open this link within ${ttlMinutes} minutes to choose a new password:`,
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email — your password will not change.",
  ].join("\n");

  const html = renderBrandedLayout({
    preheader: `Reset your WorkSphere password (valid for ${ttlMinutes} minutes).`,
    title: "Reset your password",
    badge: "Password Reset",
    introHtml: `<p style="margin:0;">We received a request to reset the password for your WorkSphere account. Use the button below within <strong>${escapeHtml(ttlMinutes)} minutes</strong> to choose a new password.</p>`,
    ctaLabel: "Reset Password",
    ctaUrl: resetUrl,
    footerNote: "If you did not request a password reset, no action is needed and your current password remains unchanged.",
  });

  return { subject, text, html };
}

function buildEmailVerificationTemplate({ verifyUrl, ttlHours = 24 }) {
  const subject = "Verify your WorkSphere email";
  const text = [
    "Confirm this email address belongs to your WorkSphere account:",
    "",
    verifyUrl,
    "",
    `This link expires in ${ttlHours} hours. If you did not request this, please ignore this email.`,
  ].join("\n");

  const html = renderBrandedLayout({
    preheader: "Confirm your WorkSphere email address.",
    title: "Verify your email address",
    badge: "Email Verification",
    introHtml: `<p style="margin:0;">Confirm that this email address belongs to your WorkSphere account. This verification link remains valid for <strong>${escapeHtml(ttlHours)} hours</strong>.</p>`,
    ctaLabel: "Verify Email Address",
    ctaUrl: verifyUrl,
    footerNote: "If you did not request email verification for WorkSphere, you can ignore this message.",
  });

  return { subject, text, html };
}

function buildInvitationTemplate({ organizationName, inviterName, role, inviteUrl, expiresAt }) {
  const safeOrg = organizationName || "a WorkSphere workspace";
  const safeInviter = inviterName || "An administrator";
  const safeRole = role || "Employee";
  const expiryText = expiresAt ? new Date(expiresAt).toUTCString() : "7 days";

  const subject = `You're invited to join ${safeOrg} on WorkSphere`;
  const text = [
    `${safeInviter} invited you to join ${safeOrg} on WorkSphere as ${safeRole}.`,
    "",
    "Open this link to preview and accept your invitation:",
    inviteUrl,
    "",
    `This invitation expires on ${expiryText}.`,
  ].join("\n");

  const detailsHtml = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:12px 0;border:1px solid #E2E8F0;border-radius:8px;background-color:#F8FAFC;">
    <tr>
      <td style="padding:12px 14px;font-size:13px;color:#334155;">
        <div><strong>Organization:</strong> ${escapeHtml(safeOrg)}</div>
        <div style="margin-top:4px;"><strong>Assigned role:</strong> ${escapeHtml(safeRole)}</div>
        <div style="margin-top:4px;"><strong>Expires:</strong> ${escapeHtml(expiryText)}</div>
      </td>
    </tr>
  </table>`;

  const html = renderBrandedLayout({
    preheader: `Join ${safeOrg} on WorkSphere as ${safeRole}.`,
    title: `Join ${safeOrg} on WorkSphere`,
    badge: "Organization Invitation",
    introHtml: `<p style="margin:0;"><strong>${escapeHtml(safeInviter)}</strong> invited you to collaborate with <strong>${escapeHtml(safeOrg)}</strong> on WorkSphere as <strong>${escapeHtml(safeRole)}</strong>.</p>`,
    ctaLabel: "Accept Invitation",
    ctaUrl: inviteUrl,
    detailsHtml,
    footerNote: "Please sign in or register with the exact email address that received this invitation.",
  });

  return { subject, text, html };
}

module.exports = {
  escapeHtml,
  renderBrandedLayout,
  buildPasswordResetTemplate,
  buildEmailVerificationTemplate,
  buildInvitationTemplate,
};
