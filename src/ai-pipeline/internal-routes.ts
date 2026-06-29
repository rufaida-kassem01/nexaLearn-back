/**
 * Single source of truth for the internal AI-pipeline callback routes.
 *
 * These paths are referenced in three places that MUST stay in lockstep:
 *   1. the raw-body middleware registration in `main.ts`,
 *   2. the `@Controller(...)` decorators that receive the callbacks, and
 *   3. the outbound `callbackUrl` the dispatch handlers send to the pipeline.
 *
 * Hard-coding them separately is what caused the grade-callback double-prefix
 * bug; keep them here so a path change updates every site at once.
 *
 * Values are relative to the global API prefix (`api/v1`) — i.e. the form a
 * `@Controller(...)` expects. Use {@link internalApiPath} for the absolute path
 * needed by the raw-body middleware and outbound callback URLs.
 */
export const INTERNAL_ROUTES = {
  quizGenerationCallback: 'internal/quiz-generation/callback',
  attemptGradeCallback: 'internal/attempts/grade-callback',
} as const;

export const GLOBAL_API_PREFIX = 'api/v1';

/** Absolute path (with the global API prefix) for an {@link INTERNAL_ROUTES} value. */
export function internalApiPath(route: string): string {
  return `/${GLOBAL_API_PREFIX}/${route}`;
}
