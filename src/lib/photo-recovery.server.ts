// Manual trusted recovery primitive. No timer or production invocation is configured.
export type RecoveryClaim = { id: string; token: string; paths: string[] };
export async function recoverPendingPhoto(
  photoId: string,
  dependencies: {
    claim(id: string): Promise<RecoveryClaim | null>;
    remove(paths: string[]): Promise<void>;
    finish(id: string, token: string): Promise<boolean>;
  },
): Promise<boolean> {
  const claim = await dependencies.claim(photoId);
  if (!claim) return false;
  await dependencies.remove(claim.paths);
  return dependencies.finish(claim.id, claim.token);
}
