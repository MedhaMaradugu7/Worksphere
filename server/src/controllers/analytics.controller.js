const analyticsService = require("../services/analyticsService");

const getAnalytics = async (req, res, next) => {
  try {
    const data = await analyticsService.getAnalytics(req);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

module.exports = { getAnalytics };
