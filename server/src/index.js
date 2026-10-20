import { env } from './config/env.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { warmUpVision } from './services/vision.js';
import { startJobs } from './services/jobs.js';

await connectDb();
const app = createApp();
warmUpVision();
startJobs();
app.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
