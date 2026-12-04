import crypto from 'node:crypto';

export const CURRENT_VERSION = 0x01;
export const VERSION_LEN = 1;
export const SALT_LEN = 16;
export const NONCE_LEN = 12;
export const AUTH_TAG_LEN = 16;
export const MIN_ENCRYPTED_LEN = VERSION_LEN + SALT_LEN + NONCE_LEN + AUTH_TAG_LEN;

// Mobile-optimized KDF parameters inspired by sec_crypto::secure_mobile_params
export const MOBILE_KDF_PARAMS = {
  N: 16384, // 16 MiB memory footprint safe for constrained hardware
  r: 8,
  p: 1,
  keyLen: 32,
};

export function deriveKey(password: string | Buffer, salt: Buffer): Buffer {
  if (salt.length < SALT_LEN) {
    throw new Error('Invalid salt length for key derivation');
  }
  return crypto.scryptSync(password, salt, MOBILE_KDF_PARAMS.keyLen, {
    N: MOBILE_KDF_PARAMS.N,
    r: MOBILE_KDF_PARAMS.r,
    p: MOBILE_KDF_PARAMS.p,
  });
}

export function encryptPayload<T>(data: T, password: string, aadPath: string): Buffer {
  const serialized = Buffer.from(JSON.stringify(data), 'utf8');
  const salt = crypto.randomBytes(SALT_LEN);
  const nonce = crypto.randomBytes(NONCE_LEN);
  const key = deriveKey(password, salt);

  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(aadPath, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(serialized), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return Buffer.concat([
      Buffer.from([CURRENT_VERSION]),
      salt,
      nonce,
      authTag,
      ciphertext,
    ]);
  } finally {
    // Zeroize sensitive buffers from memory
    key.fill(0);
    serialized.fill(0);
  }
}

export function decryptPayload<T>(encryptedData: Buffer, password: string, aadPath: string): T {
  if (encryptedData.length < MIN_ENCRYPTED_LEN) {
    throw new Error('Encrypted payload is truncated or malformed');
  }

  const version = encryptedData[0];
  if (version !== CURRENT_VERSION) {
    throw new Error(`Unsupported vault version: ${version}`);
  }

  const salt = encryptedData.subarray(VERSION_LEN, VERSION_LEN + SALT_LEN);
  const nonce = encryptedData.subarray(VERSION_LEN + SALT_LEN, VERSION_LEN + SALT_LEN + NONCE_LEN);
  const authTag = encryptedData.subarray(
    VERSION_LEN + SALT_LEN + NONCE_LEN,
    VERSION_LEN + SALT_LEN + NONCE_LEN + AUTH_TAG_LEN
  );
  const ciphertext = encryptedData.subarray(VERSION_LEN + SALT_LEN + NONCE_LEN + AUTH_TAG_LEN);

  const key = deriveKey(password, salt);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAAD(Buffer.from(aadPath, 'utf8'));
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const json = decrypted.toString('utf8');
    decrypted.fill(0);
    return JSON.parse(json) as T;
  } finally {
    key.fill(0);
  }
}

export function runKdfBenchmark(iterations = 5): {
  algorithm: string;
  params: typeof MOBILE_KDF_PARAMS;
  iterations: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
} {
  const timings: number[] = [];
  const sampleSalt = crypto.randomBytes(SALT_LEN);

  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const key = deriveKey('benchmark_mobile_passphrase', sampleSalt);
    const elapsed = performance.now() - start;
    key.fill(0);
    timings.push(elapsed);
  }

  const sum = timings.reduce((a, b) => a + b, 0);
  return {
    algorithm: 'Scrypt-Mobile (AES-256-GCM Key Derivation)',
    params: MOBILE_KDF_PARAMS,
    iterations,
    avgMs: Number((sum / timings.length).toFixed(3)),
    minMs: Number(Math.min(...timings).toFixed(3)),
    maxMs: Number(Math.max(...timings).toFixed(3)),
  };
}
