/**
 * Prints fresh random keys for the live site.   npm run keys
 * Copy them into a password manager BEFORE pasting them into Render or GitHub.
 */
import crypto from 'node:crypto';

const b64 = (n) => crypto.randomBytes(n).toString('base64');
console.log(`
Save these three in a password manager now. They are shown once and never stored here.

ENCRYPTION_KEY=${b64(32)}
  Locks the hidden item details and handover records. If it is lost, those can never be read again.
  Paste into Render (campus-lf-api > Environment). Never change it after launch.

JWT_SECRET=${b64(48)}
  Signs people's sessions. Changing it only signs everyone out.

BACKUP_KEY=${b64(32)}
  Locks the daily backups. Paste into GitHub (Settings > Secrets > Actions). Without it, backups can't be opened.
`);
