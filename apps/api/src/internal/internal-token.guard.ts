import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';

/** Lets only the AI service in: the x-internal-token header must match INTERNAL_TOKEN. */
@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService) {
    this.expected = digest(config.getOrThrow<string>('INTERNAL_TOKEN'));
  }

  canActivate(ctx: ExecutionContext): boolean {
    const header = ctx.switchToHttp().getRequest().headers['x-internal-token'];
    if (
      typeof header !== 'string' ||
      !timingSafeEqual(digest(header), this.expected)
    ) {
      throw new UnauthorizedException('Invalid internal token');
    }
    return true;
  }
}

// Hashing first gives both sides the same length, which timingSafeEqual needs.
const digest = (s: string) => createHash('sha256').update(s).digest();
