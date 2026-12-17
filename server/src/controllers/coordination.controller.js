const coordinationService = require("../services/coordinationService");

const listAvailability = async (req, res, next) => {
  try {
    const data = await coordinationService.listAvailability(req, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const listWorkload = async (req, res, next) => {
  try {
    const data = await coordinationService.listWorkload(req, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

const recommendEmployees = async (req, res, next) => {
  try {
    const data = await coordinationService.recommendEmployees(req, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listAvailability,
  listWorkload,
  recommendEmployees,
};
