export interface ProcessRequest {
  /** 调用方自增 id，用于匹配响应 */
  id: number;
  /** 原始文件字节 */
  buffer: ArrayBuffer;
  /** 源格式 MIME，如 image/jpeg */
  srcMime: string;
  /** 目标格式 MIME；等于 srcMime 即纯压缩 */
  targetMime: string;
  /** 有损格式质量 1-100 */
  quality?: number;
  /** 可选：最长边限制，超过则等比缩放 */
  maxEdge?: number;
}

export interface ProcessResult {
  id: number;
  ok: boolean;
  /** 处理后的字节（ok 为 true 时存在） */
  data?: ArrayBuffer;
  mime?: string;
  width?: number;
  height?: number;
  error?: string;
}
