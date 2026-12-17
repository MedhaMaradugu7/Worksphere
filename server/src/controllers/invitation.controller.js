const Invitation = require("../models/Invitation");
const Organization = require("../models/Organization");
const OrganizationMembership = require("../models/OrganizationMembership");
const User = require("../models/User");
const env = require("../config/env");
const { sha256, randomToken } = require("../utils/token");
const { roleLabel } = require("../utils/permissions");
const auditService = require("../services/auditService");
const mailer = require("../utils/mailer");
const emailValidator = require("../utils/emailValidator");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const invitationTtlMs = () => env.INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000;

const clientBase = () => (env.clientBaseUrl || "http://localhost:5173").replace(/\/$/, "");

const invitationView = (inv, { includeToken = false, rawToken = null } = {}) => {
  const view = {
    _id: inv._id,
    organization: inv.organization,
    email: inv.email,
    role: inv.role,
    roleLabel: roleLabel(inv.role),
    status: inv.status,
    expiresAt: inv.expiresAt,
    createdBy: inv.createdBy,
    acceptedBy: inv.acceptedBy || null,
    acceptedAt: inv.acceptedAt || null,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
  if (includeToken && rawToken) {
    view.token = rawToken;
    view.inviteUrl = `${clientBase()}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
  }
  return view;
};

// Lazily flip pending invitations past expiry to "expired" on read.
const expireIfNeeded = async (inv) => {
  if (inv.status === "pending" && inv.expiresAt < new Date()) {
    inv.status = "expired";
    await inv.save();
  }
  return inv;
};

// POST /api/organizations/:orgId/invitations  (org admin)
const createInvitation = async (req, res, next) => {
  try {
    const organization = req.organization;
    const emailCheck = await emailValidator.validateEmailDeliverability(req.body.email);
    if (!emailCheck.valid) {
      const err = createError(400, emailCheck.message);
      err.code = emailCheck.code;
      err.suggestion = emailCheck.suggestion;
      return next(err);
    }
    const email = emailCheck.normalizedEmail;
    const { role } = req.body;

    // If the email already belongs to an active member, inviting again
    // is meaningless.
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      const existing = await OrganizationMembership.findActive(existingUser._id, organization._id);
      if (existing) {
        return next(createError(409, "This user is already a member of the organization"));
      }
    }

    // Re-inviting revokes any prior pending invitation for this email.
    await Invitation.updateMany(
      { organization: organization._id, email, status: "pending" },
      { status: "revoked" }
    );

    const rawToken = randomToken(32);
    const invitation = await Invitation.create({
      organization: organization._id,
      email,
      role,
      tokenHash: sha256(rawToken),
      expiresAt: new Date(Date.now() + invitationTtlMs()),
      createdBy: req.user._id,
    });

    await auditService.recordAudit({
      organizationId: organization._id,
      actor: req.user,
      action: "invitation.created",
      entityType: "invitation",
      entityId: invitation._id,
      summary: `Invited ${email} as ${roleLabel(role)}`,
      metadata: { email, role },
      req,
    });

    const view = invitationView(invitation, { includeToken: true, rawToken });

    try {
      await mailer.sendInvitationEmail({
        email,
        organizationName: organization.name,
        inviterName: req.user.name,
        role: roleLabel(role),
        inviteUrl: view.inviteUrl,
        expiresAt: invitation.expiresAt,
      });
    } catch {
      // Never block invitation creation or leak invite tokens in logs.
      console.error("[invitation] invitation mail failed");
    }

    // Raw token is returned ONCE (for the dev copy-link flow). It is
    // never stored and never included in list responses.
    return res.status(201).json({
      success: true,
      data: view,
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/organizations/:orgId/invitations  (org admin)
const listInvitations = async (req, res, next) => {
  try {
    const invitations = await Invitation.find({ organization: req.organization._id })
      .sort({ createdAt: -1 })
      .limit(200);

    const data = [];
    for (const inv of invitations) {
      // eslint-disable-next-line no-await-in-loop
      await expireIfNeeded(inv);
      data.push(invitationView(inv));
    }

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

// DELETE /api/organizations/:orgId/invitations/:id  (org admin)
const revokeInvitation = async (req, res, next) => {
  try {
    const invitation = await Invitation.findOne({
      _id: req.params.id,
      organization: req.organization._id,
    });
    if (!invitation) return next(createError(404, "Invitation not found"));
    if (invitation.status === "accepted") {
      return next(createError(400, "Invitation has already been accepted"));
    }
    invitation.status = "revoked";
    await invitation.save();

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "invitation.revoked",
      entityType: "invitation",
      entityId: invitation._id,
      summary: `Revoked invitation for ${invitation.email}`,
      metadata: { email: invitation.email },
      req,
    });

    return res.status(200).json({ success: true, message: "Invitation revoked" });
  } catch (error) {
    return next(error);
  }
};

// GET /api/invitations/:token/preview  (public; safe metadata only)
const previewInvitation = async (req, res, next) => {
  try {
    const invitation = await Invitation.findOne({ tokenHash: sha256(req.params.token) });
    if (!invitation) return next(createError(404, "Invitation not found"));

    await expireIfNeeded(invitation);

    if (invitation.status === "expired") {
      return next(createError(410, "Invitation has expired"));
    }
    if (invitation.status !== "pending") {
      return next(createError(400, "Invitation is no longer valid"));
    }

    const organization = await Organization.findById(invitation.organization);
    if (!organization) return next(createError(404, "Invitation not found"));

    return res.status(200).json({
      success: true,
      data: {
        organizationName: organization.name,
        organizationSlug: organization.slug,
        role: invitation.role,
        roleLabel: roleLabel(invitation.role),
        email: invitation.email,
        expiresAt: invitation.expiresAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/invitations/accept  (authenticated; email must match)
const acceptInvitation = async (req, res, next) => {
  try {
    const { token } = req.body;
    const invitation = await Invitation.findOne({ tokenHash: sha256(token) });
    if (!invitation) return next(createError(404, "Invitation not found"));

    await expireIfNeeded(invitation);

    if (invitation.status === "expired") {
      return next(createError(410, "Invitation has expired"));
    }
    if (invitation.status === "revoked") {
      return next(createError(400, "Invitation has been revoked"));
    }
    if (invitation.status === "accepted") {
      return next(createError(400, "Invitation has already been used"));
    }

    // The accepting user's account email must match the invitation
    // recipient. The role comes from the invitation — the recipient
    // cannot influence it (any role in the body is rejected by zod).
    if (String(req.user.email).toLowerCase() !== String(invitation.email).toLowerCase()) {
      return next(createError(403, "This invitation was sent to a different email address"));
    }

    const organization = await Organization.findById(invitation.organization);
    if (!organization || organization.status !== "active") {
      return next(createError(404, "Organization not found"));
    }

    const existing = await OrganizationMembership.findOne({
      user: req.user._id,
      organization: organization._id,
    });
    if (existing && existing.status === "active") {
      return next(createError(409, "You are already a member of this organization"));
    }

    let membership;
    if (existing) {
      existing.role = invitation.role;
      existing.status = "active";
      membership = await existing.save();
    } else {
      membership = await OrganizationMembership.create({
        user: req.user._id,
        organization: organization._id,
        role: invitation.role,
        status: "active",
      });
    }

    invitation.status = "accepted";
    invitation.acceptedBy = req.user._id;
    invitation.acceptedAt = new Date();
    await invitation.save();

    req.user.activeOrganizationId = organization._id;
    await req.user.save({ validateBeforeSave: false });

    await auditService.recordAudit({
      organizationId: organization._id,
      actor: req.user,
      action: "invitation.accepted",
      entityType: "invitation",
      entityId: invitation._id,
      summary: `${req.user.email} accepted invitation as ${roleLabel(membership.role)}`,
      metadata: { role: membership.role },
      req,
    });

    return res.status(200).json({
      success: true,
      data: {
        organization: {
          _id: organization._id,
          name: organization.name,
          slug: organization.slug,
          role: membership.role,
          roleLabel: roleLabel(membership.role),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createInvitation,
  listInvitations,
  revokeInvitation,
  previewInvitation,
  acceptInvitation,
};
