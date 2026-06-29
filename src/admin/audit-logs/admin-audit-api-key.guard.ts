import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

/**
 * When `ADMIN_AUDIT_API_KEY` is set, requires matching `x-admin-audit-key` header.
 * When unset, allows access (local/dev only — protect in production).
 */
@Injectable()
export class AdminAuditApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('ADMIN_AUDIT_API_KEY');
    if (!expected?.length) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const provided = req.header('x-admin-audit-key');
    if (provided === expected) return true;
    throw new UnauthorizedException('Invalid or missing admin audit API key');
  }
}
