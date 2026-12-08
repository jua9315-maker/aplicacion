import {
  buildFragment,
  buildInitSegment,
  catBuffers,
  extractNalus,
  u32Bytes,
} from './fmp4Muxer';
import type { StreamRenderMode } from '../types/protocol';

interface MseState {
  ms: MediaSource | null;
  sb: SourceBuffer | null;
  queue: Uint8Array[];
  ready: boolean;
  key: boolean;
  seq: number;
  dts: number;
  dur: number;
  arr: Record<number, number>;
}

interface WebCodecsState {
  dec: VideoDecoder | null;
  csd: Uint8Array | null;
  key: boolean;
  ts: number;
  arr: Map<number, number>;
}

export interface StreamPlayerCallbacks {
  onModeChange: (mode: StreamRenderMode) => void;
  onFrameStats: (bytes: number) => void;
  onLatencySample: (ms: number) => void;
  onError: (message: string) => void;
}

function hex(n: number): string {
  return n.toString(16).padStart(2, '0');
}

export class StreamPlayer {
  private vid: HTMLVideoElement;
  private cv: HTMLCanvasElement;
  private img: HTMLImageElement;
  private cb: StreamPlayerCallbacks;
  private lastJpgUrl: string | null = null;
  private mode: StreamRenderMode = 'none';
  private liveEdgeTimer: number | null = null;

  private mse: MseState = {
    ms: null,
    sb: null,
    queue: [],
    ready: false,
    key: false,
    seq: 1,
    dts: 0,
    dur: 1,
    arr: {},
  };

  private wc: WebCodecsState = {
    dec: null,
    csd: null,
    key: false,
    ts: 0,
    arr: new Map(),
  };

  constructor(
    vid: HTMLVideoElement,
    cv: HTMLCanvasElement,
    img: HTMLImageElement,
    cb: StreamPlayerCallbacks
  ) {
    this.vid = vid;
    this.cv = cv;
    this.img = img;
    this.cb = cb;

    if ('requestVideoFrameCallback' in vid && typeof vid.requestVideoFrameCallback === 'function') {
      const onVideoFrame = (_now: number, meta: VideoFrameCallbackMetadata) => {
        const key = Math.round(meta.mediaTime * 1000);
        const t0 = this.mse.arr[key];
        if (t0 !== undefined) {
          this.cb.onLatencySample(meta.expectedDisplayTime - t0);
          delete this.mse.arr[key];
        }
        vid.requestVideoFrameCallback(onVideoFrame);
      };
      vid.requestVideoFrameCallback(onVideoFrame);
    }

    this.liveEdgeTimer = window.setInterval(() => {
      if (!this.vid.buffered.length) return;
      const end = this.vid.buffered.end(this.vid.buffered.length - 1);
      const lag = end - this.vid.currentTime;
      if (lag > 0.3) {
        this.vid.currentTime = end;
        return;
      }
      const r = lag > 0.02 ? 2 : 1;
      if (this.vid.playbackRate !== r) this.vid.playbackRate = r;
      if (this.vid.paused) this.vid.play().catch(() => {});
    }, 50);
  }

  private setMode(next: StreamRenderMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.cb.onModeChange(next);
  }

  reset(): void {
    this.setMode('none');
    try {
      this.wc.dec?.close();
    } catch {
      // ignore
    }
    this.wc.dec = null;
    this.wc.key = false;
    this.mse.ms = null;
    this.mse.sb = null;
    this.mse.queue = [];
    this.mse.ready = false;
  }

  destroy(): void {
    if (this.liveEdgeTimer !== null) {
      clearInterval(this.liveEdgeTimer);
      this.liveEdgeTimer = null;
    }
    if (this.lastJpgUrl) {
      URL.revokeObjectURL(this.lastJpgUrl);
      this.lastJpgUrl = null;
    }
    this.reset();
  }

  onConfig(data: Uint8Array): void {
    const w = (data[1] << 8) | data[2];
    const h = (data[3] << 8) | data[4];
    let sps: Uint8Array | undefined;
    let pps: Uint8Array | undefined;

    for (const nal of extractNalus(data.subarray(5))) {
      const t = nal[0] & 31;
      if (t === 7) sps = nal;
      else if (t === 8) pps = nal;
    }
    if (!sps || !pps) return;

    const codec = `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;

    if ('VideoDecoder' in window && typeof window.VideoDecoder === 'function') {
      try {
        this.wc.dec?.close();
      } catch {
        // ignore
      }
      this.wc.csd = data.subarray(5).slice();
      this.wc.key = false;
      const cx = this.cv.getContext('2d');
      this.wc.dec = new VideoDecoder({
        output: (frame) => {
          const t0 = this.wc.arr.get(frame.timestamp);
          if (t0 !== undefined) {
            this.cb.onLatencySample(performance.now() - t0);
            this.wc.arr.delete(frame.timestamp);
          }
          if (this.cv.width !== frame.displayWidth || this.cv.height !== frame.displayHeight) {
            this.cv.width = frame.displayWidth;
            this.cv.height = frame.displayHeight;
          }
          cx?.drawImage(frame, 0, 0);
          frame.close();
        },
        error: () => {
          this.wc.dec = null;
        },
      });
      this.wc.dec.configure({ codec, optimizeForLatency: true });
      return;
    }

    if (!('MediaSource' in window)) return;
    const mime = `video/mp4; codecs="${codec}"`;
    if (!MediaSource.isTypeSupported(mime)) {
      this.cb.onError('Browser cannot play H.264');
      return;
    }

    this.mse = {
      ms: null,
      sb: null,
      queue: [buildInitSegment(sps, pps, w, h)],
      ready: false,
      key: false,
      seq: 1,
      dts: 0,
      dur: 1,
      arr: {},
    };
    const ms = new MediaSource();
    this.mse.ms = ms;
    this.vid.src = URL.createObjectURL(ms);
    ms.addEventListener(
      'sourceopen',
      () => {
        if (this.mse.ms !== ms) return;
        URL.revokeObjectURL(this.vid.src);
        this.mse.sb = ms.addSourceBuffer(mime);
        this.mse.sb.mode = 'segments';
        this.mse.sb.addEventListener('updateend', () => this.pumpSourceBuffer());
        this.mse.ready = true;
        this.pumpSourceBuffer();
      },
      { once: true }
    );
  }

  onFrame(data: Uint8Array): void {
    const key = data[1] === 1;
    if (this.wc.dec) {
      if (!this.wc.key && !key) return;
      if (this.wc.dec.decodeQueueSize > 8 && !key) return;
      this.wc.key = true;
      const chunkData =
        key && this.wc.csd ? catBuffers([this.wc.csd, data.subarray(2)]) : data.subarray(2);
      const ts = (this.wc.ts += 16666);
      this.wc.arr.set(ts, performance.now());
      if (this.wc.arr.size > 300) this.wc.arr.clear();
      this.wc.dec.decode(
        new EncodedVideoChunk({
          type: key ? 'key' : 'delta',
          timestamp: ts,
          data: chunkData,
        })
      );
      this.cb.onFrameStats(data.length);
      this.setMode('canvas');
      return;
    }

    if (!this.mse.ms || (!this.mse.key && !key)) return;
    this.mse.key = true;
    const parts: Uint8Array[] = [];
    for (const nal of extractNalus(data.subarray(2))) {
      const t = nal[0] & 31;
      if (t === 7 || t === 8 || t === 9) continue;
      parts.push(u32Bytes(nal.length), nal);
    }
    if (!parts.length) return;

    this.mse.arr[this.mse.dts] = performance.now();
    if (this.mse.dts % 600 === 0) {
      for (const k of Object.keys(this.mse.arr)) {
        const num = Number(k);
        if (num < this.mse.dts - 600) delete this.mse.arr[num];
      }
    }
    this.mse.queue.push(
      buildFragment(this.mse.seq++, this.mse.dts, this.mse.dur, key, catBuffers(parts))
    );
    this.mse.dts += this.mse.dur;
    this.cb.onFrameStats(data.length);
    this.pumpSourceBuffer();
    this.setMode('video');
  }

  onJpeg(data: Uint8Array): void {
    const arrived = performance.now();
    const url = URL.createObjectURL(new Blob([data.slice(1)], { type: 'image/jpeg' }));
    this.img.onload = () => {
      if (this.lastJpgUrl && this.lastJpgUrl !== url) {
        URL.revokeObjectURL(this.lastJpgUrl);
      }
      this.lastJpgUrl = url;
      this.cb.onLatencySample(performance.now() - arrived);
    };
    this.img.src = url;
    this.cb.onFrameStats(data.length);
    this.setMode('jpeg');
  }

  private pumpSourceBuffer(): void {
    const sb = this.mse.sb;
    if (!this.mse.ready || !sb || sb.updating || !this.mse.queue.length) return;
    try {
      if (
        this.vid.buffered.length &&
        this.vid.currentTime - this.vid.buffered.start(0) > 20 &&
        this.mse.queue.length < 3
      ) {
        sb.remove(0, this.vid.currentTime - 5);
        return;
      }
      const next = this.mse.queue.shift();
      if (next) sb.appendBuffer(next.buffer as ArrayBuffer);
    } catch {
      this.mse.queue = [];
    }
  }
}
