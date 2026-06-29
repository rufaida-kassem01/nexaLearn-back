import { Provider } from '@nestjs/common';
import { COURSE_EXTERNAL_REFERENCES_VALIDATOR } from '../application/services/course-external-references.validator';
import { IDEMPOTENCY_STORE } from '../application/services/idempotency-store';
import { COURSE_REPOSITORY } from '../domain/repositories/tokens';
import { PrismaIdempotencyStore } from './idempotency/prisma-idempotency.store';
import { PrismaCourseRepository } from './persistence/prisma/prisma-course.repository';
import { PrismaCourseExternalReferencesValidator } from './validation/prisma-course-external-references.validator';

export const infrastructureProviders: Provider[] = [
  { provide: COURSE_REPOSITORY, useClass: PrismaCourseRepository },
  {
    provide: COURSE_EXTERNAL_REFERENCES_VALIDATOR,
    useClass: PrismaCourseExternalReferencesValidator,
  },
  { provide: IDEMPOTENCY_STORE, useClass: PrismaIdempotencyStore },
];
