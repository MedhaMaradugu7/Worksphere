const Employee = require("../models/Employee");
const OrganizationMembership = require("../models/OrganizationMembership");
const leaveService = require("../services/leaveService");
const notificationService = require("../services/notificationService");
const auditService = require("../services/auditService");

const submitLeaveRequest = async (req, res, next) => {
  try {
    const leave = await leaveService.submitLeaveRequest(req, req.body);

    // Notify reporting manager (if any) and org admins so pending requests are visible.
    const emp = await Employee.findById(leave.employee).select("fullName reportingManagerId");
    const recipients = [];
    if (emp?.reportingManagerId) {
      const mgr = await Employee.findById(emp.reportingManagerId).select("user");
      if (mgr?.user) recipients.push(mgr.user);
    }
    const admins = await OrganizationMembership.find({
      organization: req.organization._id,
      role: "admin",
      status: "active",
    }).select("user");
    admins.forEach((a) => recipients.push(a.user));

    await notificationService.notifyManySafe(recipients, (recipientId) => ({
      organizationId: req.organization._id,
      recipientId,
      actorId: req.user._id,
      type: "leave_submitted",
      title: "New leave request",
      message: `${emp?.fullName || req.user.name} requested ${leave.leaveType} leave (${leave.totalDays} business day${leave.totalDays === 1 ? "" : "s"}).`,
      entityType: "leave",
      entityId: leave._id,
      link: "/leaves",
    }));

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "leave.submitted",
      entityType: "leave",
      entityId: leave._id,
      summary: `Submitted ${leave.leaveType} leave request (${leave.totalDays} day(s))`,
      metadata: { leaveType: leave.leaveType, totalDays: leave.totalDays },
      req,
    });

    return res.status(201).json({ success: true, data: leave });
  } catch (error) {
    return next(error);
  }
};

const listMyLeaveRequests = async (req, res, next) => {
  try {
    const leaves = await leaveService.listMyLeaveRequests(req);
    return res.status(200).json({ success: true, data: leaves });
  } catch (error) {
    return next(error);
  }
};

const listReviewableLeaveRequests = async (req, res, next) => {
  try {
    const leaves = await leaveService.listReviewableLeaveRequests(req, req.query);
    return res.status(200).json({ success: true, data: leaves });
  } catch (error) {
    return next(error);
  }
};

const reviewLeaveRequest = async (req, res, next) => {
  try {
    const leave = await leaveService.reviewLeaveRequest(req, req.params.id, req.body);

    const approved = leave.status === "approved";
    await notificationService.notifySafe({
      organizationId: req.organization._id,
      recipientId: leave.user,
      actorId: req.user._id,
      type: approved ? "leave_approved" : "leave_rejected",
      title: approved ? "Leave request approved" : "Leave request rejected",
      message: `Your ${leave.leaveType} leave request was ${leave.status}${leave.reviewerRemarks ? `: ${leave.reviewerRemarks}` : "."}`,
      entityType: "leave",
      entityId: leave._id,
      link: "/leaves",
    });

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: approved ? "leave.approved" : "leave.rejected",
      entityType: "leave",
      entityId: leave._id,
      summary: `${approved ? "Approved" : "Rejected"} ${leave.leaveType} leave request`,
      metadata: { decision: leave.status, targetUserId: String(leave.user) },
      req,
    });

    return res.status(200).json({ success: true, data: leave });
  } catch (error) {
    return next(error);
  }
};

const cancelLeaveRequest = async (req, res, next) => {
  try {
    const leave = await leaveService.cancelLeaveRequest(req, req.params.id);

    if (String(leave.user) !== String(req.user._id)) {
      await notificationService.notifySafe({
        organizationId: req.organization._id,
        recipientId: leave.user,
        actorId: req.user._id,
        type: "leave_cancelled",
        title: "Leave request cancelled",
        message: `Your ${leave.leaveType} leave request was cancelled by an administrator.`,
        entityType: "leave",
        entityId: leave._id,
        link: "/leaves",
      });
    }

    await auditService.recordAudit({
      organizationId: req.organization._id,
      actor: req.user,
      action: "leave.cancelled",
      entityType: "leave",
      entityId: leave._id,
      summary: `Cancelled ${leave.leaveType} leave request`,
      metadata: { targetUserId: String(leave.user) },
      req,
    });

    return res.status(200).json({ success: true, data: leave });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  submitLeaveRequest,
  listMyLeaveRequests,
  listReviewableLeaveRequests,
  reviewLeaveRequest,
  cancelLeaveRequest,
};
