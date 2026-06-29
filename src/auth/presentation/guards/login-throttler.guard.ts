import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    // 1. Get the real IP (This works safely now because we enabled 'trust proxy' in main.ts!)
    const ip = req.ip || 'unknown-ip';

    // 2. Extract the email from the request body
    const email = req.body?.email || 'unknown-email';

    // 3. Combine them to create a unique identifier for Redis
    return `${ip}-${email}`;
  }
}
