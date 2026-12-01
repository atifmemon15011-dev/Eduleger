import * as LocalAuthentication from 'expo-local-authentication';

import { api, ApiError } from './api';
import { enrollDevice, getDeviceId, readDeviceSecret } from './device';
import { messages } from './messages';

const BLOCK_BYTES = 64;
const IPAD = 0x36;
const OPAD = 0x5c;

function localError(error, message) {
  return new ApiError(0, { check: 'local', error, message });
}

// Hermes does not guarantee TextEncoder, and every value here is ASCII
// (base64url secret/challenge and a UUID), so encode UTF-8 by hand.
function utf8Bytes(text) {
  const bytes = [];
  for (let index = 0; index < text.length; index += 1) {
    let code = text.codePointAt(index);
    if (code > 0xffff) index += 1;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

async function sha256(bytes) {
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
  return out;
}

/**
 * HMAC-SHA256(secret, message) as lowercase hex - the same value the backend
 * computes with hmac.new(secret.encode(), message.encode(), sha256). Only the
 * block compression is done here; every hash comes from expo-crypto.
 */
export async function hmacSha256Hex(secret, message) {
  let key = utf8Bytes(secret);
  if (key.length > BLOCK_BYTES) key = await sha256(key);

  const innerPad = new Uint8Array(BLOCK_BYTES);
  const outerPad = new Uint8Array(BLOCK_BYTES);
  for (let index = 0; index < BLOCK_BYTES; index += 1) {
    const byte = key[index] ?? 0;
    innerPad[index] = byte ^ IPAD;
    outerPad[index] = byte ^ OPAD;
  }

  const payload = utf8Bytes(message);
  const innerInput = new Uint8Array(BLOCK_BYTES + payload.length);
  innerInput.set(innerPad, 0);
  innerInput.set(payload, BLOCK_BYTES);

  const innerHash = await sha256(innerInput);
  const outerInput = new Uint8Array(BLOCK_BYTES + innerHash.length);
  outerInput.set(outerPad, 0);
  outerInput.set(innerHash, BLOCK_BYTES);

  const digest = await sha256(outerInput);
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What this phone can offer on the Step 1 screen. */
export async function describeBiometrics() {
  const [hasHardware, enrolled, types] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]);
  return {
    hasHardware,
    enrolled,
    face: types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION),
    fingerprint: types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT),
    iris: types.includes(LocalAuthentication.AuthenticationType.IRIS),
  };
}

/**
 * Run the OS biometric prompt. LocalAuthentication cannot select a modality,
 * so the Face/Fingerprint buttons only decide which label the student tapped -
 * the platform prompts for whatever is enrolled.
 */
export async function authenticateBiometric() {
  let result;
  try {
    result = await LocalAuthentication.authenticateAsync({
      promptMessage: messages.attendance.verifyPrompt,
      cancelLabel: messages.attendance.cancel,
      fallbackLabel: '',
      // D4: the secret is released by biometrics, not by the device passcode.
      disableDeviceFallback: true,
    });
  } catch {
    throw localError('biometric_failed', messages.errors['local/biometric_failed']);
  }
  if (result.success) return;
  const cancelled = ['user_cancel', 'system_cancel', 'app_cancel', 'user_fallback']
    .includes(result.error);
  if (cancelled) {
    throw localError('biometric_cancelled', messages.errors['local/biometric_cancelled']);
  }
  if (['not_enrolled', 'not_available', 'passcode_not_set'].includes(result.error)) {
    throw localError('biometric_unavailable', messages.errors['local/biometric_unavailable']);
  }
  throw localError('biometric_failed', messages.errors['local/biometric_failed']);
}

/**
 * Step 1: biometric prompt -> read the secret -> single-use challenge ->
 * HMAC response -> 30 s identity token. The challenge is fetched after the
 * prompt so its short TTL is not spent while the student is authenticating.
 */
export async function verifyDeviceIdentity() {
  let deviceId = await getDeviceId();
  let secret = await readDeviceSecret();
  const attemptVerify = async (dId, sec) => {
    const challengeResponse = await api('/students/identity/challenge');
    const { challenge } = challengeResponse;
    if (typeof challenge !== 'string' || !challenge) {
      throw localError('challenge_missing', messages.errors['identity/challenge_expired']);
    }
    const response = await hmacSha256Hex(sec, `${challenge}:${dId}`);
    const result = await api('/students/verify-identity-device', {
      method: 'POST',
      body: { device_id: dId, challenge, response },
    });
    const reported = Number(result.expires_in ?? challengeResponse.expires_in);
    const expiresIn = Number.isFinite(reported) && reported > 0 ? reported : 30;
    return {
      token: result.verification_token,
      deviceId: dId,
      expiresAt: Date.now() + expiresIn * 1000,
      expiresIn,
    };
  };

  try {
    return await attemptVerify(deviceId, secret);
  } catch (err) {
    if (err?.error === 'device_not_registered' || err?.error === 'device_mismatch' || err?.error === 'not_enrolled') {
      await enrollDevice();
      deviceId = await getDeviceId();
      secret = await readDeviceSecret();
      return await attemptVerify(deviceId, secret);
    }
    throw err;
  }
}

/** The QR the instructor projects is compact JSON: {"session_id": 3, "nonce": "…"}. */
export function parseQrPayload(text) {
  try {
    const data = JSON.parse(text);
    if (
      data && Number.isInteger(data.session_id) && data.session_id > 0
      && typeof data.nonce === 'string' && data.nonce
    ) {
      return { sessionId: data.session_id, nonce: data.nonce };
    }
  } catch {
    /* not JSON - some other QR code */
  }
  return null;
}

/**
 * Step 2: POST /attendance/scan. QR scans send session_id + nonce; a typed
 * code sends numeric_code, with session_id only when the student filled it in
 * (the backend resolves a code alone to the one live session showing it).
 */
export async function submitAttendanceScan({
  token, deviceId, sessionId, nonce, numericCode,
}) {
  const body = { verification_token: token, device_id: deviceId };
  if (nonce) {
    body.session_id = sessionId;
    body.nonce = nonce;
  } else {
    body.numeric_code = numericCode;
    if (sessionId) body.session_id = sessionId;
  }
  return api('/attendance/scan', { method: 'POST', body });
}

export async function verifyFaceIdentity(base64Image) {
  const deviceId = await getDeviceId();
  const result = await api('/attendance/verify-identity', {
    method: 'POST',
    body: { face_image: base64Image },
  });
  const reported = Number(result.expires_in ?? 30);
  const expiresIn = Number.isFinite(reported) && reported > 0 ? reported : 30;
  return {
    token: result.verification_token,
    deviceId,
    expiresAt: Date.now() + expiresIn * 1000,
    expiresIn,
  };
}

export async function enrollStudentFace(base64Image) {
  return api('/student/enroll-face', {
    method: 'POST',
    body: { face_image: base64Image },
  });
}
