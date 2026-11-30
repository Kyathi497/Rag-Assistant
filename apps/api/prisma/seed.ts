// Dev seed: two departments and one user per role.
// Run with: npx prisma db seed   (safe to run more than once)
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

// Dev-only password shared by all seed users. Never use these in production.
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

async function main() {
  const [hr, engineering] = await Promise.all(
    ['HR', 'Engineering'].map((name) =>
      prisma.department.upsert({ where: { name }, update: {}, create: { name } }),
    ),
  );

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);
  const users = [
    { email: 'admin@example.com', name: 'Admin User', role: Role.ADMIN, departmentId: null },
    { email: 'editor@example.com', name: 'HR Editor', role: Role.EDITOR, departmentId: hr.id },
    { email: 'viewer@example.com', name: 'Eng Viewer', role: Role.VIEWER, departmentId: engineering.id },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, departmentId: u.departmentId },
      create: { ...u, passwordHash },
    });
  }

  console.log(`Seeded departments HR, Engineering and users:`);
  for (const u of users) console.log(`  ${u.role.padEnd(6)} ${u.email}`);
  console.log(`Password for all seed users: ${SEED_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
