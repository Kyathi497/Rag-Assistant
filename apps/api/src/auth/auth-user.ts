import type { Role } from '@prisma/client';

/** What the JWT strategy puts on request.user. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  departmentId: string | null;
}

/** Claims stored inside the access token. */
export interface JwtPayload {
  sub: string;
  role: Role;
  departmentId: string | null;
}
