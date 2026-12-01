import { useCallback, useEffect, useRef, useState } from 'react';
import { processImage, compressToTarget } from '../../lib/compress';
import { detectMime, formatBytes, outputName, percentSaved } from '../../lib/format';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';

export interface ImageToolProps {
  /** 允许的输入 MIME 列表 */
  accept: string[];
  /** 目标 MIME；'same' 表示保持源格式（纯压缩场景） */
  targetMime: string | 'same';
  /** 输出文件名后缀，如 -compressed */
  nameSuffix?: string;
  /** 是否显示质量滑块 */
  showQuality?: boolean;
  /** 是否显示压缩档位（不压缩 / 轻度 / 普通 / 强力 / 极强） */
  showStrength?: boolean;
  /** 是否显示最长边限制 */
  showResize?: boolean;
  /** 是否显示目标体积输入（让用户指定想压到多大） */
  showTargetSize?: boolean;
  /** 档位默认值 */
  defaultStrength?: StrengthId;
  defaultQuality?: number;
  dropLabel?: string;
  dropHint?: string;
}

type Status = 'processing' | 'done' | 'error';

interface Item {
  id: number;
  file: File;
  srcMime: string;
  status: Status;
  originalSize: number;
  outSize?: number;
  width?: number;
  height?: number;
  url?: string;
  fileName?: string;
  error?: string;
}

const RESIZE_OPTIONS = [
  { value: '', label: 'Original size' },
  { value: '2560', label: 'Max 2560 px' },
  { value: '1920', label: 'Max 1920 px' },
  { value: '1280', label: 'Max 1280 px' },
  { value: '800', label: 'Max 800 px' },
];

type StrengthId = 'none' | 'light' | 'normal' | 'strong' | 'extreme';

/** 压缩档位：质量 + 最长边上限，PNG 无损时靠缩尺寸生效；none 表示只转换不压缩 */
const STRENGTHS: Array<{
  id: StrengthId;
  label: string;
  quality: number;
  maxEdge?: number;
  hint: string;
}> = [
  { id: 'none', label: 'None', quality: 100, hint: 'No compression — convert at full quality.' },
  { id: 'light', label: 'Light', quality: 85, maxEdge: 2560, hint: 'Mild compression, barely visible change.' },
  { id: 'normal', label: 'Normal', quality: 72, maxEdge: 1920, hint: 'Balanced — recommended.' },
  { id: 'strong', label: 'Strong', quality: 55, maxEdge: 1440, hint: 'Much smaller, slight softness.' },
  { id: 'extreme', label: 'Extreme', quality: 35, maxEdge: 1080, hint: 'Smallest files, visible loss.' },
];

function triggerDownload(url: string, fileName: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function ImageTool({
  accept,
  targetMime,
  nameSuffix = '',
  showQuality = false,
  showStrength = false,
  showResize = false,
  showTargetSize = true,
  defaultStrength = 'normal',
  defaultQuality = 75,
  dropLabel = 'Drop images here, or click to choose files',
  dropHint = 'JPG, PNG and WebP supported. Processed locally — nothing is uploaded.',
}: ImageToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [quality, setQuality] = useState(defaultQuality);
  const [strength, setStrength] = useState<StrengthId>(defaultStrength);
  const [maxEdge, setMaxEdge] = useState<number | undefined>();
  const [targetSize, setTargetSize] = useState<string>('');
  const [targetUnit, setTargetUnit] = useState<'KB' | 'MB'>('KB');
  const [dragging, setDragging] = useState(false);
  const [zipping, setZipping] = useState(false);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  // 防止并发重处理时旧结果覆盖新结果
  const runTokenRef = useRef(0);
  // addFiles 是只依赖 accept 的稳定回调，用 ref 拿到最新的 runOne（含最新质量/尺寸/目标体积）
  const runOneRef = useRef<(item: Item, token: number) => Promise<void>>(() => Promise.resolve());

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const track = (url: string) => urlsRef.current.add(url);

  const targetBytes = useCallback(() => {
    const n = Number(targetSize);
    if (!n || n <= 0) return undefined;
    return Math.round(n * (targetUnit === 'MB' ? 1024 * 1024 : 1024));
  }, [targetSize, targetUnit]);

  const runOne = useCallback(
    async (item: Item, token: number) => {
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: 'processing', error: undefined } : i)),
      );
      try {
        const buffer = await item.file.arrayBuffer();
        const target = targetMime === 'same' ? item.srcMime : targetMime;
        const tb = targetBytes();
        const preset = STRENGTHS.find((option) => option.id === strength) ?? STRENGTHS[1];

        // 目标体积优先：此时忽略强度档位，只保留用户显式选择的 Resize 上限
        const caps: number[] = [];
        if (!tb && showStrength && preset.maxEdge) caps.push(preset.maxEdge);
        if (showResize && maxEdge) caps.push(maxEdge);
        const effectiveMaxEdge = caps.length ? Math.min(...caps) : undefined;

        const usedQuality = tb
          ? undefined
          : showStrength
            ? preset.quality
            : showQuality
              ? quality
              : undefined;
        let result: Awaited<ReturnType<typeof processImage>>;

        if (tb) {
          const t = await compressToTarget(
            { buffer, srcMime: item.srcMime, targetMime: target, maxEdge: effectiveMaxEdge },
            tb,
          );
          result = t.result;
        } else {
          result = await processImage({
            buffer,
            srcMime: item.srcMime,
            targetMime: target,
            quality: usedQuality,
            maxEdge: effectiveMaxEdge,
          });

          // 每一档都必须真的变小：预设参数没压下来（体积没减甚至变大）时逐级加强
          if (
            showStrength &&
            strength !== 'none' &&
            result.ok &&
            result.data &&
            result.data.byteLength >= item.originalSize
          ) {
            const lossy = target === 'image/jpeg' || target === 'image/webp';
            let nextQuality = usedQuality;
            let nextEdge = effectiveMaxEdge;
            for (let step = 0; step < 4; step += 1) {
              if (lossy) {
                nextQuality = Math.max(40, Math.round((nextQuality ?? 75) * 0.85));
              } else {
                const longest = Math.max(result.width ?? 0, result.height ?? 0);
                nextEdge = Math.max(320, Math.floor((nextEdge ?? longest) * 0.9));
              }
              // 上一次的 buffer 已转移给 worker，重试需要重新读取
              const retry = await processImage({
                buffer: await item.file.arrayBuffer(),
                srcMime: item.srcMime,
                targetMime: target,
                quality: nextQuality,
                maxEdge: nextEdge,
              });
              if (!retry.ok || !retry.data) break;
              result = retry;
              if (retry.data.byteLength < item.originalSize) break;
            }
          }
        }

        if (token !== runTokenRef.current) return; // 已被新的设置覆盖
        if (!result.ok || !result.data || !result.mime) {
          throw new Error(result.error || 'Processing failed');
        }
        const blob = new Blob([result.data], { type: result.mime });
        const url = URL.createObjectURL(blob);
        track(url);
        setItems((prev) =>
          prev.map((i) => {
            if (i.id !== item.id) return i;
            if (i.url) URL.revokeObjectURL(i.url);
            return {
              ...i,
              status: 'done',
              outSize: blob.size,
              width: result.width,
              height: result.height,
              url,
              fileName: outputName(i.file.name, result.mime!, nameSuffix),
            };
          }),
        );
      } catch (err) {
        if (token !== runTokenRef.current) return;
        setItems((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? { ...i, status: 'error', error: err instanceof Error ? err.message : String(err) }
              : i,
          ),
        );
      }
    },
    [quality, strength, maxEdge, targetMime, nameSuffix, showQuality, showStrength, showResize, targetBytes],
  );

  useEffect(() => {
    runOneRef.current = runOne;
  }, [runOne]);

  // 当质量/强度/尺寸/目标体积变化时，重新处理所有已完成的项（防抖 250ms）
  useEffect(() => {
    if (items.length === 0) return;
    const handle = window.setTimeout(() => {
      runTokenRef.current += 1;
      const token = runTokenRef.current;
      for (const item of items) void runOne(item, token);
    }, 250);
    return () => window.clearTimeout(handle);
    // 只在控件值变化时触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, strength, maxEdge, targetSize, targetUnit]);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const added: Item[] = [];
      for (const file of Array.from(incoming)) {
        const mime = detectMime(file);
        if (!mime || !accept.includes(mime)) continue;
        added.push({
          id: nextId.current++,
          file,
          srcMime: mime,
          status: 'processing',
          originalSize: file.size,
        });
      }
      if (!added.length) return;
      setItems((prev) => [...prev, ...added]);
      runTokenRef.current += 1;
      const token = runTokenRef.current;
      for (const item of added) void runOneRef.current(item, token);
    },
    [accept],
  );

  const removeItem = (id: number) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.url) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearAll = () => {
    setItems((prev) => {
      for (const item of prev) if (item.url) URL.revokeObjectURL(item.url);
      return [];
    });
  };

  const downloadAll = async () => {
    const done = items.filter((i) => i.status === 'done' && i.url && i.fileName);
    if (!done.length) return;
    if (done.length === 1) {
      triggerDownload(done[0].url!, done[0].fileName!);
      return;
    }
    setZipping(true);
    try {
      const { zipSync } = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      for (const item of done) {
        let name = item.fileName!;
        if (used.has(name)) {
          const dot = name.lastIndexOf('.');
          const base = dot > 0 ? name.slice(0, dot) : name;
          const ext = dot > 0 ? name.slice(dot) : '';
          let n = 2;
          while (used.has(`${base}-${n}${ext}`)) n += 1;
          name = `${base}-${n}${ext}`;
        }
        used.add(name);
        const res = await fetch(item.url!);
        entries[name] = new Uint8Array(await res.arrayBuffer());
      }
      const zip = zipSync(entries);
      const blob = new Blob([zip], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, 'phototool-images.zip');
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setZipping(false);
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files);
  };

  const processing = items.some((i) => i.status === 'processing');
  const totalOriginal = items.reduce((sum, i) => sum + i.originalSize, 0);
  const totalOut = items.reduce((sum, i) => sum + (i.outSize ?? 0), 0);
  // 输出为 PNG（无损）时质量参数不起作用，强度只能靠缩尺寸生效
  const allLossless =
    items.length > 0 &&
    items.every((i) => (targetMime === 'same' ? i.srcMime : targetMime) === 'image/png');
  const activeStrength = STRENGTHS.find((option) => option.id === strength) ?? STRENGTHS[1];

  return (
    <Card className="tool-shell overflow-visible p-4 sm:p-6">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`dropzone flex cursor-pointer flex-col items-center justify-center px-6 py-12 text-center ${
          dragging ? 'is-drag' : ''
        }`}
      >
        <span
          className={`grid h-14 w-14 place-items-center rounded-2xl transition-all ${
            dragging
              ? 'bg-[var(--brand)] text-white scale-105'
              : 'bg-[var(--surface)] text-[var(--brand)] shadow-[var(--shadow-sm)]'
          }`}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 16V5m0 0L8 9m4-4l4 4"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <p className="mt-4 text-base font-semibold text-[var(--fg)]">{dropLabel}</p>
        <p className="mt-1 max-w-md text-sm text-[var(--muted)]">{dropHint}</p>
        <Button className="pointer-events-none mt-5" tabIndex={-1}>
          Choose files
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={accept.join(',')}
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {(showQuality || showStrength || showResize || showTargetSize) && (
        <div className="mt-4 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3">
          {showStrength && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[var(--muted)]">Compression level</span>
                {targetBytes() && (
                  <span className="text-xs text-[var(--muted)]">(ignored — target size active)</span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1">
                {STRENGTHS.map((option) => {
                  const active = option.id === strength;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStrength(option.id)}
                      className={`rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--brand-soft)] text-[var(--brand-dark)] shadow-[var(--shadow-sm)]'
                          : 'text-[var(--muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--muted)]">
                {targetBytes() ? 'Target size overrides the level.' : activeStrength.hint}
                {!targetBytes() && allLossless && strength !== 'none'
                  ? ' PNG is lossless, so levels mainly limit dimensions.'
                  : ''}
              </p>
            </div>
          )}
          {showQuality && (
            <label className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 whitespace-nowrap font-medium text-[var(--muted)]">Quality</span>
              <input
                type="range"
                min={1}
                max={100}
                value={quality}
                onChange={(event) => setQuality(Number(event.target.value))}
                className="w-40"
              />
              <span className="w-8 font-semibold tabular-nums text-[var(--fg)]">{quality}</span>
              {targetBytes() && (
                <span className="text-xs text-[var(--muted)]">(ignored — target size active)</span>
              )}
            </label>
          )}
          {showResize && (
            <label className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 whitespace-nowrap font-medium text-[var(--muted)]">Resize</span>
              <select
                value={maxEdge ?? ''}
                onChange={(event) =>
                  setMaxEdge(event.target.value ? Number(event.target.value) : undefined)
                }
                className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[var(--fg)]"
              >
                {RESIZE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {showTargetSize && (
            <label className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 whitespace-nowrap font-medium text-[var(--muted)]">Target size</span>
              <input
                type="number"
                min={1}
                placeholder="e.g. 500"
                value={targetSize}
                onChange={(event) => setTargetSize(event.target.value)}
                className="w-28 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[var(--fg)] focus:border-[var(--brand)] focus:outline-none"
              />
              <div className="flex overflow-hidden rounded-lg border border-[var(--line)]">
                {(['KB', 'MB'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setTargetUnit(u)}
                    className={`px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      targetUnit === u
                        ? 'bg-[var(--brand)] text-white'
                        : 'bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
              <span className="text-xs text-[var(--muted)]">
                {targetBytes()
                  ? `≈ ${formatBytes(targetBytes()!)} · overrides the level`
                  : 'optional — exact size'}
              </span>
            </label>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-[var(--muted)]">
              {items.length} file{items.length > 1 ? 's' : ''}
              {totalOut > 0 && (
                <>
                  {' · '}
                  <span className="font-medium text-[var(--fg)]">
                    {formatBytes(totalOriginal)} → {formatBytes(totalOut)} (
                    {percentSaved(totalOriginal, totalOut)}% smaller)
                  </span>
                </>
              )}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={clearAll}>
                Clear
              </Button>
              <Button
                type="button"
                onClick={downloadAll}
                disabled={processing || zipping || !items.some((i) => i.status === 'done')}
              >
                {zipping ? 'Zipping…' : items.length > 1 ? 'Download all' : 'Download'}
              </Button>
            </div>
          </div>

          <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
            {items.map((item) => {
              const saved = item.outSize ? percentSaved(item.originalSize, item.outSize) : 0;
              return (
                <li key={item.id} className="flex items-center gap-3 px-3.5 py-3 text-sm">
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
                      item.status === 'error'
                        ? 'bg-red-50 text-red-500'
                        : 'bg-[var(--brand-soft)] text-[var(--brand)]'
                    }`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <rect x="3" y="4.5" width="18" height="15" rx="3" stroke="currentColor" strokeWidth="1.8" />
                      <circle cx="9" cy="10" r="1.5" fill="currentColor" />
                      <path d="M5 16.5l3.8-3.8a1.4 1.4 0 0 1 2 0L14 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[var(--fg)]">{item.file.name}</p>
                    <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                      {item.status === 'processing' && 'Processing…'}
                      {item.status === 'error' && (
                        <span className="text-red-600">{item.error || 'Failed'}</span>
                      )}
                      {item.status === 'done' && (
                        <>
                          {formatBytes(item.originalSize)} → {formatBytes(item.outSize ?? 0)}
                          {item.width && item.height && (
                            <span className="ml-2">
                              · {item.width}×{item.height}
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                  {item.status === 'done' && saved > 0 && (
                    <Badge variant="success" className="shrink-0">
                      -{saved}%
                    </Badge>
                  )}
                  {item.status === 'done' && item.url && (
                    <Button asChild variant="outline" size="sm" className="shrink-0">
                      <a href={item.url} download={item.fileName}>
                        Download
                      </a>
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    className="shrink-0 grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
