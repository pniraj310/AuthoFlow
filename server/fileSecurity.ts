import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const UPLOADS_ROOT = path.resolve(process.cwd(), '.data', 'uploads');
const AVATARS_DIR = path.resolve(UPLOADS_ROOT, 'avatars');
const DOCUMENTS_DIR = path.resolve(UPLOADS_ROOT, 'documents');

export function ensureUploadDirs(): void {
  fs.mkdirSync(AVATARS_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(DOCUMENTS_DIR, { recursive: true, mode: 0o700 });
}

export function sanitizeFileName(raw: string, fallback = 'document.pdf'): string {
  const base = path.basename(String(raw || '').trim()).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const collapsed = base.replace(/\s+/g, ' ').replace(/\.{2,}/g, '.').trim();
  if (!collapsed) return fallback;
  return collapsed.slice(0, 140);
}

export function decodeBase64Payload(raw: string): Buffer {
  const cleaned = String(raw || '').trim().replace(/^data:[^;]+;base64,/i, '');
  if (!cleaned) {
    throw new Error('File payload is empty.');
  }
  return Buffer.from(cleaned, 'base64');
}

export function validatePdfBuffer(
  buffer: Buffer,
  fileName: string,
  declaredMime?: string
): { ok: true; mimeType: 'application/pdf'; safeFileName: string; sha256: string } | { ok: false; message: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: 'The uploaded PDF file is empty.' };
  }
  if (buffer.length > MAX_PDF_SIZE_BYTES) {
    return { ok: false, message: 'PDF file exceeds the maximum allowed size of 10 MB.' };
  }

  const lowerName = String(fileName || '').toLowerCase();
  if (!lowerName.endsWith('.pdf')) {
    return { ok: false, message: 'Only .pdf documents are allowed.' };
  }
  if (declaredMime && declaredMime.toLowerCase() !== 'application/pdf') {
    return { ok: false, message: 'Only application/pdf MIME type is allowed for medical documents.' };
  }

  // Verify %PDF- magic header (0x25 0x50 0x44 0x46 0x2D)
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    return { ok: false, message: 'File content does not match a valid PDF document signature.' };
  }

  const safeBase = sanitizeFileName(fileName, 'document.pdf');
  const safeFileName = safeBase.toLowerCase().endsWith('.pdf') ? safeBase : `${safeBase}.pdf`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return { ok: true, mimeType: 'application/pdf', safeFileName, sha256 };
}

export function validateImageBuffer(
  buffer: Buffer,
  fileName: string,
  declaredMime?: string
):
  | { ok: true; mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; ext: 'png' | 'jpg' | 'webp'; sha256: string }
  | { ok: false; message: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: 'The uploaded image file is empty.' };
  }
  if (buffer.length > MAX_AVATAR_SIZE_BYTES) {
    return { ok: false, message: 'Profile image exceeds the maximum allowed size of 2 MB.' };
  }

  // Check magic bytes rather than trusting file extension or MIME header alone
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (isPng) {
    if (declaredMime && !['image/png'].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: 'Image content does not match the declared file type.' };
    }
    return {
      ok: true,
      mimeType: 'image/png',
      ext: 'png',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex')
    };
  }
  if (isJpeg) {
    if (declaredMime && !['image/jpeg', 'image/jpg'].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: 'Image content does not match the declared file type.' };
    }
    return {
      ok: true,
      mimeType: 'image/jpeg',
      ext: 'jpg',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex')
    };
  }
  if (isWebp) {
    if (declaredMime && !['image/webp'].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: 'Image content does not match the declared file type.' };
    }
    return {
      ok: true,
      mimeType: 'image/webp',
      ext: 'webp',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex')
    };
  }

  // Reject SVG or spoofed files explicitly to prevent stored XSS
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.svg')) {
    return { ok: false, message: 'SVG images are not permitted for security reasons. Please upload PNG, JPEG, or WebP.' };
  }

  return { ok: false, message: 'Unsupported image format. Please upload a valid PNG, JPEG, or WebP image.' };
}

export function resolvePrivateStoragePath(bucket: 'avatars' | 'documents', storageKey: string): string {
  const baseDir = bucket === 'avatars' ? AVATARS_DIR : DOCUMENTS_DIR;
  const cleanKey = path.basename(String(storageKey || '').trim());
  if (!cleanKey || !/^[a-zA-Z0-9._-]+$/.test(cleanKey)) {
    throw new Error('Invalid storage key.');
  }
  const resolved = path.resolve(baseDir, cleanKey);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolved;
}

export function savePrivateFile(bucket: 'avatars' | 'documents', ext: string, buffer: Buffer): string {
  ensureUploadDirs();
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const storageKey = `${crypto.randomUUID()}.${safeExt}`;
  const targetPath = resolvePrivateStoragePath(bucket, storageKey);
  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });
  return storageKey;
}

export function readPrivateFile(bucket: 'avatars' | 'documents', storageKey: string): Buffer | null {
  try {
    const targetPath = resolvePrivateStoragePath(bucket, storageKey);
    if (!fs.existsSync(targetPath)) return null;
    return fs.readFileSync(targetPath);
  } catch {
    return null;
  }
}

export function deletePrivateFile(bucket: 'avatars' | 'documents', storageKey?: string | null): boolean {
  if (!storageKey) return false;
  try {
    const targetPath = resolvePrivateStoragePath(bucket, storageKey);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface MalwareScanResult {
  clean: boolean;
  status: 'CLEAN_HEADER_VERIFIED' | 'BLOCKED';
  engine: string;
}

/**
 * Built-in file safety check hook.
 * Performs strict magic-byte signature validation and size checks.
 * Note: No external antivirus daemon (e.g., ClamAV) is installed in this container;
 * integrate a dedicated scanner service here for regulated production deployments.
 */
export async function scanFileForMalware(buffer: Buffer, mimeType: string): Promise<MalwareScanResult> {
  if (mimeType === 'application/pdf') {
    const asText = buffer.subarray(0, Math.min(buffer.length, 65536)).toString('latin1');
    if (/\/JavaScript\b|\/JS\b|\/Launch\b/i.test(asText)) {
      return { clean: false, status: 'BLOCKED', engine: 'builtin-pdf-active-content-guard' };
    }
  }
  return {
    clean: true,
    status: 'CLEAN_HEADER_VERIFIED',
    engine: 'builtin-header-validation'
  };
}

let fallbackEncryptionKey: Buffer | null = null;
function getEncryptionKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (raw) {
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  if (!fallbackEncryptionKey) {
    fallbackEncryptionKey = crypto.randomBytes(32);
  }
  return fallbackEncryptionKey;
}

export function encryptSensitiveMetadata(plainText: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSensitiveMetadata(cipherText: string): string | null {
  try {
    const parts = cipherText.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, encB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(encB64, 'base64')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
