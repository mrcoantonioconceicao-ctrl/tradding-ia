import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { encryptPayload, decryptPayload } from './sec_crypto.ts';

const MAX_VAULT_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export function getVaultDir(): string {
  return path.resolve(process.env.VAULT_STORAGE_DIR || './.vault');
}

export function saveSecureVault<T>(filename: string, data: T, password: string): { path: string; bytes: number } {
  const vaultDir = getVaultDir();
  if (!fs.existsSync(vaultDir)) {
    fs.mkdirSync(vaultDir, { recursive: true, mode: 0o700 });
  }

  const targetPath = path.join(vaultDir, filename);
  const aad = filename;
  const encryptedBytes = encryptPayload(data, password, aad);

  if (encryptedBytes.length > MAX_VAULT_FILE_SIZE) {
    throw new Error('Encrypted payload exceeds MAX_VAULT_FILE_SIZE (10 MB)');
  }

  const tempName = `.${filename}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tempPath = path.join(vaultDir, tempName);

  const fd = fs.openSync(tempPath, 'w', 0o600);
  try {
    fs.writeSync(fd, encryptedBytes);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  fs.chmodSync(tempPath, 0o600);
  fs.renameSync(tempPath, targetPath);

  return { path: targetPath, bytes: encryptedBytes.length };
}

export function loadSecureVault<T>(filename: string, password: string): T {
  const targetPath = path.join(getVaultDir(), filename);
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Vault file not found: ${filename}`);
  }

  const stat = fs.statSync(targetPath);
  if (stat.size === 0 || stat.size > MAX_VAULT_FILE_SIZE) {
    throw new Error(`Invalid vault file size: ${stat.size} bytes`);
  }

  const encryptedBytes = fs.readFileSync(targetPath);
  return decryptPayload<T>(encryptedBytes, password, filename);
}

export function getVaultFileStats(filename: string): {
  exists: boolean;
  bytes: number;
  permissions: string;
  updatedAt: string | null;
} {
  const targetPath = path.join(getVaultDir(), filename);
  if (!fs.existsSync(targetPath)) {
    return { exists: false, bytes: 0, permissions: '---', updatedAt: null };
  }
  const stat = fs.statSync(targetPath);
  return {
    exists: true,
    bytes: stat.size,
    permissions: '0' + (stat.mode & 0o777).toString(8),
    updatedAt: stat.mtime.toISOString(),
  };
}
