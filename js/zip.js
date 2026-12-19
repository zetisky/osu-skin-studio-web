// Zero-dependency .osk / .zip reader and writer for browser use.
// Uses Central Directory sizes (safe for data descriptor / bit 3 ZIPs)
// and native DecompressionStream('deflate-raw') for Deflate entries.

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function sanitizeZipPath(rawName) {
  if (!rawName) return null;
  let s = rawName.replace(/\\/g, '/').replace(/\0/g, '');
  // Strip Windows drive prefix if any
  s = s.replace(/^[a-zA-Z]:/, '');
  // Strip leading slashes
  s = s.replace(/^\/+/, '');
  if (!s || s.endsWith('/')) return null;
  const parts = s.split('/').filter((p) => p.length > 0 && p !== '.');
  if (parts.length === 0) return null;
  if (parts.some((p) => p === '..')) return null;
  return parts.join('/');
}

function stripSingleRootFolder(entries) {
  if (entries.length === 0) return entries;
  // Find skin.ini depth first
  let skinIniPrefix = null;
  for (const e of entries) {
    const lower = e.cleanName.toLowerCase();
    if (lower === 'skin.ini') {
      skinIniPrefix = '';
      break;
    }
    if (lower.endsWith('/skin.ini')) {
      const idx = e.cleanName.lastIndexOf('/');
      const candidate = e.cleanName.slice(0, idx + 1);
      if (skinIniPrefix === null || candidate.length < skinIniPrefix.length) {
        skinIniPrefix = candidate;
      }
    }
  }
  if (skinIniPrefix) {
    return entries
      .filter((e) => e.cleanName.startsWith(skinIniPrefix))
      .map((e) => ({
        ...e,
        cleanName: e.cleanName.slice(skinIniPrefix.length),
      }))
      .filter((e) => e.cleanName.length > 0);
  }

  // Otherwise check if all files share one top-level folder
  const firstSlash = entries[0].cleanName.indexOf('/');
  if (firstSlash > 0) {
    const prefix = entries[0].cleanName.slice(0, firstSlash + 1);
    if (entries.every((e) => e.cleanName.startsWith(prefix))) {
      return entries.map((e) => ({
        ...e,
        cleanName: e.cleanName.slice(prefix.length),
      }));
    }
  }
  return entries;
}

async function inflateRaw(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Seu navegador não suporta DecompressionStream para ler arquivos .osk compactados.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  ini: 'text/plain',
  txt: 'text/plain',
  json: 'application/json',
};

function guessMime(name) {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  const ext = name.slice(dot + 1).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function findEocdOffset(view, len) {
  const minOffset = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

const MAX_ENTRIES = 2500;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;

/**
 * Parse a .osk / .zip ArrayBuffer into Map<lowercaseRelPath, { name, blob }>.
 */
export async function parseZip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(view, bytes.length);
  if (eocdOffset < 0) {
    throw new Error('Arquivo inválido: não é um .osk ou .zip válido (EOCD ausente).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  if (totalEntries > MAX_ENTRIES) {
    throw new Error(`Arquivo excede o limite de segurança (${MAX_ENTRIES} entradas).`);
  }
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const utf8Decoder = new TextDecoder('utf-8');
  const latin1Decoder = new TextDecoder('iso-8859-1');

  const rawEntries = [];
  let ptr = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > bytes.length) break;
    if (view.getUint32(ptr, true) !== 0x02014b50) break;

    const flags = view.getUint16(ptr + 8, true);
    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
    const isUtf8 = (flags & 0x0800) !== 0;
    const rawName = (isUtf8 ? utf8Decoder : latin1Decoder).decode(nameBytes);

    ptr += 46 + nameLen + extraLen + commentLen;

    if (uncompressedSize > MAX_FILE_BYTES) {
      throw new Error('Um arquivo dentro do .osk excede o limite de segurança (50 MB).');
    }

    const cleanName = sanitizeZipPath(rawName);
    if (!cleanName) continue;

    rawEntries.push({
      cleanName,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  const normalizedEntries = stripSingleRootFolder(rawEntries);
  const result = new Map();
  let totalUncompressed = 0;

  for (const entry of normalizedEntries) {
    const lho = entry.localHeaderOffset;
    if (lho + 30 > bytes.length) continue;
    if (view.getUint32(lho, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(lho + 26, true);
    const localExtraLen = view.getUint16(lho + 28, true);
    const dataStart = lho + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > bytes.length) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    let outBytes;
    if (entry.method === 0) {
      outBytes = slice.slice();
    } else if (entry.method === 8) {
      outBytes = await inflateRaw(slice);
    } else {
      // Unsupported compression method, skip silently
      continue;
    }

    if (outBytes.length > MAX_FILE_BYTES) {
      throw new Error('Um arquivo descompactado excede o limite de segurança (50 MB).');
    }
    totalUncompressed += outBytes.length;
    if (totalUncompressed > MAX_TOTAL_BYTES) {
      throw new Error('O conteúdo total do .osk excede o limite de segurança (250 MB).');
    }

    const blob = new Blob([outBytes], { type: guessMime(entry.cleanName) });
    result.set(entry.cleanName.toLowerCase(), { name: entry.cleanName, blob });
  }

  return result;
}

function getDosTimeDate(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Build a valid Store (method 0) ZIP/OSK Blob from entries:
 * Array<{ name: string, data: Uint8Array | Blob | ArrayBuffer | string }>
 */
export async function buildZip(entries) {
  const utf8 = new TextEncoder();
  const { dosTime, dosDate } = getDosTimeDate();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const item of entries) {
    const cleanName = sanitizeZipPath(item.name);
    if (!cleanName) continue;
    const nameBytes = utf8.encode(cleanName);

    let dataBytes;
    if (item.data instanceof Uint8Array) {
      dataBytes = item.data;
    } else if (item.data instanceof ArrayBuffer) {
      dataBytes = new Uint8Array(item.data);
    } else if (typeof item.data === 'string') {
      dataBytes = utf8.encode(item.data);
    } else if (item.data && typeof item.data.arrayBuffer === 'function') {
      dataBytes = new Uint8Array(await item.data.arrayBuffer());
    } else {
      continue;
    }

    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 + nameLen)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);      // version needed
    lv.setUint16(6, 0x0800, true);  // UTF-8 flag
    lv.setUint16(8, 0, true);       // store
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);      // extra len
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central Directory Header (46 + nameLen)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);      // version made by
    cv.setUint16(6, 20, true);      // version needed
    cv.setUint16(8, 0x0800, true);  // UTF-8 flag
    cv.setUint16(10, 0, true);      // store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);      // extra len
    cv.setUint16(32, 0, true);      // comment len
    cv.setUint16(34, 0, true);      // disk number
    cv.setUint16(36, 0, true);      // internal attrs
    cv.setUint32(38, 0, true);      // external attrs
    cv.setUint32(42, offset, true); // local header offset
    cdh.set(nameBytes, 46);

    cdParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const part of cdParts) cdSize += part.length;

  const count = cdParts.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...cdParts, eocd], { type: 'application/octet-stream' });
}
