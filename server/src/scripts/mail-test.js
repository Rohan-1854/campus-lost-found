/**
 * Checks the email settings and sends one test email.
 *   npm run mail:test -- you@lpu.in
 */
import { env } from '../config/env.js';
import { sendMail, verifyMail } from '../services/mail.js';

const to = process.argv[2];
if (!to) {
  console.error('Give the address to send to: npm run mail:test -- you@lpu.in');
  process.exit(1);
}
if (!env.brevoApiKey && !env.smtp.host) {
  console.error('Email is not set up. Put BREVO_API_KEY and MAIL_FROM in server/.env (see docs/LAUNCH.md).');
  process.exit(1);
}
const check = await verifyMail();
if (!check.ok) {
  console.error(`The mail service refused the settings: ${check.error}`);
  process.exit(1);
}
await sendMail({ to, subject: 'Test email from Campus Lost & Found', text: 'Email is working.\nIf this landed in spam, mark it as not spam.' });
console.log(`Sent to ${to} from ${env.smtp.from}. Check the inbox and the spam folder.`);
