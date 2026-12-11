const express = require("express");
const validate = require("../../middleware/validate");
const authenticate = require("../../middleware/authenticate");
const {
  otpByIpLimiter,
  otpByEmailLimiter,
  verifyLimiter,
} = require("../../middleware/rateLimiters");
const { sendOtpSchema, verifyOtpSchema } = require("./auth.schemas");
const controller = require("./auth.controller");

const router = express.Router();

router.post(
  "/send-otp",
  otpByIpLimiter,
  validate({ body: sendOtpSchema }),
  otpByEmailLimiter,
  controller.sendOtp
);
router.post("/verify-otp", verifyLimiter, validate({ body: verifyOtpSchema }), controller.verifyOtp);
router.post("/demo", verifyLimiter, controller.demo);
router.post("/refresh", controller.refresh);
router.post("/logout", authenticate, controller.logout);
router.get("/me", authenticate, controller.me);

module.exports = router;
