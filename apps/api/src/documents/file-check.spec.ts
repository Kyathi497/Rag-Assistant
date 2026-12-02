import { ALLOWED_TYPES, detectAllowedType, safeFileName } from './file-check';

// Smallest bytes each detector recognises.
const PDF = Buffer.from(
  '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<<>>\nendobj\n',
  'latin1',
);
const EXE = Buffer.concat([
  Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff', 'latin1'),
  Buffer.alloc(200),
]);
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('detectAllowedType', () => {
  it('accepts a PDF by its bytes', async () => {
    expect(await detectAllowedType(PDF, 'policy.pdf')).toEqual({
      ext: 'pdf',
      mime: ALLOWED_TYPES.pdf,
    });
  });

  it('accepts UTF-8 text named .txt', async () => {
    const txt = Buffer.from('Leave policy — 20 days per year.\n', 'utf8');
    expect(await detectAllowedType(txt, 'notes.TXT')).toEqual({
      ext: 'txt',
      mime: ALLOWED_TYPES.txt,
    });
  });

  it('rejects an .exe renamed to .pdf, .docx or .txt', async () => {
    for (const name of ['evil.pdf', 'evil.docx', 'evil.txt']) {
      expect(await detectAllowedType(EXE, name)).toBeNull();
    }
  });

  it('rejects other binary types and empty files', async () => {
    expect(await detectAllowedType(PNG, 'image.txt')).toBeNull();
    expect(await detectAllowedType(Buffer.alloc(0), 'empty.txt')).toBeNull();
  });

  it('rejects text that is not named .txt, and binary named .txt', async () => {
    expect(await detectAllowedType(Buffer.from('hello'), 'a.md')).toBeNull();
    expect(
      await detectAllowedType(Buffer.from([0x68, 0x00, 0x69]), 'a.txt'),
    ).toBeNull();
  });
});

describe('safeFileName', () => {
  it('keeps safe characters and the extension', () => {
    expect(safeFileName('Leave Policy (2026).PDF')).toBe(
      'Leave_Policy_2026.pdf',
    );
  });

  it('strips path tricks', () => {
    expect(safeFileName('../../etc/passwd.txt')).toBe('etc_passwd.txt');
  });

  it('falls back to "file" when nothing is left', () => {
    expect(safeFileName('★★★.txt')).toBe('file.txt');
  });
});
