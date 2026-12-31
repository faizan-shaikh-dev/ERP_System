import { config } from '../config.js';

export function isEmailOtpConfigured() {
  return Boolean(
    config.smtp.host &&
    config.smtp.user &&
    config.smtp.pass &&
    config.smtp.from,
  );
}

export async function sendPasswordResetOtpEmail({ to, username, otp, expiresMinutes = 10 }) {
  if (!isEmailOtpConfigured()) {
    throw new Error('SMTP is not configured');
  }

  const nodemailer = await import('nodemailer');
  const transporter = nodemailer.default.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });

  await transporter.sendMail({
    from: config.smtp.from,
    to,
    subject: 'Madhukar Aqua ERP — Password Reset OTP',
    text: [
      `Hello ${username},`,
      '',
      `Your password reset OTP is: ${otp}`,
      `This OTP expires in ${expiresMinutes} minutes and can be used only once.`,
      '',
      'If you did not request this reset, ignore this email and check your account security.',
    ].join('\n'),
  });
}
