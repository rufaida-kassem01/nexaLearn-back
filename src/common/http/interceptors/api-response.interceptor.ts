import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      map((payload) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in (payload as Record<string, unknown>) &&
          ('data' in (payload as Record<string, unknown>) ||
            'error' in (payload as Record<string, unknown>))
        ) {
          return payload;
        }

        return {
          success: true,
          data: payload,
          error: null,
        };
      }),
    );
  }
}
