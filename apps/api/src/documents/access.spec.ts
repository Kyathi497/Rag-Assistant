import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { accessWhere, canManage } from './access';

const user = (role: Role, departmentId: string | null = 'hr'): AuthUser => ({
  id: 'u1',
  email: 'u@x.com',
  name: 'U',
  role,
  departmentId,
});

describe('accessWhere', () => {
  it('gives ADMIN no filter', () => {
    expect(accessWhere(user(Role.ADMIN))).toEqual({});
  });

  it('limits others to public, own department, grants and own uploads', () => {
    expect(accessWhere(user(Role.VIEWER, 'eng'))).toEqual({
      OR: [
        { visibility: 'PUBLIC' },
        { access: { some: { userId: 'u1' } } },
        { uploadedById: 'u1' },
        { visibility: 'DEPARTMENT', departmentId: 'eng' },
      ],
    });
  });

  it('skips the department rule for users without a department', () => {
    const where = accessWhere(user(Role.VIEWER, null));
    expect(where.OR).toHaveLength(3);
  });
});

describe('canManage', () => {
  const hrDoc = { uploadedById: 'someone', departmentId: 'hr' };

  it('lets ADMIN manage anything', () => {
    expect(canManage(user(Role.ADMIN, null), hrDoc)).toBe(true);
  });

  it('lets an EDITOR manage their department or their own uploads', () => {
    expect(canManage(user(Role.EDITOR, 'hr'), hrDoc)).toBe(true);
    expect(canManage(user(Role.EDITOR, 'eng'), hrDoc)).toBe(false);
    expect(
      canManage(user(Role.EDITOR, 'eng'), { ...hrDoc, uploadedById: 'u1' }),
    ).toBe(true);
  });

  it('never lets a VIEWER manage', () => {
    expect(canManage(user(Role.VIEWER, 'hr'), hrDoc)).toBe(false);
  });
});
