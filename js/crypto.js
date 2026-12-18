export const KDF_ITERATIONS = 250000;
export const MIN_PASSPHRASE_LENGTH = 4;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function isCryptoAvailable() {
  return Boolean(
    globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof globalThis.crypto.getRandomValues === 'function'
  );
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isEncryptedEnvelope(obj) {
  return Boolean(
    obj &&
      typeof obj === 'object' &&
      obj.format === 'enc-v1' &&
      obj.cipher === 'AES-GCM' &&
      typeof obj.salt === 'string' &&
      typeof obj.iv === 'string' &&
      typeof obj.ciphertext === 'string'
  );
}

export function isPlainVaultPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (obj.schemaVersion !== 1) return false;
  if (!obj.emergency || typeof obj.emergency !== 'object') return false;
  if (!Array.isArray(obj.categories)) return false;

  for (const cat of obj.categories) {
    if (!cat || typeof cat !== 'object' || typeof cat.title !== 'string') {
      return false;
    }
    if (!Array.isArray(cat.items)) {
      return false;
    }
  }
  return true;
}

async function deriveAesKey(passphrase, saltBytes, iterations, usage) {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function encryptVault(plainPayload, passphrase) {
  if (!isCryptoAvailable()) {
    throw new Error(
      'Web Crypto API no está disponible. Abre la aplicación mediante HTTPS o localhost.'
    );
  }
  if (!isPlainVaultPayload(plainPayload)) {
    throw new Error('La estructura de la bóveda no es válida.');
  }
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(
      `La clave o PIN debe tener al menos ${MIN_PASSPHRASE_LENGTH} caracteres.`
    );
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, KDF_ITERATIONS, ['encrypt']);

  const plaintextBytes = encoder.encode(JSON.stringify(plainPayload));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintextBytes
  );

  return {
    app: 'viaje-rapido',
    format: 'enc-v1',
    kdf: 'PBKDF2',
    hash: 'SHA-256',
    iterations: KDF_ITERATIONS,
    cipher: 'AES-GCM',
    createdAt: new Date().toISOString(),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptVault(envelope, passphrase) {
  if (!isCryptoAvailable()) {
    throw new Error(
      'Web Crypto API no está disponible. Abre la aplicación mediante HTTPS o localhost.'
    );
  }
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error('El archivo cifrado (.enc) no tiene un formato válido.');
  }
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('Ingresa tu clave o PIN para descifrar la bóveda.');
  }

  const iterations =
    Number.isInteger(envelope.iterations) && envelope.iterations >= 10000
      ? envelope.iterations
      : KDF_ITERATIONS;

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const key = await deriveAesKey(passphrase, salt, iterations, ['decrypt']);

  let plainBuffer;
  try {
    plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
  } catch (err) {
    if (err && err.name === 'OperationError') {
      throw new Error('Clave o PIN incorrecto.');
    }
    throw new Error('No se pudo descifrar la bóveda.');
  }

  let parsed;
  try {
    parsed = JSON.parse(decoder.decode(plainBuffer));
  } catch {
    throw new Error('El contenido descifrado no es un JSON válido.');
  }

  if (!isPlainVaultPayload(parsed)) {
    throw new Error('Los datos descifrados no cumplen el esquema esperado.');
  }

  return parsed;
}
