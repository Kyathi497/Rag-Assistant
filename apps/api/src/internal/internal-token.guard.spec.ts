import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InternalTokenGuard } from './internal-token.guard';

const ctx = (headers: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  }) as unknown as ExecutionContext;

describe('InternalTokenGuard', () => {
  const config = {
    getOrThrow: () => 'secret-token',
  } as unknown as ConfigService;
  const guard = new InternalTokenGuard(config);

  it('lets the right token in', () => {
    expect(guard.canActivate(ctx({ 'x-internal-token': 'secret-token' }))).toBe(
      true,
    );
  });

  it.each([undefined, '', 'secret-token-2', 'wrong', ['secret-token']])(
    'refuses %p',
    (value) => {
      expect(() =>
        guard.canActivate(ctx({ 'x-internal-token': value })),
      ).toThrow(UnauthorizedException);
    },
  );
});
