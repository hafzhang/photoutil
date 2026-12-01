export const IMAGE_MIME = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const;

export type ImageMime = (typeof IMAGE_MIME)[keyof typeof IMAGE_MIME];

export const SUPPORTED_MIMES: ImageMime[] = [IMAGE_MIME.jpeg, IMAGE_MIME.png, IMAGE_MIME.webp];

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function extFromMime(mime: string): string {
  return EXT[mime] ?? 'bin';
}

/** 由 MIME 或文件名后缀推断图片格式，识别不了返回 null */
export function detectMime(file: { type?: string; name?: string }): string | null {
  const type = (file.type || '').toLowerCase();
  if (SUPPORTED_MIMES.includes(type as ImageMime)) return type;

  const ext = (file.name || '').split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return IMAGE_MIME.jpeg;
    case 'png':
      return IMAGE_MIME.png;
    case 'webp':
      return IMAGE_MIME.webp;
    default:
      return null;
  }
}

export function baseName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function outputName(original: string, mime: string, suffix = ''): string {
  return `${baseName(original)}${suffix}.${extFromMime(mime)}`;
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / k ** i;
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function percentSaved(original: number, result: number): number {
  if (!original || result >= original) return 0;
  return Math.round((1 - result / original) * 100);
}
