import { useEffect, useRef, useState } from 'react';
import { readMetadata, stripMetadata, type MetadataReport } from '../../lib/metadata';
import { detectMime, formatBytes, outputName } from '../../lib/format';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';

interface Loaded {
  file: File;
  mime: string;
  report: MetadataReport;
}

function triggerDownload(url: string, fileName: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function MetadataViewer() {
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleaned, setCleaned] = useState<{ fields: number; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 给已读取的图片生成预览缩略图，卸载或换图时释放
  useEffect(() => {
    if (!data) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(data.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [data]);

  const inspect = async (file: File) => {
    const mime = detectMime(file);
    if (!mime) {
      setError('Unsupported file. Please choose a JPG, PNG or WebP image.');
      return;
    }
    setLoading(true);
    setError(null);
    setCleaned(null);
    try {
      const buffer = await file.arrayBuffer();
      const report = await readMetadata(buffer);
      setData({ file, mime, report });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this image.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const removeAndDownload = async () => {
    if (!data) return;
    try {
      const buffer = await data.file.arrayBuffer();
      const stripped = stripMetadata(buffer, data.mime);
      const recheck = await readMetadata(stripped);
      const blob = new Blob([stripped], { type: data.mime });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, outputName(data.file.name, data.mime, '-clean'));
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setCleaned({ fields: recheck.fieldCount, size: blob.size });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove metadata from this file.');
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void inspect(file);
  };

  const report = data?.report;
  const hasAny = report ? report.rows.length > 0 || report.hasXmp || report.hasC2pa : false;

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
            <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </span>
        <p className="mt-4 text-base font-semibold text-[var(--fg)]">
          Drop a photo here to inspect its metadata
        </p>
        <p className="mt-1 max-w-md text-sm text-[var(--muted)]">
          Reads EXIF, GPS, XMP and C2PA in your browser — nothing is uploaded.
        </p>
        <Button className="pointer-events-none mt-5" tabIndex={-1}>
          Choose a photo
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void inspect(file);
            event.target.value = '';
          }}
        />
      </div>

      {loading && <p className="mt-4 text-sm text-[var(--muted)]">Reading metadata…</p>}
      {error && (
        <Alert variant="danger" className="mt-4">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
            <path d="M12 8v5m0 3h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <AlertTitle>Could not read this image</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {data && report && (
        <div className="mt-5">
          <div className="flex items-center gap-3">
            {previewUrl && (
              <img
                src={previewUrl}
                alt={`Preview of ${data.file.name}`}
                className="h-14 w-14 shrink-0 rounded-lg border border-[var(--line)] object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--fg)]">{data.file.name}</p>
              <p className="text-sm text-[var(--muted)]">
                {formatBytes(data.file.size)} · {data.mime}
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {report.gps && (
              <Alert variant="danger">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 21s-7-5.7-7-11a7 7 0 1114 0c0 5.3-7 11-7 11z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                  <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                <AlertTitle>GPS location found</AlertTitle>
                <AlertDescription>
                  Lat {report.gps.latitude}, Lon {report.gps.longitude}. Sharing this photo reveals where it was taken.
                </AlertDescription>
              </Alert>
            )}
            {report.hasXmp && (
              <Alert variant="warning">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 8v5m0 3h.01M10.3 3.9L2.5 17.4A1.5 1.5 0 003.8 20h16.4a1.5 1.5 0 001.3-2.6L13.7 3.9a1.5 1.5 0 00-2.6 0z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
                <AlertTitle>XMP data found</AlertTitle>
                <AlertDescription>
                  Embedded XMP metadata may contain author, copyright and editing history.
                </AlertDescription>
              </Alert>
            )}
            {report.hasC2pa && (
              <Alert variant="info">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
                <AlertTitle>C2PA / AI provenance found</AlertTitle>
                <AlertDescription>
                  Content credentials indicate how this image was created or edited.
                </AlertDescription>
              </Alert>
            )}
            {!hasAny && (
              <Alert variant="success">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <AlertTitle>No readable metadata</AlertTitle>
                <AlertDescription>This photo looks clean — no EXIF, GPS, XMP or C2PA found.</AlertDescription>
              </Alert>
            )}
          </div>

          {report.rows.length > 0 && (
            <dl className="mt-4 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] text-sm">
              {report.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex gap-4 border-b border-[var(--line)] px-3.5 py-2.5 last:border-b-0 odd:bg-[var(--surface-2)]"
                >
                  <dt className="w-40 shrink-0 text-[var(--muted)]">{row.label}</dt>
                  <dd className="min-w-0 break-words font-medium text-[var(--fg)]">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button type="button" onClick={removeAndDownload}>
              Remove all metadata &amp; download
            </Button>
            {cleaned && (
              <Alert variant="success" className="flex-1 min-w-[220px]">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <AlertTitle>Metadata removed</AlertTitle>
                <AlertDescription>
                  {cleaned.fields} fields left · {formatBytes(cleaned.size)}
                </AlertDescription>
              </Alert>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
