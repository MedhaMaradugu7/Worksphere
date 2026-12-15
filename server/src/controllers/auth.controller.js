const jwt = require("jsonwebtoken");
const env = require("../config/env");
const User = require("../models/User");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const sendToken = (res, statusCode, user) => {
  const token = jwt.sign({ id: user._id }, env.JWT_ACCESS_SECRET, {
    expiresIn: "7d",
  });

  res
    .cookie("token", token, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    })
    .status(statusCode)
    .json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
};

const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const exists = await User.findOne({ email });
    if (exists) return next(createError(400, "User already exists"));
    const user = await User.create({ name, email, password });
    sendToken(res, 201, user);
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await user.matchPassword(password))) {
      return next(createError(401, "Invalid email or password"));
    }
    sendToken(res, 200, user);
  } catch (error) {
    next(error);
  }
};

const logout = (req, res) => {
  res
    .cookie("token", "", { httpOnly: true, expires: new Date(0), path: "/" })
    .status(200)
    .json({ success: true, message: "Logged out" });
};

const me = async (req, res) => {
  res.status(200).json({ success: true, data: req.user });
};

module.exports = { register, login, logout, me };
