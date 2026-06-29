import { Prisma } from '@prisma/client';

import { InstructorApplication } from '../entities/instructor-application.entity';

export const INSTRUCTOR_APPLICATION_REPOSITORY = Symbol(
  'INSTRUCTOR_APPLICATION_REPOSITORY',
);

export abstract class InstructorApplicationRepository {
  abstract create(app: InstructorApplication): Promise<InstructorApplication>;

  abstract findById(id: string): Promise<InstructorApplication | null>;

  abstract findByUserId(
    userId: string,
  ): Promise<InstructorApplication | null>;

  abstract findByStatus(
    status: string,
    cursor?: string,
    limit?: number,
  ): Promise<InstructorApplication[]>;

  abstract save(
    app: InstructorApplication,
    tx?: Prisma.TransactionClient,
  ): Promise<InstructorApplication>;
}
