import { Controller, Get } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  /** ADMIN only: list every user (never the password hash). */
  @Roles(Role.ADMIN)
  @Get()
  list() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        departmentId: true,
        department: { select: { name: true } },
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}
