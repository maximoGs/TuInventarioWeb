import { EncryptedInventarioEnvelope, TuInventarioDocument } from '../types/inventory';

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bufferToHex(digest);
  }
  // Fallback FNV-1a determinístico si se abre en contexto no seguro HTTP LAN sin subtle
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export async function computeDocumentChecksum(doc: TuInventarioDocument): Promise<string> {
  const canonicalPayload = JSON.stringify({
    schemaVersion: doc.meta.schemaVersion,
    config: doc.config,
    categories: doc.categories,
    products: doc.products,
    movements: doc.movements
  });
  return sha256Hex(canonicalPayload);
}

export async function hashPin(pin: string): Promise<string> {
  return sha256Hex(`tu-inventario-pin::${pin.trim()}`);
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptDocumentJson(
  doc: TuInventarioDocument,
  password: string
): Promise<EncryptedInventarioEnvelope> {
  if (!crypto?.subtle) {
    throw new Error('El cifrado AES-256 requiere un contexto seguro del navegador (HTTPS o localhost).');
  }
  const iterations = 150000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, iterations);

  const plaintext = new TextEncoder().encode(JSON.stringify(doc));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    plaintext
  );

  return {
    app: 'TuInventarioWeb',
    encrypted: true,
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encryptedBuffer)),
    exportedAt: new Date().toISOString()
  };
}

export async function decryptDocumentJson(
  envelope: EncryptedInventarioEnvelope,
  password: string
): Promise<unknown> {
  if (!crypto?.subtle) {
    throw new Error('El descifrado AES-256 requiere un contexto seguro del navegador (HTTPS o localhost).');
  }
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const key = await deriveAesKey(password, salt, envelope.iterations || 150000);

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ciphertext as unknown as BufferSource
    );
    const jsonStr = new TextDecoder().decode(decryptedBuffer);
    return JSON.parse(jsonStr);
  } catch {
    throw new Error('Contraseña incorrecta o archivo cifrado dañado.');
  }
}
