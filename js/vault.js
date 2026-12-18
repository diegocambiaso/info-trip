import {
  decryptVault,
  encryptVault,
  isEncryptedEnvelope,
  isPlainVaultPayload,
} from './crypto.js';
import { cloneVaultData, DEMO_VAULT } from './demo-data.js';

const STORAGE_KEY_VAULT = 'vr_encrypted_vault_v1';
const STORAGE_KEY_EMERGENCY = 'vr_emergency_public_v1';
const STORAGE_KEY_DIRTY = 'vr_backup_dirty_v1';

export const AUTO_LOCK_MS = 5 * 60 * 1000;

let unlockedPayload = null;
let unlockedPassphrase = null;
let masked = true;
let lastActivityAt = 0;
let autoLockTimer = null;
let onLockCallback = null;

export function setOnVaultLock(callback) {
  onLockCallback = typeof callback === 'function' ? callback : null;
}

export function hasStoredVault() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_VAULT);
    if (!raw) return false;
    return isEncryptedEnvelope(JSON.parse(raw));
  } catch {
    return false;
  }
}

export function isBackupDirty() {
  try {
    return localStorage.getItem(STORAGE_KEY_DIRTY) === '1';
  } catch {
    return false;
  }
}

function setBackupDirty(dirty) {
  try {
    if (dirty) {
      localStorage.setItem(STORAGE_KEY_DIRTY, '1');
    } else {
      localStorage.removeItem(STORAGE_KEY_DIRTY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getPublicEmergency() {
  if (unlockedPayload && unlockedPayload.emergency) {
    return {
      isDemo: false,
      emergency: unlockedPayload.emergency,
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EMERGENCY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          isDemo: false,
          emergency: parsed,
        };
      }
    }
  } catch {
    // Fallback to demo below
  }
  return {
    isDemo: !hasStoredVault(),
    emergency: DEMO_VAULT.emergency,
  };
}

function saveEmergencyPublicSnapshot(emergency) {
  try {
    localStorage.setItem(STORAGE_KEY_EMERGENCY, JSON.stringify(emergency));
  } catch {
    // Ignore storage errors
  }
}

function saveEnvelope(envelope) {
  localStorage.setItem(STORAGE_KEY_VAULT, JSON.stringify(envelope));
}

function resetInactivityTimer() {
  lastActivityAt = Date.now();
  if (autoLockTimer) {
    clearTimeout(autoLockTimer);
    autoLockTimer = null;
  }
  if (!unlockedPayload) return;
  autoLockTimer = setTimeout(() => {
    lockVault('inactivity');
  }, AUTO_LOCK_MS);
}

export function touchVaultActivity() {
  if (!unlockedPayload) return;
  if (Date.now() - lastActivityAt >= AUTO_LOCK_MS) {
    lockVault('inactivity');
    return;
  }
  resetInactivityTimer();
}

export function checkInactivityOnResume() {
  if (!unlockedPayload) return false;
  if (Date.now() - lastActivityAt >= AUTO_LOCK_MS) {
    lockVault('inactivity');
    return true;
  }
  return false;
}

export function isVaultUnlocked() {
  return Boolean(unlockedPayload);
}

export function isValuesMasked() {
  return masked;
}

export function setValuesMasked(nextMasked) {
  masked = Boolean(nextMasked);
  touchVaultActivity();
  return masked;
}

export function getUnlockedVaultCopy() {
  if (!unlockedPayload) return null;
  touchVaultActivity();
  return cloneVaultData(unlockedPayload);
}

export function lockVault(reason = 'manual') {
  unlockedPayload = null;
  unlockedPassphrase = null;
  masked = true;
  if (autoLockTimer) {
    clearTimeout(autoLockTimer);
    autoLockTimer = null;
  }
  if (onLockCallback) {
    onLockCallback(reason);
  }
}

export async function unlockStoredVault(passphrase) {
  const raw = localStorage.getItem(STORAGE_KEY_VAULT);
  if (!raw) {
    throw new Error('No hay ninguna bóveda guardada en este dispositivo.');
  }
  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new Error('La bóveda guardada está dañada.');
  }

  const decrypted = await decryptVault(envelope, passphrase);
  unlockedPayload = decrypted;
  unlockedPassphrase = passphrase;
  masked = true;
  saveEmergencyPublicSnapshot(decrypted.emergency);
  resetInactivityTimer();
  return cloneVaultData(decrypted);
}

export async function importEncryptedEnvelope(envelope, passphrase) {
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error('El archivo seleccionado no es una bóveda cifrada (.enc) válida.');
  }
  const decrypted = await decryptVault(envelope, passphrase);
  saveEnvelope(envelope);
  saveEmergencyPublicSnapshot(decrypted.emergency);
  setBackupDirty(false);
  unlockedPayload = decrypted;
  unlockedPassphrase = passphrase;
  masked = true;
  resetInactivityTimer();
  return cloneVaultData(decrypted);
}

export async function createOrImportPlainVault(plainPayload, newPassphrase) {
  if (!isPlainVaultPayload(plainPayload)) {
    throw new Error('El JSON no tiene la estructura esperada de Viaje Rápido.');
  }
  const normalized = cloneVaultData(plainPayload);
  normalized.updatedAt = new Date().toISOString();

  const envelope = await encryptVault(normalized, newPassphrase);
  saveEnvelope(envelope);
  saveEmergencyPublicSnapshot(normalized.emergency);
  setBackupDirty(true);
  unlockedPayload = normalized;
  unlockedPassphrase = newPassphrase;
  masked = true;
  resetInactivityTimer();
  return cloneVaultData(normalized);
}

export async function saveEditedVault(updatedPayload) {
  if (!unlockedPayload || !unlockedPassphrase) {
    throw new Error('Debes desbloquear la bóveda antes de guardar cambios.');
  }
  if (!isPlainVaultPayload(updatedPayload)) {
    throw new Error('Los datos editados no son válidos.');
  }
  const normalized = cloneVaultData(updatedPayload);
  normalized.updatedAt = new Date().toISOString();

  const envelope = await encryptVault(normalized, unlockedPassphrase);
  saveEnvelope(envelope);
  saveEmergencyPublicSnapshot(normalized.emergency);
  setBackupDirty(true);
  unlockedPayload = normalized;
  resetInactivityTimer();
  return cloneVaultData(normalized);
}

export async function changePassphrase(newPassphrase) {
  if (!unlockedPayload) {
    throw new Error('Desbloquea la bóveda antes de cambiar la clave.');
  }
  const normalized = cloneVaultData(unlockedPayload);
  normalized.updatedAt = new Date().toISOString();

  const envelope = await encryptVault(normalized, newPassphrase);
  saveEnvelope(envelope);
  saveEmergencyPublicSnapshot(normalized.emergency);
  setBackupDirty(true);
  unlockedPayload = normalized;
  unlockedPassphrase = newPassphrase;
  resetInactivityTimer();
}

export function getStoredEncryptedText() {
  const raw = localStorage.getItem(STORAGE_KEY_VAULT);
  if (!raw) {
    throw new Error('No hay bóveda cifrada para exportar.');
  }
  const parsed = JSON.parse(raw);
  return JSON.stringify(parsed, null, 2);
}

export function markBackupExported() {
  setBackupDirty(false);
}

export function wipeDeviceVault() {
  try {
    localStorage.removeItem(STORAGE_KEY_VAULT);
    localStorage.removeItem(STORAGE_KEY_EMERGENCY);
    localStorage.removeItem(STORAGE_KEY_DIRTY);
  } catch {
    // Ignore storage errors
  }
  lockVault('wipe');
}
