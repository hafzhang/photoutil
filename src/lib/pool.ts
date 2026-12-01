import type { ProcessRequest, ProcessResult } from './worker/types';

interface Job {
  req: ProcessRequest;
  transfer: Transferable[];
  resolve: (result: ProcessResult) => void;
  reject: (error: unknown) => void;
}

const isIOS =
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/**
 * WASM 编解码 worker 池。
 * iOS Safari 的 canvas 内存限制最容易出问题，因此 iOS 上强制串行（并发 1）。
 */
export class CodecPool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Job[] = [];
  private inFlight = new Map<Worker, Job>();
  private nextId = 1;

  constructor(private readonly size = CodecPool.defaultSize()) {
    for (let i = 0; i < size; i += 1) this.spawn();
  }

  static defaultSize(): number {
    if (typeof navigator === 'undefined') return 2;
    if (isIOS) return 1;
    const hc = navigator.hardwareConcurrency || 2;
    return Math.max(1, Math.min(4, hc));
  }

  private spawn(): Worker {
    const worker = new Worker(new URL('./worker/codec.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<ProcessResult>) => this.onMessage(worker, event.data);
    worker.onerror = (event) => this.onError(worker, event);
    this.workers.push(worker);
    this.idle.push(worker);
    return worker;
  }

  private onMessage(worker: Worker, result: ProcessResult) {
    const job = this.inFlight.get(worker);
    this.inFlight.delete(worker);
    if (job) job.resolve(result);
    this.idle.push(worker);
    this.dispatch();
  }

  private onError(worker: Worker, event: ErrorEvent) {
    const job = this.inFlight.get(worker);
    this.inFlight.delete(worker);
    if (job) job.reject(event.error ?? new Error(event.message || 'Worker error'));
    // 该 worker 可能已损坏，重建一个补位
    this.workers = this.workers.filter((w) => w !== worker);
    this.idle = this.idle.filter((w) => w !== worker);
    try {
      worker.terminate();
    } catch {
      /* noop */
    }
    this.spawn();
    this.dispatch();
  }

  private dispatch() {
    while (this.queue.length && this.idle.length) {
      const worker = this.idle.pop()!;
      const job = this.queue.shift()!;
      this.inFlight.set(worker, job);
      worker.postMessage(job.req, job.transfer);
    }
  }

  run(input: Omit<ProcessRequest, 'id'>): Promise<ProcessResult> {
    const req: ProcessRequest = { id: this.nextId++, ...input };
    return new Promise<ProcessResult>((resolve, reject) => {
      const job: Job = { req, transfer: [req.buffer], resolve, reject };
      const worker = this.idle.pop();
      if (worker) {
        this.inFlight.set(worker, job);
        worker.postMessage(req, job.transfer);
      } else {
        this.queue.push(job);
      }
    });
  }

  destroy() {
    for (const worker of this.workers) worker.terminate();
    this.workers = [];
    this.idle = [];
    this.queue = [];
    this.inFlight.clear();
  }
}

let shared: CodecPool | null = null;

export function getPool(): CodecPool {
  if (!shared) shared = new CodecPool();
  return shared;
}
