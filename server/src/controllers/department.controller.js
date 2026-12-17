const workforce = require("../services/workforceService");

const createDepartment = async (req, res, next) => {
  try {
    const department = await workforce.createDepartment(req, req.body);
    return res.status(201).json({ success: true, data: department });
  } catch (error) {
    return next(error);
  }
};

const listDepartments = async (req, res, next) => {
  try {
    const departments = await workforce.listDepartments(req, req.query);
    return res.status(200).json({ success: true, data: departments });
  } catch (error) {
    return next(error);
  }
};

const getDepartment = async (req, res, next) => {
  try {
    const department = await workforce.getDepartment(req, req.params.id);
    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return next(error);
  }
};

const updateDepartment = async (req, res, next) => {
  try {
    const department = await workforce.updateDepartment(req, req.params.id, req.body);
    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return next(error);
  }
};

const deleteDepartment = async (req, res, next) => {
  try {
    const deleted = await workforce.deleteDepartment(req, req.params.id);
    return res.status(200).json({ success: true, data: deleted, message: "Department deleted" });
  } catch (error) {
    return next(error);
  }
};

const assignDepartmentHead = async (req, res, next) => {
  try {
    const department = await workforce.assignDepartmentHead(req, req.params.id, req.body.departmentHeadId);
    return res.status(200).json({ success: true, data: department });
  } catch (error) {
    return next(error);
  }
};

const listDepartmentMembers = async (req, res, next) => {
  try {
    const members = await workforce.listDepartmentMembers(req, req.params.id);
    return res.status(200).json({ success: true, data: members });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createDepartment,
  listDepartments,
  getDepartment,
  updateDepartment,
  deleteDepartment,
  assignDepartmentHead,
  listDepartmentMembers,
};
