/**
 * Where uploaded files live. The app only talks to this interface, so the
 * local-disk version can be swapped for S3 later without touching callers.
 */
export interface StorageService {
  /** Saves data under key and returns the relative storagePath to keep in the DB. */
  save(key: string, data: Buffer): Promise<string>;
  read(path: string): Promise<Buffer>;
  /** Removes the file. Does nothing if it is already gone. */
  remove(path: string): Promise<void>;
}

/** Injection token: `@Inject(STORAGE_SERVICE) storage: StorageService`. */
export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');
