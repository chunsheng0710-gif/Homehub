// Storage transaction compensation; retain pending record if cleanup fails.
export type VariantStorage = {
  put(path: string, bytes: Uint8Array, format: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
  finish(): Promise<void>;
  release(): Promise<void>;
};

export async function storeVariants(
  storage: VariantStorage,
  paths: [string, string],
  main: Uint8Array,
  thumbnail: Uint8Array,
  format: string,
) {
  try {
    await storage.put(paths[0], main, format);
    await storage.put(paths[1], thumbnail, format);
    await storage.finish();
  } catch (error) {
    await storage.remove(paths);
    await storage.release();
    throw error;
  }
}

export async function removeVariants(
  storage: Pick<VariantStorage, "remove" | "release">,
  paths: string[],
) {
  await storage.remove(paths);
  await storage.release();
}
