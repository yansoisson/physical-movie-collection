import { readFileSync, writeFileSync } from 'node:fs';
const rulesPath = new URL('../firestore.rules', import.meta.url);
const ownerPath = new URL('../functions/owner.json', import.meta.url);
const current = JSON.parse(readFileSync(ownerPath, 'utf8')).uid;
const rules = readFileSync(rulesPath, 'utf8');
if (!rules.includes("request.auth.uid == '" + current + "'"))
  throw new Error('Owner mismatch in Firestore rules and Functions.');
const uid = process.argv[2];
if (uid === '--list') {
  console.log(current);
} else if (
  process.argv.length === 4 &&
  process.argv[3] === '--replace' &&
  /^[a-zA-Z0-9_-]{6,128}$/.test(uid)
) {
  writeFileSync(
    rulesPath,
    rules.replace("request.auth.uid == '" + current + "'", "request.auth.uid == '" + uid + "'"),
  );
  writeFileSync(ownerPath, JSON.stringify({ uid }, null, 2) + '\n');
  console.log(
    'Replaced the single owner locally. Deploy both functions and rules together. Use Settings for guest access.',
  );
} else {
  console.error(
    'Use pnpm claim --list or pnpm claim <uid> --replace for a new instance. Invite guests through Settings.',
  );
  process.exitCode = 1;
}
