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
  } catch (error) {
    await storage.remove(paths);
    await storage.release();
    throw error;
  }
  // A lost confirmation response can mean the database already committed.
  // Never delete files after an ambiguous finish. Reconciliation must inspect durable state.
  await storage.finish();
}

export async function removeVariants(
  storage: Pick<VariantStorage, "remove" | "release">,
  paths: string[],
) {
  await storage.remove(paths);
  await storage.release();
}
