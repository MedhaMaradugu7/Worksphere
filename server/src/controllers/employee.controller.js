const Employee = require("../models/Employee");
const workforce = require("../services/workforceService");

const readId = (value) => (value ? String(value) : null);

const createEmployee = async (req, res, next) => {
  try {
    const employee = await workforce.createEmployee(req, req.body);
    return res.status(201).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const listEmployees = async (req, res, next) => {
  try {
    const result = await workforce.listEmployees(req, req.query);
    return res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    return next(error);
  }
};

const getEmployee = async (req, res, next) => {
  try {
    const employee = await workforce.getEmployee(req, req.params.id);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const updateEmployee = async (req, res, next) => {
  try {
    const employee = await workforce.updateEmployee(req, req.params.id, req.body);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const updateEmploymentStatus = async (req, res, next) => {
  try {
    const employee = await workforce.updateEmploymentStatus(req, req.params.id, req.body.employmentStatus);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const transferEmployee = async (req, res, next) => {
  try {
    const employee = await workforce.transferEmployee(req, req.params.id, req.body.departmentId);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const assignReportingManager = async (req, res, next) => {
  try {
    const employee = await workforce.assignReportingManager(req, req.params.id, req.body.reportingManagerId);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const getDirectReports = async (req, res, next) => {
  try {
    const reports = await workforce.getDirectReportsForEmployee(req, req.params.id);
    return res.status(200).json({ success: true, data: reports });
  } catch (error) {
    return next(error);
  }
};

const getMyProfile = async (req, res, next) => {
  try {
    const employee = await workforce.getMyEmployeeProfile(req);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const updateMyProfile = async (req, res, next) => {
  try {
    const employee = await workforce.updateMyProfile(req, req.body);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const listMembersWithoutProfile = async (req, res, next) => {
  try {
    const OrganizationMembership = require("../models/OrganizationMembership");
    const memberships = await OrganizationMembership.find({
      organization: req.organization._id,
      status: "active",
    })
      .populate("user", "name email")
      .sort({ createdAt: 1 });
    const employees = await Employee.find({ organization: req.organization._id }).select("user");
    const profiled = new Set(employees.map((employee) => String(employee.user)));
    const data = memberships
      .filter((membership) => membership.user && !profiled.has(String(membership.user._id)))
      .map((membership) => ({
        _id: membership._id,
        userId: membership.user._id,
        name: membership.user.name,
        email: membership.user.email,
        role: membership.role,
      }));
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  updateEmploymentStatus,
  transferEmployee,
  assignReportingManager,
  getDirectReports,
  getMyProfile,
  updateMyProfile,
  listMembersWithoutProfile,
  readId,
};
