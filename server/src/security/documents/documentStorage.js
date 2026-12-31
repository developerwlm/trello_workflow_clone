import crypto from 'crypto';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import AppError from '../../utils/AppError.js';
import securityConfig from '../policies/securityConfiguration.js';

const STORAGE_KEY_PATTERN = /^[a-f0-9-]{36}\.enc$/;

export async function ensureVaultDirectory() {
  await fsp.mkdir(securityConfig.documentVaultDir, { recursive: true, mode: 0o700 });
  return securityConfig.documentVaultDir;
}

export function generateStorageKey() {
  return `${crypto.randomUUID()}.enc`;
}

export function resolveSafeVaultPath(storageKey) {
  if (!storageKey || !STORAGE_KEY_PATTERN.test(storageKey)) {
    throw new AppError('Invalid storage key', 500);
  }
  const vaultRoot = path.resolve(securityConfig.documentVaultDir);
  const resolved = path.resolve(vaultRoot, storageKey);
  if (!resolved.startsWith(`${vaultRoot}${path.sep}`)) {
    throw new AppError('Unsafe document storage path rejected', 500);
  }
  return resolved;
}

export async function writeVaultCiphertext(storageKey, buffer) {
  await ensureVaultDirectory();
  const targetPath = resolveSafeVaultPath(storageKey);
  await fsp.writeFile(targetPath, buffer, { mode: 0o600 });
  return storageKey;
}

export async function readVaultCiphertext(storageKey) {
  const targetPath = resolveSafeVaultPath(storageKey);
  try {
    return await fsp.readFile(targetPath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new AppError('Encrypted document blob missing from private storage', 404);
    }
    throw err;
  }
}

export function createVaultReadStream(storageKey) {
  const targetPath = resolveSafeVaultPath(storageKey);
  return fs.createReadStream(targetPath);
}

export async function deleteVaultCiphertext(storageKey) {
  if (!storageKey || !STORAGE_KEY_PATTERN.test(storageKey)) return false;
  const targetPath = resolveSafeVaultPath(storageKey);
  try {
    await fsp.unlink(targetPath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

export default {
  ensureVaultDirectory,
  generateStorageKey,
  resolveSafeVaultPath,
  writeVaultCiphertext,
  readVaultCiphertext,
  createVaultReadStream,
  deleteVaultCiphertext,
};
