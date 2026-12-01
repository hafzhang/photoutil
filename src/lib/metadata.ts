// exifr 的 Node 解析会落到 UMD 构建（无命名导出），因此延迟到运行时在浏览器里动态加载，
// 同时兼容 default / 命名导出两种形态。
async function loadExifr(): Promise<Record<string, (...args: any[]) => any>> {
  const mod: any = await import('exifr');
  return mod.default ?? mod;
}

export interface MetadataRow {
  label: string;
  value: string;
}

export interface MetadataReport {
  rows: MetadataRow[];
  gps: { latitude: number; longitude: number } | null;
  hasXmp: boolean;
  /** 是否检测到 C2PA / JUMBF 内容凭证（AI 生成标识常放这里） */
  hasC2pa: boolean;
  /** 原始解析结果的键数量，用于判断这张图到底有没有元数据 */
  fieldCount: number;
}

/** 只挑用户真正关心的字段，按拍摄 → 相机 → 隐私 的顺序展示 */
const CURATED: Array<[string, string]> = [
  ['DateTimeOriginal', 'Date taken'],
  ['CreateDate', 'Created'],
  ['ModifyDate', 'Modified'],
  ['Make', 'Camera make'],
  ['Model', 'Camera model'],
  ['LensModel', 'Lens'],
  ['LensInfo', 'Lens info'],
  ['FNumber', 'Aperture'],
  ['ExposureTime', 'Shutter speed'],
  ['ISO', 'ISO'],
  ['FocalLength', 'Focal length'],
  ['ExposureProgram', 'Exposure program'],
  ['Flash', 'Flash'],
  ['WhiteBalance', 'White balance'],
  ['Software', 'Software'],
  ['Artist', 'Artist'],
  ['Copyright', 'Copyright'],
  ['ColorSpace', 'Color space'],
  ['Orientation', 'Orientation'],
  ['ImageWidth', 'Image width'],
  ['ImageHeight', 'Image height'],
  ['XResolution', 'X resolution'],
  ['YResolution', 'Y resolution'],
  ['GPSLatitude', 'GPS latitude'],
  ['GPSLongitude', 'GPS longitude'],
  ['GPSAltitude', 'GPS altitude'],
  ['UserComment', 'User comment'],
];

function stringify(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().replace('T', ' ').slice(0, 19);
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function containsAscii(bytes: Uint8Array, needle: string): boolean {
  const target = needle.toLowerCase();
  const limit = bytes.length - target.length;
  for (let i = 0; i <= limit; i += 1) {
    let match = true;
    for (let j = 0; j < target.length; j += 1) {
      const code = bytes[i + j];
      // 只比较可打印 ASCII 的小写形式
      const lower = code >= 65 && code <= 90 ? code + 32 : code;
      if (lower !== target.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

export async function readMetadata(buffer: ArrayBuffer): Promise<MetadataReport> {
  const exifr = await loadExifr();
  let parsed: Record<string, unknown> | undefined;
  try {
    parsed = (await exifr.parse(buffer, {
      tiff: true,
      ifd0: true,
      exif: true,
      gps: true,
      xmp: true,
      iptc: true,
      icc: true,
      interop: true,
      jfif: true,
      translateValues: true,
      reviveValues: true,
    })) as Record<string, unknown> | undefined;
  } catch {
    parsed = undefined;
  }

  let coords: { latitude: number; longitude: number } | null = null;
  try {
    const g = await exifr.gps(buffer);
    if (g && typeof g.latitude === 'number' && typeof g.longitude === 'number') {
      coords = { latitude: g.latitude, longitude: g.longitude };
    }
  } catch {
    coords = null;
  }

  const rows: MetadataRow[] = [];
  if (parsed) {
    for (const [key, label] of CURATED) {
      const value = stringify(parsed[key]);
      if (value) rows.push({ label, value });
    }
  }
  if (coords) {
    rows.push({ label: 'GPS position', value: `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}` });
  }

  const bytes = new Uint8Array(buffer);
  return {
    rows,
    gps: coords,
    hasXmp: containsAscii(bytes, 'http://ns.adobe.com/xap/1.0/'),
    hasC2pa: containsAscii(bytes, 'c2pa') || containsAscii(bytes, 'jumbf'),
    fieldCount: parsed ? Object.keys(parsed).length : 0,
  };
}

/* ------------------------------------------------------------------ */
/* 元数据抹除：分格式精确剥离，不重新编码，因此不掉画质                */
/* ------------------------------------------------------------------ */

function stripJpeg(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a valid JPEG file.');
  const out: number[] = [0xff, 0xd8];
  // APP1 (EXIF/XMP) / APP11 (JUMBF,C2PA) / APP13 (IPTC) / COM / APP12
  const drop = new Set([0xe1, 0xeb, 0xed, 0xec, 0xfe]);
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('Malformed JPEG segment.');
    const marker = bytes[i + 1];
    if (marker === 0xda) {
      for (let k = i; k < bytes.length; k += 1) out.push(bytes[k]);
      break;
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      break;
    }
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    const end = i + 2 + length;
    if (end > bytes.length) throw new Error('Malformed JPEG segment length.');
    if (!drop.has(marker)) {
      for (let k = i; k < end; k += 1) out.push(bytes[k]);
    }
    i = end;
  }
  return new Uint8Array(out);
}

function stripPng(bytes: Uint8Array): Uint8Array {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) throw new Error('Not a valid PNG file.');
  }
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);
  const out: number[] = [...signature];
  let i = 8;
  while (i < bytes.length) {
    const length = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    const total = 12 + length; // length(4) + type(4) + data + crc(4)
    if (!drop.has(type)) {
      for (let k = i; k < i + total; k += 1) out.push(bytes[k]);
    }
    i += total;
    if (type === 'IEND') break;
  }
  return new Uint8Array(out);
}

function stripWebp(bytes: Uint8Array): Uint8Array {
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') throw new Error('Not a valid WebP file.');

  const parts: Array<{ id: string; data: Uint8Array }> = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const size = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
    const start = i + 8;
    const end = start + size;
    if (end > bytes.length) break;
    if (id !== 'EXIF' && id !== 'XMP ') {
      parts.push({ id, data: bytes.subarray(start, end) });
    }
    i = start + size + (size & 1);
  }

  let bodyLength = 4; // 'WEBP'
  for (const part of parts) bodyLength += 8 + part.data.length + (part.data.length & 1);

  const out = new Uint8Array(8 + bodyLength);
  const view = new DataView(out.buffer);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, bodyLength, true);
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  let offset = 12;
  for (const part of parts) {
    for (let k = 0; k < 4; k += 1) out[offset + k] = part.id.charCodeAt(k);
    view.setUint32(offset + 4, part.data.length, true);
    out.set(part.data, offset + 8);
    offset += 8 + part.data.length + (part.data.length & 1);
  }
  return out;
}

export function stripMetadata(buffer: ArrayBuffer, mime: string): ArrayBuffer {
  const bytes = new Uint8Array(buffer);
  let stripped: Uint8Array;
  switch (mime) {
    case 'image/jpeg':
      stripped = stripJpeg(bytes);
      break;
    case 'image/png':
      stripped = stripPng(bytes);
      break;
    case 'image/webp':
      stripped = stripWebp(bytes);
      break;
    default:
      throw new Error(`Metadata removal is not supported for ${mime}.`);
  }
  return stripped.buffer.slice(stripped.byteOffset, stripped.byteOffset + stripped.byteLength) as ArrayBuffer;
}
