import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';

import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';

type AccessPayload = {
  sub: string;
  email?: string;
  username?: string;
  roles?: string[];
  iat?: number;
};

@Injectable()
export class JwtAccessStrategy extends PassportStrategy(
  Strategy,
  'jwt-access',
) {
  constructor(
    private readonly config: ConfigService,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      ignoreExpiration: false,
    });
  }

  async validate(payload: AccessPayload) {
    if (!payload?.sub) throw new UnauthorizedException();

    // Access token invalidation after logout / reuse detection.
    const invalidBefore = await this.authStore.getAccessInvalidBeforeMs(
      payload.sub,
    );
    const iatMs = (payload.iat ?? 0) * 1000;
    if (invalidBefore !== null && iatMs < invalidBefore) {
      throw new UnauthorizedException();
    }

    return payload;
  }
}
