import { extname } from 'node:path';

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
} as const;

export type AllowedExt = keyof typeof ALLOWED_TYPES;

/**
 * Decides the real type from the file's bytes, not its name, so a renamed .exe
 * is refused. Returns null for anything that is not PDF, DOCX or plain text.
 */
export async function detectAllowedType(
  data: Buffer,
  fileName: string,
): Promise<{ ext: AllowedExt; mime: string } | null> {
  if (data.length === 0) return null;

  // file-type is ESM-only; a dynamic import loads it from this CommonJS app.
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(data);

  if (detected) {
    if (detected.ext === 'pdf') return { ext: 'pdf', mime: ALLOWED_TYPES.pdf };
    if (detected.ext === 'docx')
      return { ext: 'docx', mime: ALLOWED_TYPES.docx };
    return null; // a known binary type we do not accept (exe, zip, png, ...)
  }

  // Plain text has no signature, so it must be named .txt and be valid UTF-8
  // without NUL bytes (binary files almost always contain them).
  if (extname(fileName).toLowerCase() === '.txt' && isUtf8Text(data)) {
    return { ext: 'txt', mime: ALLOWED_TYPES.txt };
  }
  return null;
}

function isUtf8Text(data: Buffer): boolean {
  if (data.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

/** Multer decodes the client's file name as latin1; this restores UTF-8 names. */
export function decodeOriginalName(name: string): string {
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

/** A file name that is safe on any disk: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const ext = extname(name)
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '');
  const base = name
    .slice(0, name.length - extname(name).length)
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|_+$/g, '')
    .slice(0, 100);
  return `${base || 'file'}${ext}`;
}
