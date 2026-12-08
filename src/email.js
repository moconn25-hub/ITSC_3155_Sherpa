const nodemailer = require("nodemailer");

async function sendSchoolEmailCode(
  { email, firstName, code, purpose = "verification" },
  env = process.env
) {
  const host = env.SMTP_HOST;
  const from = env.MAIL_FROM;
  const port = env.SMTP_PORT ? Number(env.SMTP_PORT) : 587;
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_HOST, SMTP_PORT, and MAIL_FROM must be configured.");
  }
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
    throw new Error("Configure both SMTP_USER and SMTP_PASSWORD, or neither.");
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: env.SMTP_SECURE === "true" || port === 465,
    ...(env.SMTP_USER
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
      : {})
  });
  const isSignIn = purpose === "sign-in";
  await transport.sendMail({
    from,
    to: email,
    subject: isSignIn
      ? "Your Sherpa course review sign-in code"
      : "Verify your Sherpa university email",
    text: `Hi ${firstName},\n\nYour Sherpa ${isSignIn ? "course review sign-in" : "university email verification"} code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.\n`
  });
}

module.exports = { sendSchoolEmailCode };
