import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { HmacSignatureService } from '../../application/services/hmac-signature.service';

/**
 * Guard for incoming AI Pipeline callback endpoints.
 *
 * Verifies the `X-Pipeline-Signature` HMAC header against the raw request body.
 * The route **must** have `express.raw({ type: 'application/json' })` configured
 * before `express.json()` in `main.ts` so `req.body` is a `Buffer`.
 *
 * This guard is **mutually exclusive** with user JWT auth — routes protected
 * by this guard accept only pipeline HMAC-authenticated calls.
 *
 * @see docs/integration/AI_PIPELINE_INTEGRATION.md §4
 */
@Injectable()
export class PipelineHmacGuard implements CanActivate {
  private static readonly HEADER_NAME = 'x-pipeline-signature';

  constructor(private readonly hmacService: HmacSignatureService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers[PipelineHmacGuard.HEADER_NAME] as
      | string
      | undefined;

    if (!header) {
      throw new UnauthorizedException(
        `Missing ${PipelineHmacGuard.HEADER_NAME} header`,
      );
    }

    if (!Buffer.isBuffer(req.body)) {
      throw new UnauthorizedException(
        'Raw body required for HMAC signature verification. ' +
          'Ensure this route has express.raw middleware registered before express.json.',
      );
    }

    if (!this.hmacService.verify(req.body, header)) {
      throw new UnauthorizedException('Invalid pipeline signature');
    }

    return true;
  }
}
