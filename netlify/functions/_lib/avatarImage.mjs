// Server-side profile picture validation. The declared content
// type is never trusted on its own: the bytes must carry the magic
// signature and basic structure of the declared format (JPEG SOI/EOI
// with a start-of-frame segment, PNG signature + IHDR + IEND, WebP
// RIFF/WEBP container with a VP8 chunk and a consistent RIFF size),
// and the pixel dimensions must be sane so a tiny file cannot claim
// an enormous canvas. This rejects renamed files, truncated images
// and polyglot payloads before anything reaches storage.

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_DIMENSION = 8192;
const MAX_PIXELS = 40_000_000;

function dimensionsOk(width, height) {
  return (
    Number.isInteger(width) && Number.isInteger(height) &&
    width >= 1 && height >= 1 &&
    width <= MAX_DIMENSION && height <= MAX_DIMENSION &&
    width * height <= MAX_PIXELS
  );
}

function inspectJpeg(bytes) {
  if (bytes.length < 4) return null;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  // Must end with the EOI marker; trailing payload after it is a
  // classic polyglot carrier, so it is rejected, not ignored.
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9)
    return null;
  // Walk segments to the start-of-frame for dimensions. Entropy
  // data after SOS is not parsed; the SOF always precedes it.
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    let marker = bytes[offset + 1];
    // Skip fill bytes and standalone markers (RSTn, TEM).
    while (marker === 0xff && offset + 2 < bytes.length) {
      offset += 1;
      marker = bytes[offset + 1];
    }
    if (marker === 0xd9) break; // EOI before any frame: not an image.
    if (marker >= 0xd0 && marker <= 0xd7) { offset += 2; continue; }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) return null;
    const isSof =
      marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (length < 7) return null;
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      return dimensionsOk(width, height) ? { width, height } : null;
    }
    if (marker === 0xda) return null; // SOS before SOF: malformed.
    offset += 2 + length;
  }
  return null;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function inspectPng(bytes) {
  // Signature (8) + IHDR chunk (25) + IEND chunk (12) minimum.
  if (bytes.length < 45) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // First chunk must be a 13-byte IHDR.
  if (view.getUint32(8) !== 13) return null;
  if (String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return null;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!dimensionsOk(width, height)) return null;
  // Last chunk must be the empty IEND with its fixed CRC; anything
  // appended after it is rejected.
  const tail = bytes.slice(bytes.length - 12);
  const expected = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  if (!expected.every((byte, i) => tail[i] === byte)) return null;
  return { width, height };
}

function inspectWebp(bytes) {
  if (bytes.length < 21) return null;
  const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 12) !== 'WEBP') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // RIFF size counts everything after its own 8-byte header (with
  // one pad byte for odd sizes); a mismatch means truncation or an
  // appended payload.
  const riffSize = view.getUint32(4, true);
  if (riffSize + 8 !== bytes.length && riffSize + 9 !== bytes.length)
    return null;
  const chunk = ascii(12, 16);
  if (chunk !== 'VP8 ' && chunk !== 'VP8L' && chunk !== 'VP8X') return null;
  const chunkSize = view.getUint32(16, true);
  if (20 + chunkSize > bytes.length) return null;
  if (chunk === 'VP8X') {
    if (chunkSize < 10 || bytes.length < 30) return null;
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return dimensionsOk(width, height) ? { width, height } : null;
  }
  if (chunk === 'VP8L') {
    // Lossless header: 0x2f signature, then 14-bit width-1/height-1.
    if (bytes.length < 25 || bytes[20] !== 0x2f) return null;
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return dimensionsOk(width, height) ? { width, height } : null;
  }
  // Lossy VP8: frame tag (3), start code 9d 01 2a, then 14-bit
  // dimensions with 2 scale bits each.
  if (bytes.length < 30) return null;
  if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a)
    return null;
  const width = view.getUint16(26, true) & 0x3fff;
  const height = view.getUint16(28, true) & 0x3fff;
  return dimensionsOk(width, height) ? { width, height } : null;
}

const INSPECTORS = {
  'image/jpeg': inspectJpeg,
  'image/png': inspectPng,
  'image/webp': inspectWebp,
};

// Returns { ok: true, contentType, extension, width, height } or
// { ok: false, error } with a client-safe message.
export function validateAvatarImage(bytes, declaredContentType) {
  const contentType = String(declaredContentType || '')
    .split(';')[0].trim().toLowerCase();
  if (!AVATAR_TYPES[contentType]) {
    return { ok: false, error: 'Choose a JPEG, PNG or WebP image.' };
  }
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'Choose a JPEG, PNG or WebP image.' };
  }
  if (bytes.length > AVATAR_MAX_BYTES) {
    return { ok: false, error: 'Profile photo must be no larger than 2 MB.' };
  }
  const inspected = INSPECTORS[contentType](bytes);
  if (!inspected) {
    return {
      ok: false,
      error: 'That file is not a valid JPEG, PNG or WebP image.',
    };
  }
  return {
    ok: true,
    contentType,
    extension: AVATAR_TYPES[contentType],
    width: inspected.width,
    height: inspected.height,
  };
}

// A stored avatar_path is only ever trusted when it points inside
// the owner's own folder with the exact shape this feature writes,
// so a tampered metadata value cannot make cleanup or signing touch
// another user's object.
export function isOwnAvatarPath(path, userId) {
  if (typeof path !== 'string' || typeof userId !== 'string') return false;
  const pattern = new RegExp(
    `^${userId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`
  );
  return pattern.test(path);
}
