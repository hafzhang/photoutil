import { getPool } from './pool';
import type { ProcessRequest, ProcessResult } from './worker/types';

/** 单次处理请求（worker 透传） */
export function processImage(input: Omit<ProcessRequest, 'id'>): Promise<ProcessResult> {
  return getPool().run(input);
}

const QUALITY_FORMATS = new Set(['image/jpeg', 'image/webp']);
/** 允许缩到的最长边下限；再小就没有实际意义了 */
const MIN_EDGE = 16;
/** 单张图最多编码次数，避免极端目标下无限逼近 */
const MAX_ENCODES = 14;

interface TargetResult {
  result: ProcessResult;
  /** 实际达成的字节数 */
  size: number;
  /** 使用的质量（PNG 无损时为 undefined） */
  quality?: number;
  /** 使用的最长边 */
  maxEdge?: number;
}

/**
 * 压缩到目标字节数以下。
 * 策略：
 * 1. 原尺寸 + 最低质量（PNG 用无损）先探底；能达标就在质量维度二分，尽量选最高质量；
 * 2. 最低质量仍超标时，按“体积≈像素数（边长²）”估算所需边长并逐步逼近，直到达标；
 * 3. 尺寸确定后（JPEG/WebP）再二分质量，尽量保住画质；PNG 无质量参数，只缩尺寸。
 * 目标比最小边长能压到的还小时，返回能压出的最小结果。
 */
export async function compressToTarget(
  input: {
    buffer: ArrayBuffer;
    srcMime: string;
    targetMime: string;
    maxEdge?: number;
  },
  targetBytes: number,
): Promise<TargetResult> {
  const supportsQuality = QUALITY_FORMATS.has(input.targetMime);
  const minQuality = supportsQuality ? 1 : undefined;
  let encodes = 0;

  const encode = async (maxEdge?: number, quality?: number): Promise<TargetResult> => {
    encodes += 1;
    const result = await processImage({
      buffer: input.buffer.slice(0),
      srcMime: input.srcMime,
      targetMime: input.targetMime,
      quality,
      maxEdge,
    });
    if (!result.ok || !result.data) throw new Error(result.error || 'Processing failed');
    return { result, size: result.data.byteLength, quality, maxEdge };
  };

  /** 固定尺寸下二分质量，返回仍达标的最高可用质量 */
  const bestQualityAt = async (maxEdge: number | undefined, initial: TargetResult) => {
    if (!supportsQuality) return initial;
    let best = initial;
    let lo = 1;
    let hi = 100;
    while (lo <= hi && encodes < MAX_ENCODES) {
      const mid = Math.floor((lo + hi) / 2);
      const candidate = await encode(maxEdge, mid);
      if (candidate.size <= targetBytes) {
        best = candidate;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  };

  // 0) 有损格式先试最高质量（目标宽松时一次编码就能收工）
  if (supportsQuality) {
    const maxQuality = await encode(input.maxEdge, 100);
    if (maxQuality.size <= targetBytes) return maxQuality;
  }

  // 1) 原尺寸 + 最低质量探底
  const probe = await encode(input.maxEdge, minQuality);
  if (probe.size <= targetBytes) {
    return bestQualityAt(input.maxEdge, probe);
  }

  // 2) 体积超标，需要缩尺寸
  const sourceLongest = Math.max(probe.result.width ?? 0, probe.result.height ?? 0);
  const upper = Math.max(
    MIN_EDGE,
    Math.min(input.maxEdge ?? Number.POSITIVE_INFINITY, sourceLongest || input.maxEdge || 4096),
  );

  let edge = upper;
  let current = probe;
  let best: TargetResult | null = null;

  // 按面积模型逐步逼近：边长 ≈ 当前边长 × sqrt(目标/当前体积)
  while (encodes < MAX_ENCODES) {
    const ratio = Math.sqrt(targetBytes / current.size);
    let next = Math.floor(edge * Math.min(0.98, ratio * 0.98));
    if (next >= edge) next = Math.floor(edge * 0.7);
    next = Math.max(MIN_EDGE, Math.min(upper, next));
    if (next >= edge) {
      // 已经到最小边长了，尽力而为
      best = current;
      break;
    }
    edge = next;
    current = await encode(edge, minQuality);
    if (current.size <= targetBytes) {
      best = current;
      break;
    }
    if (edge <= MIN_EDGE) {
      best = current;
      break;
    }
  }

  if (!best) {
    // 次数用尽仍未达标：直接压到最小边长，尽量接近目标
    best = await encode(MIN_EDGE, minQuality);
  }

  // 3) 若尺寸压过头了，往回放大几次，尽量保住分辨率
  if (best.size <= targetBytes && best.maxEdge && best.maxEdge < upper) {
    let currentEdge = best.maxEdge;
    let currentSize = best.size;
    for (let i = 0; i < 2 && encodes < MAX_ENCODES; i += 1) {
      const grown = Math.min(
        upper,
        Math.floor(currentEdge * Math.sqrt(targetBytes / currentSize) * 0.98),
      );
      if (grown <= currentEdge) break;
      const candidate = await encode(grown, minQuality);
      if (candidate.size > targetBytes) break;
      best = candidate;
      currentEdge = grown;
      currentSize = candidate.size;
    }
  }

  // 4) 尺寸定下来后再把质量提到最高可用值
  if (best.size <= targetBytes) {
    return bestQualityAt(best.maxEdge, best);
  }
  return best;
}
