import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

let transporter = null;

function getTransporter() {
  if (!env.smtpConfigured) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      requireTLS: !env.SMTP_SECURE,
      tls: {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
      },
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_APP_PASSWORD,
      },
    });
  }
  return transporter;
}

async function sendMailWithRetry({ to, subject, text, html }, maxAttempts = 2) {
  const mailer = getTransporter();
  if (!mailer) {
    logger.warn('SMTP not configured; email delivery skipped', {
      subject,
      recipientDomain: String(to).split('@')[1] || 'unknown',
    });
    return { delivered: false, reason: 'smtp_not_configured' };
  }

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const info = await mailer.sendMail({
        from: env.SMTP_FROM,
        to,
        subject,
        text,
        html,
      });
      logger.info('Email sent via SMTP', { messageId: info.messageId, subject });
      return { delivered: true, messageId: info.messageId };
    } catch (err) {
      lastError = err;
      logger.error('SMTP send failed', { attempt, subject, error: err.message });
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  return { delivered: false, reason: 'smtp_delivery_failed', error: lastError?.message };
}

export async function sendVerificationEmail({ to, name, verificationToken }) {
  const verifyUrl = `${env.APP_ORIGIN}/verify-email?token=${encodeURIComponent(verificationToken)}`;
  const subject = 'Verify your NEXUS account';
  const text = [
    `Hello ${name},`,
    '',
    'Complete email verification for your NEXUS account using the link below:',
    verifyUrl,
    '',
    'After verifying your email, you must complete mandatory TOTP authenticator enrollment before your account becomes active.',
    'This link expires in 24 hours.',
    '',
    'If you did not request this account, ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#050B12; color:#F5F7FA; padding:24px; border-radius:8px;">
      <h2 style="color:#FF9800; margin-top:0;">NEXUS — Verify Your Email</h2>
      <p>Hello ${escapeHtml(name)},</p>
      <p>Click the button below to verify your email address. Mandatory TOTP authenticator enrollment is required before account activation.</p>
      <p style="margin:24px 0;">
        <a href="${verifyUrl}" style="background:#FF9800; color:#050B12; text-decoration:none; padding:10px 18px; border-radius:6px; font-weight:600;">Verify Email Address</a>
      </p>
      <p style="color:#AAB4C0; font-size:12px;">This link expires in 24 hours. If you did not sign up for NEXUS, you can ignore this message.</p>
    </div>
  `;

  return sendMailWithRetry({ to, subject, text, html });
}

export async function sendSecurityAlertEmail({ to, name, eventTitle, eventDetails }) {
  const subject = `NEXUS Security Notice: ${eventTitle}`;
  const text = [
    `Hello ${name},`,
    '',
    `Security event: ${eventTitle}`,
    eventDetails,
    '',
    `Timestamp: ${new Date().toISOString()}`,
    'If this activity was not authorized by you, revoke active sessions immediately and contact your organization owner.',
  ].join('\n');

  return sendMailWithRetry({ to, subject, text });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
