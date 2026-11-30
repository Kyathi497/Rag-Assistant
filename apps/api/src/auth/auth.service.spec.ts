import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const prisma = {
    user: { create: jest.fn(), findUnique: jest.fn() },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('signed.jwt') };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    jwt as unknown as JwtService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('register stores a bcrypt hash, never the plain password', async () => {
    prisma.user.create.mockImplementation(({ data }) => ({
      id: 'u1',
      email: data.email,
      name: data.name,
      role: Role.VIEWER,
      departmentId: null,
    }));
    await service.register({
      email: 'a@b.com',
      name: 'A',
      password: 'secret123',
    });
    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.passwordHash).not.toBe('secret123');
    expect(await bcrypt.compare('secret123', data.passwordHash)).toBe(true);
    expect(data.role).toBeUndefined(); // defaults to VIEWER in the schema
  });

  it('register answers 409 for a taken email', async () => {
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.register({ email: 'a@b.com', name: 'A', password: 'secret123' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('login signs { sub, role, departmentId } for the right password', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'a@b.com',
      name: 'A',
      role: Role.EDITOR,
      departmentId: 'd1',
      passwordHash: await bcrypt.hash('secret123', 4),
    });
    const { user, token } = await service.login({
      email: 'a@b.com',
      password: 'secret123',
    });
    expect(token).toBe('signed.jwt');
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 'u1',
      role: Role.EDITOR,
      departmentId: 'd1',
    });
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('login rejects a wrong password and an unknown email the same way', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      role: Role.VIEWER,
      departmentId: null,
      passwordHash: await bcrypt.hash('secret123', 4),
    });
    await expect(
      service.login({ email: 'a@b.com', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({ email: 'ghost@b.com', password: 'wrong' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
