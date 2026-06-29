import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { CoursePort } from '../../domain/ports/course.port';
import { CreatePendingEnrollmentUseCase } from './create-pending-enrollment.use-case';
import { EnrollInFreeCourseUseCase } from './enroll-in-free-course.use-case';

@Injectable()
export class EnrollUserInCourseUseCase {
  constructor(
    private readonly enrollInFreeCourseUseCase: EnrollInFreeCourseUseCase,
    private readonly createPendingEnrollmentUseCase: CreatePendingEnrollmentUseCase,
    @Inject(CoursePort) private readonly coursePort: CoursePort,
  ) {}

  async execute(input: {
    userId: string;
    courseId: bigint;
  }): Promise<EnrollmentEntity> {
    const idempotencyKey = createHash('sha256')
      .update(`${input.userId}:${input.courseId.toString()}`)
      .digest('hex');
    const isFree = await this.coursePort.isFree(input.courseId);
    if (isFree) {
      return this.enrollInFreeCourseUseCase.execute({
        ...input,
        idempotencyKey,
      });
    }
    return this.createPendingEnrollmentUseCase.execute({
      ...input,
      idempotencyKey,
    });
  }
}
