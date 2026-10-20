/**
 * Checks that AI image matching works on this machine.
 *   npm run vision:check
 * The first run downloads the CLIP model (~150 MB) from Hugging Face and caches it.
 */
import sharp from 'sharp';
import { analyzePhoto, cosine, textEmbedding, visionStatus } from '../services/vision.js';

const solid = (r, g, b) =>
  sharp({ create: { width: 320, height: 320, channels: 3, background: { r, g, b } } }).jpeg().toBuffer();

console.log('Loading the AI model. The first run downloads it, which can take a few minutes...');
const red = await analyzePhoto(await solid(200, 30, 40));
const status = visionStatus();
if (!red.clip) {
  console.log(`\nAI image matching is OFF (${status.clip}). ${status.error ?? ''}`);
  console.log('Matching still works using built-in colour and shape features.');
  process.exit(1);
}
const redText = await textEmbedding('a red square');
const blueText = await textEmbedding('a blue square');
const r = cosine(red.clip, redText);
const b = cosine(red.clip, blueText);
console.log(`\nAI image matching is ON (${status.model}).`);
console.log(`Red photo vs "a red square":  ${r.toFixed(3)}`);
console.log(`Red photo vs "a blue square": ${b.toFixed(3)}`);
console.log(r > b ? 'Check passed.' : 'Unexpected result: check the model.');
