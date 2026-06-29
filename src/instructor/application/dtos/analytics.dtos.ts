import { ApiProperty } from '@nestjs/swagger';

/**
 * Phase 10 — Instructor Analytics read models (CQRS read side).
 *
 * These are flat, read-only projection DTOs. They are NOT aggregates and carry
 * no invariants. All identifiers are serialized as strings (BigInt ids are
 * stringified at the projection boundary). Monetary values are in integer cents.
 * Privacy: student-facing models intentionally omit email and cross-course data.
 */

export class CourseSummaryDto {
  @ApiProperty({ example: '101', description: 'Course id (stringified BigInt).' })
  courseId!: string;

  @ApiProperty({ example: 'Intro to TypeScript' })
  title!: string;

  @ApiProperty({ example: 'PUBLISHED', enum: ['DRAFT', 'UNDER_REVIEW', 'PUBLISHED', 'ARCHIVED'] })
  status!: string;

  @ApiProperty({ example: 1240, description: 'All enrollments regardless of status.' })
  totalEnrollments!: number;

  @ApiProperty({ example: 980, description: 'Enrollments with status ACTIVE.' })
  activeEnrollments!: number;

  @ApiProperty({ example: 42.5, description: 'Percentage 0-100: completed / totalEnrollments.' })
  completionRate!: number;

  @ApiProperty({ example: 4.6, description: 'Average rating 0-5.' })
  averageRating!: number;

  @ApiProperty({ example: 312 })
  totalReviews!: number;

  @ApiProperty({ example: 1248000, description: 'Gross revenue in cents (SUM of CHARGE transactions).' })
  grossRevenue!: number;

  @ApiProperty({ example: 998400, description: 'Net revenue in cents (gross x (1 - platformFeeRate)).' })
  netRevenue!: number;
}

export class CourseDetailAnalyticsDto extends CourseSummaryDto {
  @ApiProperty({ example: 14, description: 'Number of REFUND transactions.' })
  refundCount!: number;

  @ApiProperty({ example: 1.13, description: 'Percentage 0-100: refundCount / chargeCount.' })
  refundRate!: number;

  @ApiProperty({ example: 6, description: 'Number of published quizzes in this course.' })
  quizCount!: number;

  @ApiProperty({ example: 78.4, description: 'Percentage 0-100: average pass rate across quizzes.' })
  avgQuizPassRate!: number;

  @ApiProperty({ example: 9, description: 'Discussion threads not yet resolved.' })
  openDiscussionThreads!: number;

  @ApiProperty({
    example: 18.5,
    nullable: true,
    description: 'Average hours from thread creation to first instructor reply. Null if no replies.',
  })
  avgResponseTime!: number | null;
}

export class LessonEngagementDto {
  @ApiProperty({ example: '5001', description: 'Lesson id (stringified BigInt).' })
  lessonId!: string;

  @ApiProperty({ example: 'Setting up your environment' })
  title!: string;

  @ApiProperty({ example: 3, description: 'Global order within the course.' })
  orderIndex!: number;

  @ApiProperty({ example: 870 })
  viewCount!: number;

  @ApiProperty({ example: 640 })
  completionCount!: number;

  @ApiProperty({ example: 73.6, description: 'Percentage 0-100: completions / views (or / enrollments if views=0).' })
  completionRate!: number;

  @ApiProperty({ example: 412.7, description: 'Average watch time in seconds.' })
  avgWatchSeconds!: number;

  @ApiProperty({
    example: 12.4,
    nullable: true,
    description: 'Percentage 0-100 of learners lost vs previous lesson. Null for the first lesson.',
  })
  dropoffRate!: number | null;

  @ApiProperty({ example: true })
  hasQuiz!: boolean;

  @ApiProperty({ example: 81.2, nullable: true, description: 'Percentage 0-100. Null when no quiz.' })
  quizPassRate!: number | null;
}

export class RevenueMonthlyBucketDto {
  @ApiProperty({ example: '2026-05', description: 'Year-month bucket (UTC).' })
  month!: string;

  @ApiProperty({ example: 184000, description: 'Gross CHARGE revenue in cents.' })
  grossRevenue!: number;

  @ApiProperty({ example: 12000, description: 'Refunded amount in cents.' })
  refunds!: number;

  @ApiProperty({ example: 137600, description: 'Net revenue in cents: (gross - refunds) x (1 - fee).' })
  netRevenue!: number;

  @ApiProperty({ example: 92, description: 'Enrollments created in this month.' })
  enrollments!: number;
}

export class RevenueBreakdownDto {
  @ApiProperty({ example: 1248000, description: 'Total gross CHARGE revenue in cents.' })
  totalGross!: number;

  @ApiProperty({ example: 36000, description: 'Total refunded amount in cents.' })
  totalRefunds!: number;

  @ApiProperty({ example: 969600, description: 'Total net in cents: (gross - refunds) x (1 - fee).' })
  totalNet!: number;

  @ApiProperty({ example: 0.2, description: 'Platform fee rate applied (0-1).' })
  platformFeeRate!: number;

  @ApiProperty({ type: [RevenueMonthlyBucketDto] })
  monthly!: RevenueMonthlyBucketDto[];
}

export class StudentProgressDto {
  @ApiProperty({ example: 'a1b2c3d4-...', description: 'Student user id.' })
  userId!: string;

  @ApiProperty({ example: 'jane_doe', description: 'Username only — email is never exposed.' })
  username!: string;

  @ApiProperty({ example: 'ACTIVE', enum: ['PENDING', 'ACTIVE', 'CANCELLED', 'REFUNDED'] })
  enrollmentStatus!: string;

  @ApiProperty({ example: '2026-02-11T09:30:00.000Z' })
  enrolledAt!: string;

  @ApiProperty({ example: 65, description: 'Percentage 0-100.' })
  progressPercentage!: number;

  @ApiProperty({ example: '2026-06-01T14:05:00.000Z', nullable: true })
  lastActivityAt!: string | null;

  @ApiProperty({ example: false })
  certificateEarned!: boolean;
}

export class PaginatedStudentsDto {
  @ApiProperty({ type: [StudentProgressDto] })
  students!: StudentProgressDto[];

  @ApiProperty({ example: '2026-02-11T09:30:00.000Z|uuid', nullable: true })
  nextCursor!: string | null;
}

export class QuizStatsDto {
  @ApiProperty({ example: '5001', description: 'Lesson id (stringified BigInt).' })
  lessonId!: string;

  @ApiProperty({ example: 'Setting up your environment' })
  lessonTitle!: string;

  @ApiProperty({ example: '7001', description: 'Quiz id (stringified BigInt).' })
  quizId!: string;

  @ApiProperty({ example: 'Module 1 Checkpoint' })
  quizTitle!: string;

  @ApiProperty({ example: 540, description: 'Graded/submitted attempts only.' })
  totalAttempts!: number;

  @ApiProperty({ example: 438 })
  passedAttempts!: number;

  @ApiProperty({ example: 81.1, description: 'Percentage 0-100: passed / total.' })
  passRate!: number;

  @ApiProperty({ example: 76.3, description: 'Average score across counted attempts.' })
  averageScore!: number;
}
