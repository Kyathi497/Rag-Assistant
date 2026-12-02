import { Prisma, Role, Visibility } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';

/**
 * Which documents a user may see. Use it in every document query (and later in
 * search) so the rule lives in one place:
 * - ADMIN sees everything.
 * - Everyone else sees PUBLIC documents, DEPARTMENT documents of their own
 *   department, documents they were granted, and documents they uploaded.
 */
export function accessWhere(user: AuthUser): Prisma.DocumentWhereInput {
  if (user.role === Role.ADMIN) return {};
  const or: Prisma.DocumentWhereInput[] = [
    { visibility: Visibility.PUBLIC },
    { access: { some: { userId: user.id } } },
    { uploadedById: user.id },
  ];
  if (user.departmentId) {
    or.push({
      visibility: Visibility.DEPARTMENT,
      departmentId: user.departmentId,
    });
  }
  return { OR: or };
}

/** Who may edit or delete a document they can already see. */
export function canManage(
  user: AuthUser,
  doc: { uploadedById: string; departmentId: string | null },
): boolean {
  if (user.role === Role.ADMIN) return true;
  if (user.role !== Role.EDITOR) return false;
  return (
    doc.uploadedById === user.id ||
    (!!doc.departmentId && doc.departmentId === user.departmentId)
  );
}
