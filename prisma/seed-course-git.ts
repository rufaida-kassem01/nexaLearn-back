import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

const articleContent: Record<string, string> = {
  'what-is-git': `# What is Git and Why Use It?

Git is a distributed version control system that tracks changes in your files.

## Key Benefits
- **Track Changes**: See who changed what and when
- **Collaboration**: Multiple people can work on the same project
- **Branching**: Experiment without breaking the main code
- **Backup**: Every clone is a full backup of your repository

## Core Concepts
- **Repository**: A folder tracked by Git
- **Commit**: A snapshot of your files at a point in time
- **Branch**: A separate line of development
- **Remote**: A hosted copy of your repository (e.g., GitHub)

Git was created by Linus Torvalds in 2005 and is now the most widely used version control system in the world.`,

  'first-repo': `# Your First Repository

Let's create your first Git repository.

## Step 1: Initialize
\`\`\`bash
mkdir my-project
cd my-project
git init
\`\`\`

## Step 2: Create a File
\`\`\`bash
echo "# Hello World" > README.md
\`\`\`

## Step 3: Check Status
\`\`\`bash
git status
\`\`\`

This shows you which files are untracked, modified, or staged.

## Step 4: Stage and Commit
\`\`\`bash
git add README.md
git commit -m "Initial commit"
\`\`\`

Congratulations — you've made your first commit!`,

  'staging-committing': `# Staging and Committing

Git has a three-step workflow: **working directory → staging area → repository**.

## The Staging Area
The staging area (or index) lets you selectively choose which changes to include in your next commit.

\`\`\`bash
# Stage a specific file
git add index.js

# Stage all changes
git add .

# Stage parts of a file
git add -p
\`\`\`

## Making Commits
\`\`\`bash
git commit -m "Add login feature"
\`\`\`

### Best Practices for Commit Messages
- Use the imperative mood ("Add feature" not "Added feature")
- Keep the subject line under 50 characters
- Separate subject from body with a blank line
- Explain why, not what

## Viewing History
\`\`\`bash
git log
git log --oneline
git log --graph --oneline --all
\`\`\``,

  'branching-fundamentals': `# Branching Fundamentals

Branches let you work on features independently.

## What is a Branch?
A branch is a movable pointer to a commit. The default branch is called \`main\` (or \`master\`).

## Creating and Switching Branches
\`\`\`bash
# Create a new branch
git branch feature-login

# Switch to it
git checkout feature-login

# Or do both at once
git checkout -b feature-login
\`\`\`

## Listing Branches
\`\`\`bash
# Local branches
git branch

# All branches (including remote)
git branch -a
\`\`\`

## The Golden Rule
Keep your branches focused on a single feature or bug fix. This makes code review easier and enables cleaner history.`,

  'merging-conflicts': `# Merging and Resolving Conflicts

Merging combines changes from different branches.

## Basic Merge
\`\`\`bash
# Switch to the branch you want to merge INTO
git checkout main

# Merge the feature branch
git merge feature-login
\`\`\`

## Fast-Forward vs Three-Way Merge
- **Fast-forward**: The target branch has no new commits
- **Three-way merge**: Both branches have diverged — Git creates a merge commit

## Merge Conflicts
Conflicts happen when two branches modify the same part of a file.

### Resolving a Conflict
1. Git marks the conflicted file:
\`\`\`
<<<<<<< HEAD
console.log("Hello");
=======
console.log("Hi");
>>>>>>> feature-login
\`\`\`

2. Edit the file to keep the correct version
3. Remove the conflict markers
4. Stage and commit:
\`\`\`bash
git add index.js
git commit -m "Resolve merge conflict"
\`\`\``,
};

async function main() {
  const articlesDir = path.join(__dirname, '..', 'public', 'articles');
  fs.mkdirSync(articlesDir, { recursive: true });

  for (const [slug, content] of Object.entries(articleContent)) {
    fs.writeFileSync(path.join(articlesDir, `${slug}.md`), content, 'utf-8');
  }

  const videoPath = path.join(__dirname, '..', 'public', 'videos', 'git-install-config.mp4');
  if (!fs.existsSync(videoPath)) {
    console.error('Video file not found at', videoPath);
    process.exit(1);
  }

  const instructorEmail = 'educator@test.com';
  const instructor = await prisma.user.findFirst({ where: { email: instructorEmail } });
  if (!instructor) {
    console.error('Instructor not found. Run `npx prisma db seed` first.');
    process.exit(1);
  }

  const course = await prisma.course.create({
    data: {
      instructorId: 1,
      title: 'Learning Git',
      subtitle: 'Master version control from the ground up',
      description: 'A comprehensive introduction to Git version control. Learn how to track changes, collaborate with others, and manage your code effectively from the very beginning.',
      language: 'en',
      level: 'BEGINNER',
      status: 'DRAFT',
      isFree: true,
    },
  });
  console.log('Created course:', course.id);

  // Module 1: Git Basics
  const module1 = await prisma.module.create({
    data: {
      courseId: course.id,
      title: 'Git Basics',
      description: 'Get started with Git — understand what it is, set it up, and create your first repository.',
      orderIndex: 1,
      isPublished: true,
    },
  });
  console.log('  Created module 1:', module1.id);

  const module1Lessons = [
    {
      title: 'What is Git and Why Use It?',
      contentType: 'ARTICLE' as const,
      contentUrl: `/public/articles/what-is-git.md`,
      orderIndex: 1,
      isPublished: true,
    },
    {
      title: 'Installing and Configuring Git',
      contentType: 'VIDEO' as const,
      contentUrl: `/public/videos/git-install-config.mp4`,
      orderIndex: 2,
      durationSecs: 180,
      isPublished: true,
    },
    {
      title: 'Your First Repository',
      contentType: 'ARTICLE' as const,
      contentUrl: `/public/articles/first-repo.md`,
      orderIndex: 3,
      isPublished: true,
    },
  ];

  for (const lesson of module1Lessons) {
    const created = await prisma.lesson.create({
      data: {
        moduleId: module1.id,
        ...lesson,
      },
    });
    console.log(`    - Lesson "${lesson.title}" created:`, created.id);
  }

  // Module 2: Working with Git
  const module2 = await prisma.module.create({
    data: {
      courseId: course.id,
      title: 'Working with Git',
      description: 'Learn the daily Git workflow — staging, committing, branching, and merging.',
      orderIndex: 2,
      isPublished: true,
    },
  });
  console.log('  Created module 2:', module2.id);

  const module2Lessons = [
    {
      title: 'Staging and Committing',
      contentType: 'ARTICLE' as const,
      contentUrl: `/public/articles/staging-committing.md`,
      orderIndex: 1,
      isPublished: true,
    },
    {
      title: 'Branching Fundamentals',
      contentType: 'ARTICLE' as const,
      contentUrl: `/public/articles/branching-fundamentals.md`,
      orderIndex: 2,
      isPublished: true,
    },
    {
      title: 'Merging and Resolving Conflicts',
      contentType: 'ARTICLE' as const,
      contentUrl: `/public/articles/merging-conflicts.md`,
      orderIndex: 3,
      isPublished: true,
    },
  ];

  for (const lesson of module2Lessons) {
    const created = await prisma.lesson.create({
      data: {
        moduleId: module2.id,
        ...lesson,
      },
    });
    console.log(`    - Lesson "${lesson.title}" created:`, created.id);
  }

  console.log('\nCourse seeded successfully!');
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
