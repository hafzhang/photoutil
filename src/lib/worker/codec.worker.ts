/// <reference lib="webworker" />
import type { ProcessRequest, ProcessResult } from './types';

// 用最小化的上下文类型，避免 DOM 与 webworker 两套 lib 的类型冲突
interface WorkerCtx {
  onmessage: ((e: MessageEvent<ProcessRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
const ctx = self as unknown as WorkerCtx;

type CodecModule = {
  encode?: (data: ImageData, options?: Record<string, unknown>) => Promise<ArrayBuffer>;
  decode?: (data: ArrayBuffer, options?: Record<string, unknown>) => Promise<ImageData>;
};

const LOADERS: Record<string, () => Promise<CodecModule>> = {
  'image/jpeg': () => import('@jsquash/jpeg') as Promise<CodecModule>,
  'image/png': () => import('@jsquash/png') as Promise<CodecModule>,
  'image/webp': () => import('@jsquash/webp') as Promise<CodecModule>,
};

const cache = new Map<string, CodecModule>();

async function codec(mime: string): Promise<CodecModule> {
  const cached = cache.get(mime);
  if (cached) return cached;
  const load = LOADERS[mime];
  if (!load) throw new Error(`Unsupported format: ${mime}`);
  const mod = await load();
  cache.set(mime, mod);
  return mod;
}

function encodeOptions(mime: string, quality?: number): Record<string, unknown> {
  if (mime === 'image/jpeg') {
    return { quality: quality ?? 75, progressive: true, optimize_coding: true };
  }
  if (mime === 'image/webp') {
    return { quality: quality ?? 80 };
  }
  // PNG 为无损编码，不接受质量参数
  return {};
}

async function handle(req: ProcessRequest): Promise<ProcessResult> {
  const source = await codec(req.srcMime);
  if (!source.decode) throw new Error(`Cannot decode ${req.srcMime}`);

  // JPEG 常带 EXIF 方向标记（手机照片尤甚）。解码时按标记旋转到正向，
  // 否则重编码后方向标记丢失，图片会显示成横躺或倒置。
  let image = await source.decode(
    req.buffer,
    req.srcMime === 'image/jpeg' ? { preserveOrientation: true } : undefined,
  );

  if (req.maxEdge) {
    const longest = Math.max(image.width, image.height);
    if (longest > req.maxEdge) {
      const { default: resize } = (await import('@jsquash/resize')) as {
        default: (data: ImageData, options: Record<string, unknown>) => Promise<ImageData>;
      };
      const scale = req.maxEdge / longest;
      image = await resize(image, {
        width: Math.round(image.width * scale),
        height: Math.round(image.height * scale),
        method: 'lanczos3',
      });
    }
  }

  const target = await codec(req.targetMime);
  if (!target.encode) throw new Error(`Cannot encode ${req.targetMime}`);
  let out = await target.encode(image, encodeOptions(req.targetMime, req.quality));

  // PNG 再做一次无损优化，通常能把体积再压 5%~20%
  if (req.targetMime === 'image/png') {
    try {
      const { optimise } = (await import('@jsquash/oxipng')) as {
        optimise: (data: ArrayBuffer, options?: Record<string, unknown>) => Promise<ArrayBuffer>;
      };
      out = await optimise(out, { level: 2 });
    } catch {
      // 优化失败时保留编码结果即可
    }
  }

  return {
    id: req.id,
    ok: true,
    data: out,
    mime: req.targetMime,
    width: image.width,
    height: image.height,
  };
}

ctx.onmessage = async (event) => {
  const req = event.data;
  try {
    const result = await handle(req);
    ctx.postMessage(result, result.data ? [result.data] : []);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    ctx.postMessage({ id: req.id, ok: false, error: message } satisfies ProcessResult);
  }
};
