// Creates the first super admin, or promotes an existing user.
//
//   npm run seed:superadmin -- --email admin@example.com --password "..." [--name "Jane Doe"]
//
// The password can also come from SUPERADMIN_PASSWORD so it stays out of shell history.
// For an existing user the password is ignored: they're promoted and re-activated.
import { parseArgs } from 'node:util';
import config from '../src/config/index.js';
import { connectDB, disconnectDB } from '../src/lib/db.js';
import { seedSuperAdmin } from '../src/services/admin.service.js';
import { seedSuperAdminSchema } from '../src/validators/admin.schemas.js';

function fail(message) {
  console.error(`Error: ${message}`);
  console.error(
    'Usage: npm run seed:superadmin -- --email <email> [--password <password>] [--name <name>]',
  );
  process.exit(1);
}

let args;
try {
  ({ values: args } = parseArgs({
    options: {
      email: { type: 'string' },
      password: { type: 'string' },
      name: { type: 'string' },
    },
  }));
} catch (err) {
  fail(err.message);
}

const parsed = seedSuperAdminSchema.safeParse({
  email: args.email ?? '',
  password: args.password ?? process.env.SUPERADMIN_PASSWORD,
  name: args.name,
});
if (!parsed.success) {
  fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
}

try {
  await connectDB();
  const { user, created } = await seedSuperAdmin(parsed.data);
  console.log(
    created
      ? `Created super admin ${user.email} (${user._id})`
      : `Promoted existing user ${user.email} (${user._id}) to super admin` +
          (parsed.data.password ? ' (password left unchanged)' : ''),
  );
} catch (err) {
  console.error(`Error: ${err.message}`);
  if (!config.isProduction && !err.statusCode) console.error(err);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
