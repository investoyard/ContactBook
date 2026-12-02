// Admin reset: sets a temporary password for an account (owner or assistant) and prints it.
// The app makes the user choose a new password right after logging in with it,
// and every device that was logged in is signed out.
//
//   npm --prefix api run reset-password -- 9876543210
//
// Only run this after you have confirmed (e.g. by phone) that the person really owns the account.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db.js';

const normMobile = (m) => String(m || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
const mobile = normMobile(process.argv[2]);
if (!/^[6-9]\d{9}$/.test(mobile)) {
  console.error('Usage: npm --prefix api run reset-password -- <10-digit mobile>');
  process.exit(1);
}

const user = await prisma.user.findUnique({ where: { mobile }, include: { owner: { select: { name: true } } } });
if (!user) {
  console.error(`No account with mobile ${mobile}.`);
  await prisma.$disconnect();
  process.exit(1);
}

const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
const temp = Array.from(crypto.randomBytes(8), (b) => chars[b % chars.length]).join('');
await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(temp, 11), mustChangePassword: true } });
await prisma.$disconnect();

console.log('');
console.log(`  Account : ${user.name} (${mobile}) - ${user.ownerId ? `assistant in ${user.owner?.name}'s book` : 'owner'}`);
console.log(`  Temporary password : ${temp}`);
console.log('');
console.log('  Tell the user this password privately. After logging in, the app asks them to choose a new one.');
console.log('  All their devices have been logged out.');
