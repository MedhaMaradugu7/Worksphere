const auditService = require("../services/auditService");

const listAuditLogs = async (req, res, next) => {
  try {
    const result = await auditService.listAuditLogs(req, req.query);
    return res.status(200).json({
      success: true,
      data: result.logs,
      pagination: result.pagination,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { listAuditLogs };
