import { assertSessionOwner } from "@/lib/private-cache";
import { requirePhotoUploadVerified } from "@/lib/photo-runtime.server";

export async function checkHeifOwnership(
  expectedOwner: string,
  actualOwner: string,
  canManage: () => PromiseLike<{ data: boolean | null; error: unknown }>,
) {
  assertSessionOwner(expectedOwner, actualOwner);
  const allowed = await canManage();
  if (allowed.error || allowed.data !== true) throw new Error("無權處理照片");
}

export async function requireHeifAccess(
  expectedOwner: string,
  actualOwner: string,
  canManage: () => PromiseLike<{ data: boolean | null; error: unknown }>,
) {
  await checkHeifOwnership(expectedOwner, actualOwner, canManage);
  requirePhotoUploadVerified();
}
