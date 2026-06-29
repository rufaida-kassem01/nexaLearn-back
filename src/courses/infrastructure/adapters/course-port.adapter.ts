import { Inject, Injectable } from '@nestjs/common';
import { CoursePort } from '../../../enrollment/domain/ports/course.port';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class CoursePortAdapter implements CoursePort {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly repo: CourseRepository,
  ) {}

  async exists(courseId: bigint): Promise<boolean> {
    return this.repo.exists(courseId);
  }

  async isFree(courseId: bigint): Promise<boolean> {
    const course = await this.repo.findById(courseId);
    return course?.isFree ?? false;
  }
}
