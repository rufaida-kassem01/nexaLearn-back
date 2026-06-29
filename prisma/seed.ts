import { PrismaClient, RoleName } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const rolesData: { name: RoleName; description: string }[] = [
    { name: RoleName.STUDENT, description: 'Course learner' },
    { name: RoleName.INSTRUCTOR, description: 'Course author / teacher' },
    { name: RoleName.ADMIN, description: 'Platform administrator' },
  ];
  const roles: Record<string, string> = {};
  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: { name: r.name, description: r.description },
    });
    roles[r.name] = role.id;
  }

  const passwordHash = await argon2.hash('Test1234!');

  const studentUser = await prisma.user.upsert({
    where: { email: 'student@test.com' },
    update: {},
    create: {
      username: 'student_test',
      email: 'student@test.com',
      passwordHash,
      firstName: 'Test',
      lastName: 'Student',
      isVerified: true,
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: studentUser.id, roleId: roles[RoleName.STUDENT] } },
    update: {},
    create: { userId: studentUser.id, roleId: roles[RoleName.STUDENT] },
  });

  const instructorUser = await prisma.user.upsert({
    where: { email: 'educator@test.com' },
    update: {},
    create: {
      username: 'educator_test',
      email: 'educator@test.com',
      passwordHash,
      firstName: 'Test',
      lastName: 'Educator',
      isVerified: true,
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: instructorUser.id, roleId: roles[RoleName.INSTRUCTOR] } },
    update: {},
    create: { userId: instructorUser.id, roleId: roles[RoleName.INSTRUCTOR] },
  });

  console.log('Seeded: roles, student@test.com, educator@test.com');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
