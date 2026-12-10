const { z } = require("zod");

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: "Enter a valid email address" }));

const sendOtpSchema = z.object({ email });

const verifyOtpSchema = z.object({
  email,
  otp: z.string().regex(/^\d{6}$/, "Code must be 6 digits"),
  deviceId: z
    .string()
    .trim()
    .min(8)
    .max(64)
    .regex(/^[A-Za-z0-9-]+$/, "Invalid deviceId"),
  deviceName: z.string().trim().max(60).optional(),
});

module.exports = { sendOtpSchema, verifyOtpSchema };
