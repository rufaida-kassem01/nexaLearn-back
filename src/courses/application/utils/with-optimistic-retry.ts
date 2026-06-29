import { CourseOptimisticLockException } from '../../domain/exceptions/course.exceptions';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withOptimisticRetry<T>(
  work: () => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CourseOptimisticLockException)) throw error;
      attempt += 1;
      if (attempt >= maxRetries) throw error;
      await sleep(25 * 2 ** (attempt - 1));
    }
  }
}
