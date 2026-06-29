import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Inject } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { from, Observable, of } from 'rxjs';
import { map, mergeMap } from 'rxjs/operators';
import {
  ENROLLMENT_COMMAND_IDEMPOTENCY,
  EnrollmentCommandIdempotencyPort,
} from '../../application/ports/enrollment-command-idempotency.port';
import { ENROLLMENT_IDEMPOTENT } from '../enrollment-idempotent.metadata';

const TTL_SECONDS = 86_400;

@Injectable()
export class EnrollmentIdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(ENROLLMENT_COMMAND_IDEMPOTENCY)
    private readonly idempotency: EnrollmentCommandIdempotencyPort,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const scope = this.reflector.getAllAndOverride<string>(ENROLLMENT_IDEMPOTENT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!scope) {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<{
      method: string;
      headers: Record<string, string | string[] | undefined>;
      user?: { sub: string };
      params: Record<string, string>;
      body?: unknown;
      route?: { path?: string };
    }>();

    const rawKey = req.headers['idempotency-key'] as string | undefined;
    if (!rawKey?.trim()) {
      throw new BadRequestException('Idempotency-Key header is required for this operation.');
    }

    const userId = req.user?.sub;
    if (!userId) {
      throw new BadRequestException('Authenticated user is required.');
    }

    const courseId = req.params['courseId'];
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          scope,
          method: req.method,
          path: req.route?.path ?? '',
          courseId,
          body: req.body ?? {},
        }),
      )
      .digest('hex');

    const compositeKey = `enrollment:${scope}:${userId}:${courseId}:${rawKey}`;

    return from(this.idempotency.tryBegin(compositeKey, fingerprint, TTL_SECONDS)).pipe(
      mergeMap((begin) => {
        if (begin.kind === 'conflict') {
          throw new ConflictException(
            'Idempotency-Key was reused with a different request payload.',
          );
        }
        if (begin.kind === 'replay' && begin.response != null) {
          return of(begin.response);
        }
        return next.handle().pipe(
          mergeMap((body) =>
            from(
              this.idempotency.complete(compositeKey, fingerprint, body, TTL_SECONDS),
            ).pipe(map(() => body)),
          ),
        );
      }),
    );
  }
}
