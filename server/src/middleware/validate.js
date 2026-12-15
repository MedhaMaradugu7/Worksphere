const { z } = require("zod");

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const register = (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    req.body = parsed;
    next();
  } catch (error) {
    next(error);
  }
};

const login = (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    req.body = parsed;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { register, login };
