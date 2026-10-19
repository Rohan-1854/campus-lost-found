import { env } from './config/env.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';

await connectDb();
const app = createApp();
app.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
