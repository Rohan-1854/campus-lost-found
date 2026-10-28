import 'dotenv/config';

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const isProd = process.env.NODE_ENV === 'production';

export const env = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT || 4000),
  // Where the API listens. On your own computer only the website (port 3000) needs to reach it,
  // so it stays private to the machine; cloud hosts need it on every interface.
  host: process.env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),
  // How many proxies sit in front of the API (used to find each visitor's real address for rate
  // limits). 1 locally (the website forwards to the API). On Render: 2 (Render + the website).
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  mongoUri: required('MONGO_URI', 'mongodb://127.0.0.1:27017/campus_lost_found'),
  jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-jwt-secret-change-me'),
  // 32-byte key, base64 encoded. Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  encryptionKey: required(
    'ENCRYPTION_KEY',
    isProd ? undefined : 'ZGV2LW9ubHktMzItYnl0ZS1rZXktY2hhbmdlLW1lISE='
  ),
  webOrigin: process.env.WEB_ORIGIN || 'http://localhost:3000',
  // Comma-separated list of allowed login email domains, e.g. "lpu.in,lpu.co.in"
  allowedEmailDomains: (process.env.ALLOWED_EMAIL_DOMAINS || '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean),
  // Single addresses allowed in addition to those domains (e.g. a security supervisor's own email).
  allowedEmails: [process.env.ADMIN_EMAIL || '', ...(process.env.ALLOWED_EMAILS || '').split(',')]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  // In development, the OTP is returned in the API response so you can log in without SMTP.
  // A public demo site can opt in with EXPOSE_DEV_OTP=true (never for real use: anyone could sign in as anyone).
  exposeDevOtp: isProd ? process.env.EXPOSE_DEV_OTP === 'true' : process.env.EXPOSE_DEV_OTP !== 'false',
  // Brevo's web API (HTTPS). Preferred: works on hosts that block email ports, such as Render's free plan.
  brevoApiKey: process.env.BREVO_API_KEY || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'Campus Lost & Found <no-reply@example.edu>',
  },
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  // Time zone the security offices' opening hours are written in
  campusTz: process.env.CAMPUS_TZ || 'Asia/Kolkata',
};

// Live site without a way to send email: nobody could sign in, so refuse to start with a clear message.
if (isProd && !env.exposeDevOtp && !env.brevoApiKey && !env.smtp.host) {
  throw new Error('Email is not set up: set BREVO_API_KEY and MAIL_FROM (or SMTP_* settings), see docs/LAUNCH.md. For a demo site only: EXPOSE_DEV_OTP=true.');
}
if (isProd && (env.brevoApiKey || env.smtp.host) && !process.env.MAIL_FROM) {
  throw new Error('Set MAIL_FROM to the sender you verified in Brevo, e.g. "Campus Lost & Found <lostfound@yourdomain>".');
}

if (isProd && env.exposeDevOtp) {
  console.warn('[security] EXPOSE_DEV_OTP=true in production: sign-in codes are shown on screen. Use this only for a demo site.');
}

if (isProd && env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production');
}

if (Buffer.from(env.encryptionKey, 'base64').length !== 32) {
  throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded');
}
