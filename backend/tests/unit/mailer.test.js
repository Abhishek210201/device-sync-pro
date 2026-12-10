const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderOtpEmail } = require("../../src/services/mailer");

const base = { code: "339356", email: "alice@example.com", expiresMinutes: 5, requestedAt: new Date("2026-12-10T06:52:00Z") };

test("fills the code, expiry, email and time into both versions", () => {
  const mail = renderOtpEmail(base);
  for (const body of [mail.html, mail.text]) {
    assert.ok(body.includes("339356"));
    assert.ok(body.includes("5 minutes"));
    assert.ok(body.includes("alice@example.com"));
    assert.ok(body.includes("10 Dec 2026"));
    assert.ok(body.includes("IST"));
  }
});

test("request time uses the configured time zone", () => {
  const utc = renderOtpEmail({ ...base, timeZone: "UTC" });
  assert.ok(utc.text.includes("UTC") && !utc.text.includes("IST"));
});

test("no placeholder is left unfilled", () => {
  const mail = renderOtpEmail(base);
  assert.equal(/\{\{\w+\}\}/.test(mail.html), false);
  assert.equal(/\{\{\w+\}\}/.test(mail.text), false);
});

test("the code is kept out of the subject and the inbox preview", () => {
  const mail = renderOtpEmail(base);
  assert.equal(mail.subject.includes("339356"), false);
  assert.equal(mail.html.includes("Use 339356"), false);
});

test("HTML values are escaped, plain text is not", () => {
  const mail = renderOtpEmail({ ...base, email: "<b>x</b>@example.com" });
  assert.equal(mail.html.includes("<b>x</b>"), false);
  assert.ok(mail.html.includes("&lt;b&gt;x&lt;/b&gt;@example.com"));
  assert.ok(mail.text.includes("<b>x</b>@example.com"));
});

test("the template has no name, support or privacy placeholders", () => {
  const mail = renderOtpEmail(base);
  assert.equal(/Hi |support|privacy/i.test(mail.html), false);
});
