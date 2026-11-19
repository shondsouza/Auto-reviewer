// Manage who may open /admin. The list lives in the database (the `admins` collection).
//   npm run admin -- list
//   npm run admin -- add someone@example.com
//   npm run admin -- remove someone@example.com
// Uses MONGODB_URI from server/.env, so point that at the database you mean to change.
import { env } from '../src/config/env.js';
import { addAdmin, connectDb, disconnectDb, listAdmins, removeAdmin } from '../src/store/index.js';

const [command, email] = process.argv.slice(2);
const usage = 'usage: npm run admin -- list | add <email> | remove <email>';
const looksLikeEmail = (v) => typeof v === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

if (
  !['list', 'add', 'remove'].includes(command) ||
  (command !== 'list' && !looksLikeEmail(email))
) {
  console.error(usage);
  process.exit(1);
}

await connectDb(env.MONGODB_URI);
try {
  if (command === 'add') {
    await addAdmin(email);
    console.log('added');
  } else if (command === 'remove') {
    console.log((await removeAdmin(email)) ? 'removed' : 'not on the list');
  }
  const admins = await listAdmins();
  console.log(admins.length ? `admins: ${admins.join(', ')}` : 'admins: (none)');
} finally {
  await disconnectDb();
}
