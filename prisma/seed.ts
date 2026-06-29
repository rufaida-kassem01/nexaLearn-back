import { PrismaClient, RoleName, CourseLevel, LessonContentType, QuestionType } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  // ─── ROLES ────────────────────────────────────────────────────────────────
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

  // ─── EXISTING SEED USERS ─────────────────────────────────────────────────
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

  const educatorUser = await prisma.user.upsert({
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
    where: { userId_roleId: { userId: educatorUser.id, roleId: roles[RoleName.INSTRUCTOR] } },
    update: {},
    create: { userId: educatorUser.id, roleId: roles[RoleName.INSTRUCTOR] },
  });

  // Create InstructorProfile for the existing educator
  const educatorProfile = await prisma.instructorProfile.upsert({
    where: { userId: educatorUser.id },
    update: { displayName: 'Test Educator' },
    create: {
      userId: educatorUser.id,
      displayName: 'Test Educator',
      bio: 'Experienced educator passionate about teaching version control and development fundamentals.',
      isPublic: true,
    },
  });

  // ─── ADMIN USER ────────────────────────────────────────────────────────────
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@test.com' },
    update: {},
    create: {
      username: 'admin_test',
      email: 'admin@test.com',
      passwordHash,
      firstName: 'Platform',
      lastName: 'Admin',
      isVerified: true,
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: adminUser.id, roleId: roles[RoleName.ADMIN] } },
    update: {},
    create: { userId: adminUser.id, roleId: roles[RoleName.ADMIN] },
  });

  // ─── ADDITIONAL STUDENT USERS ─────────────────────────────────────────────
  const extraStudentDefs = [
    { username: 'alice_wonder', email: 'alice@test.com', firstName: 'Alice', lastName: 'Wonder' },
    { username: 'bob_builder', email: 'bob@test.com', firstName: 'Bob', lastName: 'Builder' },
  ];
  for (const def of extraStudentDefs) {
    const u = await prisma.user.upsert({
      where: { email: def.email },
      update: {},
      create: {
        username: def.username,
        email: def.email,
        passwordHash,
        firstName: def.firstName,
        lastName: def.lastName,
        isVerified: true,
      },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: u.id, roleId: roles[RoleName.STUDENT] } },
      update: {},
      create: { userId: u.id, roleId: roles[RoleName.STUDENT] },
    });
  }

  // ─── 4 NEW INSTRUCTORS ────────────────────────────────────────────────────
  interface InstructorDef {
    username: string;
    email: string;
    firstName: string;
    lastName: string;
    displayName: string;
    bio: string;
  }

  const instructorDefs: InstructorDef[] = [
    {
      username: 'sarah_chen',
      email: 'sarah.chen@example.com',
      firstName: 'Sarah',
      lastName: 'Chen',
      displayName: 'Sarah Chen',
      bio: 'Senior full-stack engineer with 12+ years of experience at top tech companies. Passionate about TypeScript, React, and teaching others to build production-grade applications.',
    },
    {
      username: 'marcus_johnson',
      email: 'marcus.johnson@example.com',
      firstName: 'Marcus',
      lastName: 'Johnson',
      displayName: 'Marcus Johnson',
      bio: 'AI researcher turned educator. Former ML engineer at Google Brain, now teaching thousands of students how to build and deploy machine learning systems in production.',
    },
    {
      username: 'priya_patel',
      email: 'priya.patel@example.com',
      firstName: 'Priya',
      lastName: 'Patel',
      displayName: 'Priya Patel',
      bio: 'Mobile architect and DevOps practitioner. Built apps used by millions at Uber and Spotify. Teaches iOS, Flutter, and cloud infrastructure.',
    },
    {
      username: 'alex_rivera',
      email: 'alex.rivera@example.com',
      firstName: 'Alex',
      lastName: 'Rivera',
      displayName: 'Alex Rivera',
      bio: 'Cybersecurity professional and UI/UX design advocate. Led security teams at Fortune 500 companies and now helps developers build secure, beautiful applications.',
    },
  ];

  const instructorProfiles: { userId: string; profileId: bigint }[] = [];

  for (const def of instructorDefs) {
    const user = await prisma.user.upsert({
      where: { email: def.email },
      update: {},
      create: {
        username: def.username,
        email: def.email,
        passwordHash,
        firstName: def.firstName,
        lastName: def.lastName,
        isVerified: true,
      },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roles[RoleName.INSTRUCTOR] } },
      update: {},
      create: { userId: user.id, roleId: roles[RoleName.INSTRUCTOR] },
    });
    const profile = await prisma.instructorProfile.upsert({
      where: { userId: user.id },
      update: { displayName: def.displayName, bio: def.bio },
      create: {
        userId: user.id,
        displayName: def.displayName,
        bio: def.bio,
        isPublic: true,
      },
    });
    instructorProfiles.push({ userId: user.id, profileId: profile.id });
  }

  // Map: instructorProfiles[0] = Sarah Chen, [1] = Marcus Johnson, [2] = Priya Patel, [3] = Alex Rivera
  // educatorProfile.id is also available (for Learning Git course)
  const [sarah, marcus, priya, alex] = instructorProfiles;

  // ─── SEARCH CATEGORIES ────────────────────────────────────────────────────
  interface CategoryDef {
    name: string;
    slug: string;
    description: string;
    orderIndex: number;
  }

  const categoryDefs: CategoryDef[] = [
    { name: 'Web Development', slug: 'web-development', description: 'Build modern websites and web applications with frameworks like React, Node.js, and more.', orderIndex: 1 },
    { name: 'Data Science & ML', slug: 'data-science-ml', description: 'Master data analysis, machine learning, and artificial intelligence with Python and popular frameworks.', orderIndex: 2 },
    { name: 'Mobile Development', slug: 'mobile-development', description: 'Create iOS and Android apps using Swift, Flutter, Kotlin, and cross-platform tools.', orderIndex: 3 },
    { name: 'DevOps & Cloud', slug: 'devops-cloud', description: 'Learn CI/CD, containerization, cloud services, and infrastructure as code.', orderIndex: 4 },
    { name: 'Cybersecurity', slug: 'cybersecurity', description: 'Protect systems and networks from digital attacks with ethical hacking and security best practices.', orderIndex: 5 },
    { name: 'UI/UX Design', slug: 'ui-ux-design', description: 'Design beautiful, user-centered interfaces with Figma, prototyping, and design thinking.', orderIndex: 6 },
    { name: 'Business & Finance', slug: 'business-finance', description: 'Learn financial modeling, valuation, investing, and business strategy.', orderIndex: 7 },
    { name: 'Game Development', slug: 'game-development', description: 'Create games with Unity, Unreal Engine, and modern game development frameworks.', orderIndex: 8 },
  ];

  const categoryMap = new Map<string, bigint>();
  for (const def of categoryDefs) {
    const existing = await prisma.searchCategory.findUnique({ where: { slug: def.slug } });
    if (existing) {
      categoryMap.set(def.slug, existing.id);
    } else {
      const created = await prisma.searchCategory.create({ data: def });
      categoryMap.set(def.slug, created.id);
    }
  }
  // Also check for categories that may already exist
  for (const [slug, id] of categoryMap) {
    console.log(`  Category "${slug}": id=${id}`);
  }

  // ─── HELPER: course creator ──────────────────────────────────────────────
  interface CourseDef {
    title: string;
    subtitle: string;
    description: string;
    instructorProfileId: bigint;
    categorySlug: string;
    level: CourseLevel;
    isFree: boolean;
    basePriceCents: number;
    thumbnailText: string;
    modules: ModuleDef[];
  }

  interface ModuleDef {
    title: string;
    description: string;
    orderIndex: number;
    lessons: LessonDef[];
  }

  interface LessonDef {
    title: string;
    contentType: LessonContentType;
    durationSecs: number | null;
    orderIndex: number;
    isPreview: boolean;
    isPublished: boolean;
  }

  async function createCourseWithContent(def: CourseDef) {
    const categoryId = categoryMap.get(def.categorySlug) ?? null;
    const course = await prisma.course.create({
      data: {
        instructorId: def.instructorProfileId,
        categoryId,
        title: def.title,
        subtitle: def.subtitle,
        description: def.description,
        language: 'en',
        level: def.level,
        status: 'PUBLISHED',
        isFree: def.isFree,
        basePrice: def.basePriceCents / 100,
        ratingAvg: 0,
        totalEnrollments: 0,
        thumbnailUrl: `https://placehold.co/800x450?text=${encodeURIComponent(def.thumbnailText)}`,
        version: 1,
      },
    });

    // CoursePrice
    await prisma.coursePrice.upsert({
      where: { courseId: course.id },
      update: { amount: def.basePriceCents, currency: 'usd', isFree: def.isFree },
      create: { courseId: course.id, amount: def.basePriceCents, currency: 'usd', isFree: def.isFree },
    });

    // Modules + Lessons
    for (const modDef of def.modules) {
      const mod = await prisma.module.create({
        data: {
          courseId: course.id,
          title: modDef.title,
          description: modDef.description,
          orderIndex: modDef.orderIndex,
          isPublished: true,
        },
      });
      for (const lesDef of modDef.lessons) {
        await prisma.lesson.create({
          data: {
            moduleId: mod.id,
            title: lesDef.title,
            contentType: lesDef.contentType,
            contentUrl: lesDef.contentType === 'VIDEO'
              ? `https://example.com/videos/${def.thumbnailText.toLowerCase().replace(/\s+/g, '-')}/${modDef.orderIndex}-${lesDef.orderIndex}.mp4`
              : `https://example.com/articles/${def.thumbnailText.toLowerCase().replace(/\s+/g, '-')}/${modDef.orderIndex}-${lesDef.orderIndex}.md`,
            durationSecs: lesDef.durationSecs,
            orderIndex: lesDef.orderIndex,
            isPreview: lesDef.isPreview,
            isPublished: lesDef.isPublished,
          },
        });
      }
    }

    // CourseSearchIndex
    const instructorDisplayName = def.instructorProfileId === educatorProfile.id
      ? 'Test Educator'
      : def.instructorProfileId === sarah.profileId
        ? 'Sarah Chen'
        : def.instructorProfileId === marcus.profileId
          ? 'Marcus Johnson'
          : def.instructorProfileId === priya.profileId
            ? 'Priya Patel'
            : 'Alex Rivera';

    const categoryName = categoryDefs.find(c => c.slug === def.categorySlug)?.name ?? null;
    await prisma.courseSearchIndex.upsert({
      where: { courseId: course.id },
      update: {
        title: def.title,
        description: def.description,
        instructorId: def.instructorProfileId,
        instructorName: instructorDisplayName,
        categoryId,
        categoryName,
        language: 'en',
        level: def.level,
        priceInCents: def.basePriceCents,
        enrollmentCount: 0,
        status: 'PUBLISHED',
        isDeleted: false,
        isActive: true,
        thumbnailUrl: `https://placehold.co/800x450?text=${encodeURIComponent(def.thumbnailText)}`,
      },
      create: {
        courseId: course.id,
        title: def.title,
        description: def.description,
        instructorId: def.instructorProfileId,
        instructorName: instructorDisplayName,
        categoryId,
        categoryName,
        language: 'en',
        level: def.level,
        priceInCents: def.basePriceCents,
        enrollmentCount: 0,
        status: 'PUBLISHED',
        isDeleted: false,
        isActive: true,
        thumbnailUrl: `https://placehold.co/800x450?text=${encodeURIComponent(def.thumbnailText)}`,
      },
    });

    return course;
  }

  // ─── COURSE 0: "Learning Git" (existing, educator) ────────────────────────
  const learningGit = await prisma.course.findFirst({ where: { title: 'Learning Git' } });
  if (!learningGit) {
    const gitCourse = await createCourseWithContent({
      title: 'Learning Git',
      subtitle: 'Master version control from the ground up',
      description: 'A comprehensive introduction to Git version control. Learn how to track changes, collaborate with others, and manage your code effectively from the very beginning.',
      instructorProfileId: educatorProfile.id,
      categorySlug: 'web-development',
      level: 'BEGINNER',
      isFree: true,
      basePriceCents: 0,
      thumbnailText: 'Learning Git',
      modules: [
        {
          title: 'Git Basics',
          description: 'Get started with Git — understand what it is, set it up, and create your first repository.',
          orderIndex: 1,
          lessons: [
            { title: 'What is Git and Why Use It?', contentType: 'ARTICLE', durationSecs: 600, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Installing and Configuring Git', contentType: 'VIDEO', durationSecs: 900, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Your First Repository', contentType: 'ARTICLE', durationSecs: 720, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Working with Git',
          description: 'Learn the daily Git workflow — staging, committing, branching, and merging.',
          orderIndex: 2,
          lessons: [
            { title: 'Staging and Committing', contentType: 'ARTICLE', durationSecs: 840, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Branching Fundamentals', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Merging and Resolving Conflicts', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
      ],
    });
    console.log(`  Created course: "${gitCourse.title}" (id=${gitCourse.id})`);
  } else {
    console.log(`  Course "Learning Git" already exists (id=${learningGit.id})`);
  }

  // ─── COURSES 1-12 ─────────────────────────────────────────────────────────
  const courseDefs: CourseDef[] = [
    // ===== SARAH CHEN (Web Development) =====
    {
      title: 'The Complete Full-Stack Web Developer Bootcamp 2025',
      subtitle: 'React, Node, PostgreSQL, Docker — build production-ready web applications from scratch',
      description: 'Go from zero to production-ready full-stack developer. Master React 19, Node.js, TypeScript, PostgreSQL, Docker, and modern deployment. Build 5 complete real-world projects including a real-time chat app, an e-commerce platform, and a SaaS dashboard.',
      instructorProfileId: sarah.profileId,
      categorySlug: 'web-development',
      level: 'ALL_LEVELS',
      isFree: false,
      basePriceCents: 19999,
      thumbnailText: 'Full-Stack Web Dev 2025',
      modules: [
        {
          title: 'JavaScript & TypeScript Fundamentals',
          description: 'Modern JavaScript ES2025+ features and TypeScript from the ground up.',
          orderIndex: 1,
          lessons: [
            { title: 'Welcome & Course Overview', contentType: 'VIDEO', durationSecs: 600, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Modern JavaScript: Arrow Functions, Async/Await, and Modules', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'TypeScript: Types, Generics, and Advanced Patterns', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Setting Up Your Development Environment', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'ESLint, Prettier, and Code Quality Tools', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'React 19: Building Modern UIs',
          description: 'Deep dive into React 19 with Server Components, hooks, and state management.',
          orderIndex: 2,
          lessons: [
            { title: 'React Fundamentals: Components, Props, and JSX', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Hooks Deep Dive: useState, useEffect, useReducer, useMemo', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'React Server Components and Server Actions', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'State Management with Zustand and TanStack Query', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Routing with React Router v7', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
            { title: 'Building a Real-Time Dashboard Project', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 6, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Node.js & Express: Building the Backend',
          description: 'Create robust REST APIs and GraphQL servers with Node.js and Express.',
          orderIndex: 3,
          lessons: [
            { title: 'Node.js Runtime and Event Loop', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Express.js: Routes, Middleware, and Error Handling', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Authentication with JWT and OAuth 2.0', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'GraphQL with Apollo Server', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'WebSockets and Real-Time Features', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'PostgreSQL & Prisma ORM',
          description: 'Database design, migrations, and efficient queries with Prisma.',
          orderIndex: 4,
          lessons: [
            { title: 'Database Design Principles and Normalization', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Prisma Schema, Migrations, and Seed Data', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Complex Queries, Relations, and Pagination', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Raw SQL and Performance Optimization', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Docker, CI/CD & Deployment',
          description: 'Containerize your apps and deploy to production with confidence.',
          orderIndex: 5,
          lessons: [
            { title: 'Docker Fundamentals: Images, Containers, and Compose', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'CI/CD Pipelines with GitHub Actions', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Deploying to AWS with ECS and RDS', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Monitoring, Logging, and Error Tracking', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Capstone: Full SaaS Application',
          description: 'Bring it all together by building a complete SaaS platform.',
          orderIndex: 6,
          lessons: [
            { title: 'Project Architecture and Planning', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Building the Frontend with React and Tailwind', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'API Development and Integration', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Stripe Payments and Subscription Management', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Final Deployment and Presentation', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Advanced TypeScript & System Design for Senior Engineers',
      subtitle: 'Master advanced TypeScript patterns, distributed systems, and system design interviews',
      description: 'Level up from mid-level to senior engineer. This course covers advanced TypeScript type system features, generic patterns, and real-world system design. Prepare for FAANG-level interviews with hands-on architecture challenges.',
      instructorProfileId: sarah.profileId,
      categorySlug: 'web-development',
      level: 'ADVANCED',
      isFree: false,
      basePriceCents: 14999,
      thumbnailText: 'TypeScript System Design',
      modules: [
        {
          title: 'Advanced TypeScript Type System',
          description: 'Template literal types, conditional types, mapped types, and more.',
          orderIndex: 1,
          lessons: [
            { title: 'Conditional Types and infer Keyword', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Template Literal Types and Recursive Types', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Mapped Types and Key Remapping', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Type-Safe ORM with Generics', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Declaration Files and Module Augmentation', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Design Patterns in TypeScript',
          description: 'Implement classic GoF patterns with TypeScript type safety.',
          orderIndex: 2,
          lessons: [
            { title: 'Creational Patterns: Factory, Builder, Singleton', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Structural Patterns: Adapter, Decorator, Proxy', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Behavioral Patterns: Observer, Strategy, Command', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Domain-Driven Design with TypeScript', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Distributed Systems Fundamentals',
          description: 'Consistency, partitioning, consensus, and distributed data stores.',
          orderIndex: 3,
          lessons: [
            { title: 'CAP Theorem and PACELC', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Consistency Models: Strong, Eventual, Causal', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Raft Consensus Algorithm Deep Dive', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Distributed Caching with Redis', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Message Queues: Kafka vs RabbitMQ', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'System Design Interview Prep',
          description: 'Step-by-step architecture of large-scale systems.',
          orderIndex: 4,
          lessons: [
            { title: 'Designing URL Shortener (tinyurl)', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Designing WhatsApp/Chat System', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Designing YouTube/Netflix', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Designing Uber/Lyft', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Designing Amazon E-Commerce Platform', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },

    // ===== MARCUS JOHNSON (Data Science & ML / Business) =====
    {
      title: 'Machine Learning A-Z: From Zero to Production with Python',
      subtitle: 'Master ML fundamentals, scikit-learn, TensorFlow, and MLOps',
      description: 'The most comprehensive machine learning course on the market. Start with basic statistics and linear algebra, work through supervised and unsupervised learning, and finish by deploying models to production with Docker and cloud services.',
      instructorProfileId: marcus.profileId,
      categorySlug: 'data-science-ml',
      level: 'BEGINNER',
      isFree: false,
      basePriceCents: 18999,
      thumbnailText: 'ML A-Z Python',
      modules: [
        {
          title: 'Mathematics for Machine Learning',
          description: 'Linear algebra, calculus, probability, and statistics essentials.',
          orderIndex: 1,
          lessons: [
            { title: 'Linear Algebra: Vectors, Matrices, and Eigenvalues', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Calculus: Derivatives, Gradients, and Optimization', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Probability: Distributions, Bayes Theorem, and MLE', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Statistics: Hypothesis Testing and Confidence Intervals', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Python Data Science Stack',
          description: 'NumPy, Pandas, Matplotlib, and Seaborn for data analysis.',
          orderIndex: 2,
          lessons: [
            { title: 'NumPy: Array Operations and Broadcasting', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Pandas: DataFrames, GroupBy, and Merges', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Data Visualization with Matplotlib and Seaborn', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Exploratory Data Analysis Project', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Supervised Learning Algorithms',
          description: 'Regression, classification, tree-based methods, and ensemble learning.',
          orderIndex: 3,
          lessons: [
            { title: 'Linear and Polynomial Regression', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Logistic Regression and SVM', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Decision Trees and Random Forests', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Gradient Boosting: XGBoost, LightGBM, CatBoost', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Feature Engineering and Selection', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Unsupervised Learning & Dimensionality Reduction',
          description: 'Clustering, PCA, t-SNE, and anomaly detection.',
          orderIndex: 4,
          lessons: [
            { title: 'K-Means and Hierarchical Clustering', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'DBSCAN and Gaussian Mixture Models', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'PCA, t-SNE, and UMAP Visualization', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Anomaly Detection with Isolation Forest', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'MLOps: From Notebook to Production',
          description: 'Deploy, monitor, and scale ML models in production.',
          orderIndex: 5,
          lessons: [
            { title: 'ML Project Structure and Packaging', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Building ML APIs with FastAPI', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Dockerizing ML Models', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Model Monitoring and Drift Detection', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Deep Learning & LLMs: Build GPT-like Models from Scratch',
      subtitle: 'Neural networks, transformers, attention mechanisms, and large language models',
      description: 'Understand the mathematics and implementation behind modern deep learning. Build neural networks from scratch with PyTorch, implement the transformer architecture, and train your own GPT-like language model. Covers RLHF, fine-tuning, and deployment.',
      instructorProfileId: marcus.profileId,
      categorySlug: 'data-science-ml',
      level: 'ADVANCED',
      isFree: false,
      basePriceCents: 19999,
      thumbnailText: 'Deep Learning LLMs',
      modules: [
        {
          title: 'Neural Network Foundations',
          description: 'Backpropagation, activation functions, optimization, and regularization.',
          orderIndex: 1,
          lessons: [
            { title: 'Perceptron and Multi-Layer Networks', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Backpropagation and Gradient Descent', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Activation Functions: ReLU, GELU, Swish', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Regularization: Dropout, BatchNorm, Weight Decay', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Convolutional Neural Networks',
          description: 'Image processing with CNNs, transfer learning, and object detection.',
          orderIndex: 2,
          lessons: [
            { title: 'Convolution and Pooling Layers', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Popular Architectures: ResNet, EfficientNet', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Transfer Learning and Fine-Tuning', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Object Detection with YOLO', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Recurrent Networks and Sequence Models',
          description: 'RNNs, LSTMs, GRUs, and their limitations.',
          orderIndex: 3,
          lessons: [
            { title: 'RNNs and the Vanishing Gradient Problem', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'LSTM and GRU Architectures', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Sequence-to-Sequence with Attention', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Transformers and Attention Mechanisms',
          description: 'The architecture that powers modern AI — from Attention Is All You Need to GPT-4.',
          orderIndex: 4,
          lessons: [
            { title: 'Scaled Dot-Product and Multi-Head Attention', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Transformer Encoder-Decoder Architecture', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Positional Encodings and RoPE', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Mini-GPT from Scratch in PyTorch', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Large Language Models in Practice',
          description: 'Fine-tuning, RLHF, RAG, and deploying LLMs.',
          orderIndex: 5,
          lessons: [
            { title: 'Pre-training vs Fine-tuning Paradigms', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'RLHF: Reinforcement Learning from Human Feedback', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Retrieval-Augmented Generation (RAG)', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Quantization and Deployment with vLLM', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Building a ChatGPT Clone', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Financial Modeling & Valuation in Excel',
      subtitle: 'Build professional financial models, DCF valuations, and merger models',
      description: 'Learn investment banking-grade financial modeling from scratch. Build three-statement models, DCF valuations, LBO models, and merger models in Excel. Includes real case studies from recent Wall Street transactions.',
      instructorProfileId: marcus.profileId,
      categorySlug: 'business-finance',
      level: 'INTERMEDIATE',
      isFree: false,
      basePriceCents: 12999,
      thumbnailText: 'Financial Modeling',
      modules: [
        {
          title: 'Excel for Financial Modeling',
          description: 'Essential Excel functions, shortcuts, and best practices for finance.',
          orderIndex: 1,
          lessons: [
            { title: 'Excel Shortcuts and Navigation for Speed', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Financial Functions: NPV, IRR, XNPV, XIRR', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Data Tables, What-If Analysis, and Goal Seek', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building Dynamic Charts and Dashboards', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Three-Statement Modeling',
          description: 'Build integrated income statement, balance sheet, and cash flow models.',
          orderIndex: 2,
          lessons: [
            { title: 'Income Statement Projections', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Balance Sheet and Working Capital', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Cash Flow Statement and Circular References', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Debt and Interest Schedules', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'DCF Valuation',
          description: 'Discounted cash flow analysis from start to finish.',
          orderIndex: 3,
          lessons: [
            { title: 'Free Cash Flow Calculation', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'WACC: Cost of Equity, Debt, and Capital Structure', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Terminal Value: Perpetuity vs Exit Multiple', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Sensitivity Analysis and Valuation Football Field', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Advanced Valuation Techniques',
          description: 'LBO, merger models, and comparable company analysis.',
          orderIndex: 4,
          lessons: [
            { title: 'Comparable Company Analysis (Comps)', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Precedent Transaction Analysis', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Leveraged Buyout (LBO) Model', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Merger Model and Accretion/Dilution Analysis', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Case Study: Tesla DCF Valuation', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },

    // ===== PRIYA PATEL (Mobile / DevOps) =====
    {
      title: 'iOS & SwiftUI Masterclass: Build 20 Real Apps',
      subtitle: 'From beginner to App Store — Swift, SwiftUI, UIKit, Core Data, and more',
      description: 'Build 20 complete iOS applications in this hands-on masterclass. Master SwiftUI, UIKit, Core Data, networking, in-app purchases, and App Store Connect. By the end, you will have a portfolio of production-quality apps ready to publish.',
      instructorProfileId: priya.profileId,
      categorySlug: 'mobile-development',
      level: 'ALL_LEVELS',
      isFree: false,
      basePriceCents: 17999,
      thumbnailText: 'iOS SwiftUI Masterclass',
      modules: [
        {
          title: 'Swift Fundamentals',
          description: 'Learn Swift 5.9 from the ground up with modern language features.',
          orderIndex: 1,
          lessons: [
            { title: 'Swift Basics: Variables, Types, and Functions', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Optionals, Guard, and Error Handling', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Structs, Classes, and Actors', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Protocols, Generics, and Protocol-Oriented Programming', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Swift Concurrency: Async/Await and Actors', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'SwiftUI Deep Dive',
          description: 'Declarative UI with SwiftUI — views, modifiers, and state management.',
          orderIndex: 2,
          lessons: [
            { title: 'Views, Modifiers, and Layout System', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'State Management: @State, @Binding, @Observable', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'NavigationStack, TabView, and App Architecture', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Animations and Transitions', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Building a Weather App with SwiftUI', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Data Persistence and Networking',
          description: 'Core Data, SwiftData, URLSession, and API integration.',
          orderIndex: 3,
          lessons: [
            { title: 'Core Data: Models, Migrations, and Fetching', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'SwiftData: The Modern Replacement', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'URLSession and REST API Integration', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Codable, Combine, and Async Networking', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Building a Social Media Feed App', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'App Store Deployment',
          description: 'Certificates, provisioning, TestFlight, and App Store Connect.',
          orderIndex: 4,
          lessons: [
            { title: 'Apple Developer Program and Certificates', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'TestFlight Beta Testing', contentType: 'VIDEO', durationSecs: 900, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'App Store Connect: Pricing, Metadata, and Review', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'In-App Purchases and Subscriptions', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'App Analytics and Crashlytics', contentType: 'ARTICLE', durationSecs: 600, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Flutter & Dart: Cross-Platform Mobile Development',
      subtitle: 'Build beautiful native apps for iOS, Android, and web from a single codebase',
      description: 'Learn Flutter 3 with Dart — Google\'s UI toolkit for building natively compiled applications. Create pixel-perfect UIs, handle state management with Riverpod, integrate Firebase, and publish to both app stores.',
      instructorProfileId: priya.profileId,
      categorySlug: 'mobile-development',
      level: 'BEGINNER',
      isFree: true,
      basePriceCents: 0,
      thumbnailText: 'Flutter Dart Mobile',
      modules: [
        {
          title: 'Dart Programming Language',
          description: 'Learn Dart 3 with null safety, records, and pattern matching.',
          orderIndex: 1,
          lessons: [
            { title: 'Dart Basics: Variables, Collections, and Functions', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Object-Oriented Dart: Classes, Mixins, and Extensions', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Null Safety and Pattern Matching', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Async Dart: Futures, Streams, and Isolates', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Flutter Widgets and Layout',
          description: 'Build responsive UIs with Flutter\'s widget tree.',
          orderIndex: 2,
          lessons: [
            { title: 'Widget Tree and Element Tree Explained', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Layout Widgets: Row, Column, Stack, Flex', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Stateful vs Stateless Widgets', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Netflix UI Clone', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'State Management with Riverpod',
          description: 'Modern, testable state management for Flutter applications.',
          orderIndex: 3,
          lessons: [
            { title: 'Why Riverpod? Comparing Provider, BLoC, and GetX', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Providers: StateProvider, FutureProvider, StreamProvider', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Notifier and AsyncNotifier', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Shopping Cart with Riverpod', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Firebase Integration',
          description: 'Authentication, Firestore, Cloud Functions, and push notifications.',
          orderIndex: 4,
          lessons: [
            { title: 'Firebase Auth: Email, Google, and Apple Sign-In', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Cloud Firestore: Real-Time Data and Security Rules', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Firebase Cloud Messaging and Push Notifications', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Real-Time Chat App', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Publishing to App Stores',
          description: 'Build, sign, and release to both stores.',
          orderIndex: 5,
          lessons: [
            { title: 'Android: Signing, AAB, and Play Console', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'iOS: Certificates, TestFlight, and App Store Connect', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'CI/CD with Codemagic and GitHub Actions', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'AWS Solutions Architect Professional - Complete Guide',
      subtitle: 'Pass the AWS SAP-C02 exam and design resilient cloud architectures',
      description: 'The most comprehensive AWS Solutions Architect Professional course. Cover all exam domains including compute, storage, networking, database, security, and migration. Includes practice exams, hands-on labs, and real-world architecture scenarios.',
      instructorProfileId: priya.profileId,
      categorySlug: 'devops-cloud',
      level: 'ADVANCED',
      isFree: false,
      basePriceCents: 16999,
      thumbnailText: 'AWS Solutions Architect',
      modules: [
        {
          title: 'AWS Fundamentals and IAM',
          description: 'AWS global infrastructure, accounts, organizations, and identity management.',
          orderIndex: 1,
          lessons: [
            { title: 'AWS Global Infrastructure: Regions, AZs, Edge Locations', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'AWS Organizations and Multi-Account Strategy', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'IAM: Users, Groups, Roles, and Policies', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'IAM Identity Center and Federation', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Compute Services',
          description: 'EC2, Lambda, ECS, EKS, and serverless architectures.',
          orderIndex: 2,
          lessons: [
            { title: 'EC2: Instance Types, AMIs, and Auto Scaling', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Lambda: Functions, Layers, and Event-Driven Architecture', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'ECS Fargate vs EC2 Launch Types', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'EKS: Kubernetes on AWS', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Storage and Databases',
          description: 'S3, EBS, EFS, RDS, DynamoDB, and ElastiCache.',
          orderIndex: 3,
          lessons: [
            { title: 'S3: Storage Classes, Lifecycle, and Replication', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'EBS, EFS, and FSx for Windows/Lustre', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'RDS: Multi-AZ, Read Replicas, and Aurora', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'DynamoDB: Tables, Indexes, and DAX', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'ElastiCache: Redis and Memcached', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Networking and Content Delivery',
          description: 'VPC, Route 53, CloudFront, API Gateway, and Direct Connect.',
          orderIndex: 4,
          lessons: [
            { title: 'VPC: Subnets, Route Tables, NAT, and VPC Endpoints', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'VPC Peering, Transit Gateway, and VPN', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Route 53: DNS, Routing Policies, and Health Checks', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'CloudFront: Distributions, Origins, and Lambda@Edge', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'API Gateway: REST, HTTP, and WebSocket APIs', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Security, Compliance, and Migration',
          description: 'KMS, Shield, WAF, CloudTrail, Config, and migration strategies.',
          orderIndex: 5,
          lessons: [
            { title: 'KMS, CloudHSM, and Encryption at Rest', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'WAF, Shield, and Network Firewall', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'CloudTrail, Config, and GuardDuty', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Migration: MGN, DMS, and Application Discovery', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
      ],
    },

    // ===== ALEX RIVERA (DevOps / Security / Design) =====
    {
      title: 'Kubernetes & Docker: Production-Grade DevOps',
      subtitle: 'Master container orchestration, monitoring, and CI/CD at scale',
      description: 'Go from Docker basics to production Kubernetes clusters. Learn pod design, service mesh, Helm charts, observability with Prometheus/Grafana, and GitOps with ArgoCD. Deploy microservices architectures that scale to millions of users.',
      instructorProfileId: alex.profileId,
      categorySlug: 'devops-cloud',
      level: 'INTERMEDIATE',
      isFree: false,
      basePriceCents: 15999,
      thumbnailText: 'Kubernetes DevOps',
      modules: [
        {
          title: 'Docker Deep Dive',
          description: 'Master container creation, optimization, and multi-stage builds.',
          orderIndex: 1,
          lessons: [
            { title: 'Docker Architecture: Images, Layers, and Containers', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Dockerfile Best Practices and Multi-Stage Builds', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Docker Compose for Local Development', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Container Registry: ECR, Docker Hub, and Harbor', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Docker Networking and Volumes', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Kubernetes Fundamentals',
          description: 'Pods, deployments, services, and ingress in production clusters.',
          orderIndex: 2,
          lessons: [
            { title: 'Kubernetes Architecture: Master and Worker Nodes', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Pods, ReplicaSets, and Deployments', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Services: ClusterIP, NodePort, LoadBalancer', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Ingress Controllers and TLS Termination', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'ConfigMaps, Secrets, and Environment Configuration', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Advanced Kubernetes Concepts',
          description: 'Operators, custom resources, RBAC, and service mesh.',
          orderIndex: 3,
          lessons: [
            { title: 'RBAC: Roles, ClusterRoles, and ServiceAccounts', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Helm Charts: Packaging and Deploying Applications', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Custom Resource Definitions (CRDs) and Operators', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Istio Service Mesh: Traffic Management and Security', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Observability and Monitoring',
          description: 'Prometheus, Grafana, Loki, and the LGTM stack.',
          orderIndex: 4,
          lessons: [
            { title: 'Prometheus: Metrics Collection and Alerting Rules', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Grafana: Dashboards, Alerting, and Annotations', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Logging with Loki and Promtail', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Distributed Tracing with OpenTelemetry', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'GitOps and CI/CD',
          description: 'ArgoCD, flux, and automated deployment pipelines.',
          orderIndex: 5,
          lessons: [
            { title: 'GitOps Principles and ArgoCD Setup', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Automated Deployments with GitHub Actions and ArgoCD', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Canary Deployments and Blue-Green Strategies', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Building a Full GitOps Pipeline Project', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Ethical Hacking & Penetration Testing Bootcamp',
      subtitle: 'Learn offensive security — from reconnaissance to exploitation and reporting',
      description: 'Master the art of ethical hacking. Learn reconnaissance, scanning, exploitation, post-exploitation, and web application penetration testing. Prepare for the CEH and OSCP certifications with hands-on labs in our custom virtual environment.',
      instructorProfileId: alex.profileId,
      categorySlug: 'cybersecurity',
      level: 'BEGINNER',
      isFree: false,
      basePriceCents: 18999,
      thumbnailText: 'Ethical Hacking',
      modules: [
        {
          title: 'Introduction to Cybersecurity and Ethical Hacking',
          description: 'Legal frameworks, methodology, and setting up your lab environment.',
          orderIndex: 1,
          lessons: [
            { title: 'What is Ethical Hacking? Legal and Ethical Frameworks', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'Setting Up Your Hacking Lab with VirtualBox and Kali Linux', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Penetration Testing Methodology: PTES and OWASP', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Python for Ethical Hacking: Automation Scripts', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Reconnaissance and Information Gathering',
          description: 'Passive and active reconnaissance techniques.',
          orderIndex: 2,
          lessons: [
            { title: 'Passive Recon with OSINT, Shodan, and Google Dorking', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Active Recon: Nmap, Masscan, and Network Scanning', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Subdomain Enumeration and Directory Bruteforcing', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Service Enumeration: SMB, FTP, SSH, and MySQL', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Exploitation Techniques',
          description: 'Vulnerability analysis and exploitation with Metasploit and manual techniques.',
          orderIndex: 3,
          lessons: [
            { title: 'Vulnerability Scanning with Nessus and OpenVAS', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Metasploit Framework: Modules, Payloads, and Post-Exploitation', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Buffer Overflow Exploitation (x86/x64)', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Privilege Escalation: Linux and Windows', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Pivoting and Lateral Movement', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Web Application Penetration Testing',
          description: 'OWASP Top 10 vulnerabilities and how to exploit them.',
          orderIndex: 4,
          lessons: [
            { title: 'SQL Injection: Detection, Exploitation, and Prevention', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Cross-Site Scripting (XSS): Stored, Reflected, DOM-based', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Cross-Site Request Forgery and SSRF', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Authentication Flaws and Session Hijacking', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'API Security Testing with Burp Suite', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Reporting and Professional Ethics',
          description: 'Write professional penetration testing reports and remediation plans.',
          orderIndex: 5,
          lessons: [
            { title: 'Writing Effective Pentest Reports', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Remediation Recommendations and Risk Scoring (CVSS)', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Capstone: Full Pentest Engagement', contentType: 'VIDEO', durationSecs: 3600, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'Web Application Security & OWASP Top 10',
      subtitle: 'Secure your web apps from the most critical vulnerabilities',
      description: 'A practical guide to web application security. Learn to identify, exploit, and fix each of the OWASP Top 10 vulnerabilities. Covers authentication, access control, injection, SSRF, and secure coding practices for modern frameworks.',
      instructorProfileId: alex.profileId,
      categorySlug: 'cybersecurity',
      level: 'INTERMEDIATE',
      isFree: true,
      basePriceCents: 0,
      thumbnailText: 'Web Security OWASP',
      modules: [
        {
          title: 'Web Security Fundamentals',
          description: 'HTTP, TLS, same-origin policy, and threat modeling.',
          orderIndex: 1,
          lessons: [
            { title: 'How the Web Works: HTTP, Cookies, and Sessions', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'TLS, Certificates, and HTTPS Best Practices', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Same-Origin Policy and CORS', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Threat Modeling with STRIDE and DREAD', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'OWASP Top 10: Broken Access Control & Cryptographic Failures',
          description: 'Access control vulnerabilities and cryptography misuses.',
          orderIndex: 2,
          lessons: [
            { title: 'Broken Access Control: IDOR, Privilege Escalation', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Cryptographic Failures: Weak Hashing and Insecure Randomness', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'JWT Security: Common Vulnerabilities and Attacks', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'OWASP Top 10: Injection & XSS',
          description: 'SQL injection, NoSQL injection, and cross-site scripting.',
          orderIndex: 3,
          lessons: [
            { title: 'SQL Injection: Union, Blind, and Time-Based', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'NoSQL Injection in MongoDB Applications', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Command Injection and OS Command Execution', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Cross-Site Scripting (XSS): Types and Prevention', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'OWASP Top 10: Security Misconfiguration & SSRF',
          description: 'Server-side request forgery, security headers, and container security.',
          orderIndex: 4,
          lessons: [
            { title: 'Security Misconfiguration: Headers, CORS, and Default Credentials', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Server-Side Request Forgery (SSRF)', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Docker and Kubernetes Security Best Practices', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Dependency Scanning and SBOM Management', contentType: 'ARTICLE', durationSecs: 900, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
    {
      title: 'UI/UX Design Masterclass: Figma to Production',
      subtitle: 'Design thinking, Figma mastery, design systems, and developer handoff',
      description: 'Become a complete UI/UX designer. Learn design thinking, user research, wireframing, high-fidelity prototyping in Figma, design systems, and seamless developer handoff. Build a portfolio-ready case study from start to finish.',
      instructorProfileId: alex.profileId,
      categorySlug: 'ui-ux-design',
      level: 'ALL_LEVELS',
      isFree: false,
      basePriceCents: 14999,
      thumbnailText: 'UI UX Design Figma',
      modules: [
        {
          title: 'Design Thinking and User Research',
          description: 'Empathize, define, ideate, prototype, and test.',
          orderIndex: 1,
          lessons: [
            { title: 'Design Thinking Process Overview', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 1, isPreview: true, isPublished: true },
            { title: 'User Research: Interviews, Surveys, and Analytics', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Creating Personas and User Journey Maps', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Problem Statements and Ideation Techniques', contentType: 'ARTICLE', durationSecs: 600, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Figma Mastery: From Basics to Advanced',
          description: 'Master Figma\'s design, prototyping, and collaboration features.',
          orderIndex: 2,
          lessons: [
            { title: 'Figma Interface and Basic Tools', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Auto Layout, Constraints, and Responsive Design', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Components, Variants, and Component Properties', contentType: 'VIDEO', durationSecs: 2400, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Interactive Prototypes: Transitions, Overlays, and Overflow', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Collaboration: Comments, Branches, and Version History', contentType: 'VIDEO', durationSecs: 900, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Visual Design Principles',
          description: 'Color theory, typography, layout, and accessibility.',
          orderIndex: 3,
          lessons: [
            { title: 'Color Theory: Palettes, Contrast, and Accessibility (WCAG)', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Typography: Font Pairing, Hierarchy, and Scale', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Layout: Grid Systems, Spacing, and Visual Hierarchy', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Accessibility: Inclusive Design and Assistive Technologies', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Design Systems and Developer Handoff',
          description: 'Create scalable design systems and collaborate with engineers.',
          orderIndex: 4,
          lessons: [
            { title: 'Building a Design System: Tokens, Components, and Patterns', contentType: 'VIDEO', durationSecs: 3000, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Documentation and Storybook Integration', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'Developer Handoff: Inspect, Export, and Specs', contentType: 'VIDEO', durationSecs: 1200, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Design-to-Code Workflow with Tailwind CSS', contentType: 'VIDEO', durationSecs: 2100, orderIndex: 4, isPreview: false, isPublished: true },
          ],
        },
        {
          title: 'Portfolio Project: SaaS Dashboard Redesign',
          description: 'Complete a real-world portfolio case study.',
          orderIndex: 5,
          lessons: [
            { title: 'Research and Competitive Analysis', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 1, isPreview: false, isPublished: true },
            { title: 'Wireframing and Low-Fidelity Prototypes', contentType: 'VIDEO', durationSecs: 1800, orderIndex: 2, isPreview: false, isPublished: true },
            { title: 'High-Fidelity UI Design in Figma', contentType: 'VIDEO', durationSecs: 2700, orderIndex: 3, isPreview: false, isPublished: true },
            { title: 'Usability Testing and Iteration', contentType: 'VIDEO', durationSecs: 1500, orderIndex: 4, isPreview: false, isPublished: true },
            { title: 'Final Presentation and Case Study Write-Up', contentType: 'ARTICLE', durationSecs: 1200, orderIndex: 5, isPreview: false, isPublished: true },
          ],
        },
      ],
    },
  ];

  const createdCourses: { id: bigint; title: string }[] = [];
  for (const def of courseDefs) {
    const course = await createCourseWithContent(def);
    createdCourses.push({ id: course.id, title: course.title });
    console.log(`  Created course: "${course.title}" (id=${course.id})`);
  }

  // ─── QUIZZES (on 2 courses) ──────────────────────────────────────────────
  const quizCourses = [
    { title: 'The Complete Full-Stack Web Developer Bootcamp 2025', questions: 5 },
    { title: 'iOS & SwiftUI Masterclass: Build 20 Real Apps', questions: 4 },
  ];

  for (const qc of quizCourses) {
    const match = createdCourses.find(c => c.title === qc.title);
    if (!match) continue;
    const courseId = match.id;
    // Find the first lesson of the first module
    const firstModule = await prisma.module.findFirst({
      where: { courseId, orderIndex: 1 },
      orderBy: { id: 'asc' },
    });
    if (!firstModule) continue;
    const firstLesson = await prisma.lesson.findFirst({
      where: { moduleId: firstModule.id, orderIndex: 1 },
      orderBy: { id: 'asc' },
    });
    if (!firstLesson) continue;

    // Upsert quiz by lessonId
    const existingQuiz = await prisma.quiz.findUnique({ where: { lessonId: firstLesson.id } });
    if (existingQuiz) {
      console.log(`  Quiz already exists for lesson "${firstLesson.title}" in course "${qc.title}"`);
      continue;
    }

    const quiz = await prisma.quiz.create({
      data: {
        lessonId: firstLesson.id,
        title: `${qc.title === 'The Complete Full-Stack Web Developer Bootcamp 2025' ? 'HTML & CSS' : 'Swift'} Fundamentals Quiz`,
        description: `Test your understanding of ${qc.title === 'The Complete Full-Stack Web Developer Bootcamp 2025' ? 'web development' : 'iOS development'} fundamentals.`,
        passingScore: 70,
        totalMarks: qc.questions * 10,
        timeLimitMins: 15,
        maxAttempts: 3,
        status: 'PUBLISHED',
        isPublished: true,
      },
    });

    const questions = qc.title === 'The Complete Full-Stack Web Developer Bootcamp 2025'
      ? [
          {
            questionText: 'What does HTML stand for?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 1,
            options: [
              { optionText: 'HyperText Markup Language', isCorrect: true, orderIndex: 1 },
              { optionText: 'HighText Machine Language', isCorrect: false, orderIndex: 2 },
              { optionText: 'HyperText and Markup Language', isCorrect: false, orderIndex: 3 },
              { optionText: 'Home Tool Markup Language', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionText: 'Which CSS property is used to change the text color of an element?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 2,
            options: [
              { optionText: 'font-color', isCorrect: false, orderIndex: 1 },
              { optionText: 'text-color', isCorrect: false, orderIndex: 2 },
              { optionText: 'color', isCorrect: true, orderIndex: 3 },
              { optionText: 'foreground-color', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionText: 'The === operator in JavaScript performs type coercion before comparison.',
            type: 'TRUE_FALSE' as QuestionType,
            points: 10,
            orderIndex: 3,
            options: [
              { optionText: 'True', isCorrect: false, orderIndex: 1 },
              { optionText: 'False', isCorrect: true, orderIndex: 2 },
            ],
          },
          {
            questionText: 'What React hook is used to manage state in a functional component?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 4,
            options: [
              { optionText: 'useEffect', isCorrect: false, orderIndex: 1 },
              { optionText: 'useState', isCorrect: true, orderIndex: 2 },
              { optionText: 'useContext', isCorrect: false, orderIndex: 3 },
              { optionText: 'useReducer', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionText: 'Docker containers share the host operating system kernel.',
            type: 'TRUE_FALSE' as QuestionType,
            points: 10,
            orderIndex: 5,
            options: [
              { optionText: 'True', isCorrect: true, orderIndex: 1 },
              { optionText: 'False', isCorrect: false, orderIndex: 2 },
            ],
          },
        ]
      : [
          {
            questionText: 'What programming language is used for iOS development with SwiftUI?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 1,
            options: [
              { optionText: 'Objective-C', isCorrect: false, orderIndex: 1 },
              { optionText: 'Swift', isCorrect: true, orderIndex: 2 },
              { optionText: 'Kotlin', isCorrect: false, orderIndex: 3 },
              { optionText: 'Java', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionText: 'What keyword is used to declare a variable that can change value in Swift?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 2,
            options: [
              { optionText: 'let', isCorrect: false, orderIndex: 1 },
              { optionText: 'const', isCorrect: false, orderIndex: 2 },
              { optionText: 'var', isCorrect: true, orderIndex: 3 },
              { optionText: 'mut', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionText: 'SwiftUI uses a declarative syntax for building user interfaces.',
            type: 'TRUE_FALSE' as QuestionType,
            points: 10,
            orderIndex: 3,
            options: [
              { optionText: 'True', isCorrect: true, orderIndex: 1 },
              { optionText: 'False', isCorrect: false, orderIndex: 2 },
            ],
          },
          {
            questionText: 'Which property wrapper is used to make a published property observable in SwiftUI?',
            type: 'MULTIPLE_CHOICE' as QuestionType,
            points: 10,
            orderIndex: 4,
            options: [
              { optionText: '@State', isCorrect: false, orderIndex: 1 },
              { optionText: '@Binding', isCorrect: false, orderIndex: 2 },
              { optionText: '@Published', isCorrect: true, orderIndex: 3 },
              { optionText: '@ObservedObject', isCorrect: false, orderIndex: 4 },
            ],
          },
        ];

    for (const q of questions) {
      const question = await prisma.question.create({
        data: {
          quizId: quiz.id,
          questionText: q.questionText,
          type: q.type,
          points: q.points,
          orderIndex: q.orderIndex,
          source: 'INSTRUCTOR',
        },
      });
      for (const opt of q.options) {
        await prisma.questionOption.create({
          data: {
            questionId: question.id,
            optionText: opt.optionText,
            isCorrect: opt.isCorrect,
            orderIndex: opt.orderIndex,
          },
        });
      }
    }
    console.log(`  Created quiz for course "${qc.title}" with ${qc.questions} questions`);
  }

  console.log('\n=== SEED COMPLETE ===');
  console.log(`  Roles: ${Object.keys(roles).length}`);
  console.log(`  Users: ${5 + 1 + 2 + 1} (2 students + educator + 4 instructors + admin)`);
  console.log(`  Categories: ${categoryDefs.length}`);
  console.log(`  Courses: ${createdCourses.length + 1} (Learning Git + 12 new)`);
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
