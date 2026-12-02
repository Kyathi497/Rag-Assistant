import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { StorageService } from './storage.service';

/**
 * Stores files on disk under STORAGE_DIR (the repo-level storage/ folder that
 * the Python service also reads). Paths kept in the DB are relative to it and
 * always use forward slashes, e.g. "<documentId>/v1-leave-policy.pdf".
 */
@Injectable()
export class LocalStorageService implements StorageService {
  private readonly root: string;

  constructor(config: ConfigService) {
    this.root = resolve(config.getOrThrow<string>('STORAGE_DIR'));
  }

  async save(key: string, data: Buffer): Promise<string> {
    const full = this.resolveInside(key);
    await mkdir(dirname(full), { recursive: true });
    // 'wx' fails instead of overwriting if the file is already there.
    await writeFile(full, data, { flag: 'wx' });
    return relative(this.root, full).split(sep).join('/');
  }

  read(path: string): Promise<Buffer> {
    return readFile(this.resolveInside(path));
  }

  async remove(path: string): Promise<void> {
    const full = this.resolveInside(path);
    await rm(full, { force: true });
    // Tidy up the document's folder once its last file is gone.
    const folder = dirname(full);
    if (folder !== this.root) {
      await rmdir(folder).catch(() => undefined); // not empty or already gone
    }
  }

  /** Resolves a relative key under the root and refuses anything that escapes it. */
  private resolveInside(key: string): string {
    const full = resolve(this.root, key);
    const rel = relative(this.root, full);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
      throw new Error(`Storage path escapes the storage root: ${key}`);
    }
    return full;
  }
}
