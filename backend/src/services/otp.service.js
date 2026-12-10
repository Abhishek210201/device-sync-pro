const Otp = require("../models/Otp");
const AppError = require("../utils/AppError");
const { generateOtp, hmac, safeEqualHex } = require("../utils/secureHash");
const { sendOtpEmail } = require("./mailer");

const RESEND_SECONDS = 60;

/** Creates a new OTP for the address (replacing any previous one) and emails it. */
async function issueOtp(email, cfg) {
  const code = generateOtp();
  await Otp.deleteMany({ email });
  const record = await Otp.create({
    email,
    codeHash: hmac(code, cfg.otpHmacSecret),
    expiresAt: new Date(Date.now() + cfg.otpTtlMinutes * 60 * 1000),
  });

  try {
    await sendOtpEmail(email, code, cfg);
  } catch (err) {
    await Otp.deleteOne({ _id: record._id });
    throw err;
  }
  return { resendInSeconds: RESEND_SECONDS };
}

/** Verifies and consumes an OTP. Throws AppError on any failure. */
async function consumeOtp(email, code, { hmacSecret, maxAttempts }) {
  const record = await Otp.findOne({ email }).sort({ createdAt: -1 });

  if (!record) throw new AppError(400, "OTP_INVALID", "Invalid or expired code.");
  if (record.expiresAt <= new Date()) {
    await Otp.deleteMany({ email });
    throw new AppError(400, "OTP_EXPIRED", "This code expired. Request a new one.");
  }
  if (record.attempts >= maxAttempts) {
    await Otp.deleteMany({ email });
    throw new AppError(429, "OTP_LOCKED", "Too many wrong attempts. Request a new code.");
  }

  if (!safeEqualHex(record.codeHash, hmac(code, hmacSecret))) {
    await Otp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    throw new AppError(400, "OTP_INVALID", "Invalid or expired code.");
  }

  await Otp.deleteMany({ email });
}

module.exports = { issueOtp, consumeOtp };
