import { env } from './config/env.js';
import { alertsConfigured, alertEmail, watchProcess } from './services/alerts.js';
import { connectDb } from './db.js';
import { checkEncryptionKey } from './services/keyCheck.js';
import { createApp } from './app.js';
import { warmUpVision } from './services/vision.js';
import { startJobs } from './services/jobs.js';
import { AuditEntry, CustodyRecord, DisposalRecord, backfillChain } from './models/index.js';

watchProcess();
await connectDb();
const key = await checkEncryptionKey();
if (!key.ok) {
  console.error(
    '\n[security] ENCRYPTION_KEY does not match the key this database was set up with.\n' +
      'Put back the original key (from your safe copy). The server will not start with a different key,\n' +
      'because hidden details and handover records would be unreadable.\n'
  );
  process.exit(1);
}
// Records written before tamper-evident hashing existed join the end of each chain.
for (const M of [CustodyRecord, DisposalRecord, AuditEntry]) {
  const n = await backfillChain(M);
  if (n) console.log(`[records] added ${n} older ${M.modelName} records to the hash chain`);
}
const app = createApp();
warmUpVision();
startJobs();
const server = app.listen(env.port, env.host, () => {
  if (env.isProd) console.log(alertsConfigured() ? `[alerts] errors are reported to ${alertEmail() || 'the alert webhook'}` : '[alerts] off: set ALERT_EMAIL (or ADMIN_EMAIL) with email set up, or ALERT_WEBHOOK_URL');
  console.log(`API listening on http://${env.host === '0.0.0.0' ? 'localhost' : env.host}:${env.port}`);
});
// Slow-client protection: drop connections that take too long to send their request.
server.headersTimeout = 30_000;
server.requestTimeout = 120_000;
