const workforce = require("../services/workforceService");

const assignReportingManager = async (req, res, next) => {
  try {
    const employee = await workforce.assignReportingManager(req, req.params.id, req.body.reportingManagerId);
    return res.status(200).json({ success: true, data: employee });
  } catch (error) {
    return next(error);
  }
};

const getMyManager = async (req, res, next) => {
  try {
    const manager = await workforce.getMyManager(req);
    return res.status(200).json({ success: true, data: manager });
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

const getWorkforceStats = async (req, res, next) => {
  try {
    const stats = await workforce.getWorkforceStats(req);
    return res.status(200).json({ success: true, data: stats });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  assignReportingManager,
  getMyManager,
  getDirectReports,
  getWorkforceStats,
};
