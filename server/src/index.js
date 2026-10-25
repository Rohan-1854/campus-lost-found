import { env } from './config/env.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { warmUpVision } from './services/vision.js';
import { startJobs } from './services/jobs.js';
import { AuditEntry, CustodyRecord, DisposalRecord, backfillChain } from './models/index.js';

await connectDb();
// Records written before tamper-evident hashing existed join the end of each chain.
for (const M of [CustodyRecord, DisposalRecord, AuditEntry]) {
  const n = await backfillChain(M);
  if (n) console.log(`[records] added ${n} older ${M.modelName} records to the hash chain`);
}
const app = createApp();
warmUpVision();
startJobs();
const server = app.listen(env.port, env.host, () => {
  console.log(`API listening on http://${env.host === '0.0.0.0' ? 'localhost' : env.host}:${env.port}`);
});
// Slow-client protection: drop connections that take too long to send their request.
server.headersTimeout = 30_000;
server.requestTimeout = 120_000;
