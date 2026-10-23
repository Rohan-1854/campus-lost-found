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
app.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
