// Forwards GitHub webhooks from your smee.io channel to the local server.
// Run via `npm run smee` (loads .env with Node's --env-file).
import { spawn } from 'node:child_process';

const { WEBHOOK_PROXY_URL, PORT = '3000' } = process.env;
if (!WEBHOOK_PROXY_URL) {
  console.error(
    'WEBHOOK_PROXY_URL is not set. Create a channel at https://smee.io and add it to server/.env',
  );
  process.exit(1);
}

const child = spawn(
  'npx',
  ['smee', '--url', WEBHOOK_PROXY_URL, '--path', '/webhooks/github', '--port', PORT],
  { stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 0));
