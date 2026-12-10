const fs = require("fs");
const path = require("path");
const AppError = require("../utils/AppError");

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const TEMPLATE_DIR = path.join(__dirname, "../templates");
const htmlTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, "otp.html"), "utf8");
const textTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, "otp.txt"), "utf8");
// Printed once at startup, so you can confirm the designed template is the one running.
console.log("OTP email template loaded: designed v2 (templates/otp.html)");

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

/** Replaces {{name}} placeholders. A missing value is a programming error, so it throws. */
function fill(template, values, { escape }) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      throw new Error(`Missing email value: ${key}`);
    }
    return escape ? escapeHtml(values[key]) : String(values[key]);
  });
}

// Formatted in the configured zone (EMAIL_TIMEZONE), so the server's own time zone never leaks in.
const formatRequestTime = (date, timeZone) =>
  date.toLocaleString("en-IN", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

/**
 * Builds the OTP email. The code is kept out of the subject and the inbox preview,
 * because those can be seen on a lock screen.
 */
function renderOtpEmail({ code, email, expiresMinutes, requestedAt = new Date(), timeZone = "Asia/Kolkata" }) {
  const values = {
    code,
    email,
    expiresMinutes,
    requestTime: formatRequestTime(requestedAt, timeZone),
  };
  return {
    subject: "Your Device Sync Pro sign-in code",
    html: fill(htmlTemplate, values, { escape: true }),
    text: fill(textTemplate, values, { escape: false }),
  };
}

/**
 * Sends the OTP. "console" prints it in the terminal (development only).
 * "brevo" uses Brevo's transactional email API, which has a free tier (300 emails/day).
 */
async function sendOtpEmail(to, code, cfg) {
  if (cfg.otpDelivery === "console") {
    console.log(`[DEV ONLY] OTP for ${to}: ${code}`);
    return;
  }

  const email = renderOtpEmail({
    code,
    email: to,
    expiresMinutes: cfg.otpTtlMinutes,
    timeZone: cfg.emailTimeZone,
  });

  let res;
  try {
    res = await fetch(BREVO_URL, {
      method: "POST",
      headers: { "api-key": cfg.brevoApiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: cfg.mailFromName, email: cfg.mailFromEmail },
        to: [{ email: to }],
        subject: email.subject,
        htmlContent: email.html,
        textContent: email.text,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new AppError(502, "OTP_DELIVERY_FAILED", "Could not send the code right now. Please try again.");
  }
  if (!res.ok) {
    console.error("Brevo rejected OTP email:", res.status, await res.text().catch(() => ""));
    throw new AppError(502, "OTP_DELIVERY_FAILED", "Could not send the code right now. Please try again.");
  }
}

module.exports = { sendOtpEmail, renderOtpEmail };
