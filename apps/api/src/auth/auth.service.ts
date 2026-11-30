import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser, JwtPayload } from './auth-user';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown, so a missing user takes as long
// to answer as a wrong password and the response does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

const publicUser = {
  id: true,
  email: true,
  name: true,
  role: true,
  departmentId: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** New accounts are always VIEWER; an ADMIN raises roles later. */
  async register(dto: RegisterDto): Promise<AuthUser> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      return await this.prisma.user.create({
        data: { email: dto.email, name: dto.name, passwordHash },
        select: publicUser,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw e;
    }
  }

  async login(dto: LoginDto): Promise<{ user: AuthUser; token: string }> {
    const found = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    const ok = await bcrypt.compare(
      dto.password,
      found?.passwordHash ?? DUMMY_HASH,
    );
    if (!found || !ok) throw new UnauthorizedException('Invalid credentials');

    const payload: JwtPayload = {
      sub: found.id,
      role: found.role,
      departmentId: found.departmentId,
    };
    const token = await this.jwt.signAsync(payload);
    const { id, email, name, role, departmentId } = found;
    return { user: { id, email, name, role, departmentId }, token };
  }
}
