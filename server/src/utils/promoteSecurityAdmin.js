import { connectDB, disconnectDB } from '../config/db.js';
import env from '../config/env.js';
import User from '../models/User.js';

async function main() {
  const targetEmail = (process.argv[2] || '').trim().toLowerCase();
  if (!targetEmail) {
    console.error('Usage: node src/utils/promoteSecurityAdmin.js <user-email>');
    process.exit(1);
  }

  await connectDB(env.mongoUri);
  const user = await User.findOneAndUpdate(
    { email: targetEmail },
    { $set: { securityRole: 'security_admin', accountStatus: 'active' } },
    { new: true }
  );

  if (!user) {
    console.error(`No user found with email: ${targetEmail}`);
    await disconnectDB();
    process.exit(1);
  }

  console.info(`Promoted ${user.email} (${user.username}) to security_admin.`);
  await disconnectDB();
}

main().catch(async (err) => {
  console.error('Failed to promote security admin:', err?.message || err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
