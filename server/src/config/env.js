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
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean),
  // In development, the OTP is returned in the API response so you can log in without SMTP.
  // A public demo site can opt in with EXPOSE_DEV_OTP=true (never for real use: anyone could sign in as anyone).
  exposeDevOtp: isProd ? process.env.EXPOSE_DEV_OTP === 'true' : process.env.EXPOSE_DEV_OTP !== 'false',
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

if (isProd && env.exposeDevOtp) {
  console.warn('[security] EXPOSE_DEV_OTP=true in production: sign-in codes are shown on screen. Use this only for a demo site.');
}

if (Buffer.from(env.encryptionKey, 'base64').length !== 32) {
  throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded');
}
