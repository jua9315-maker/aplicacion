import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  Camera,
  Cast,
  Check,
  ChevronLeft,
  Circle,
  Cpu,
  HardDrive,
  Keyboard,
  Lock,
  MonitorSmartphone,
  Power,
  Smartphone,
  Square,
  Video,
  Volume1,
  Volume2,
  Wifi,
  Clock,
  Zap,
} from 'lucide-react';
import type {
  DeviceInfoPayload,
  QualityPreset,
  StreamRenderMode,
  StreamStats,
} from '../types/protocol';
import { StreamPlayer } from '../lib/streamPlayer';

interface RemoteViewerProps {
  onSnack: (message: string) => void;
  onOpenHostConsole: () => void;
  hostPinHint: string | null;
}

const QUALITY_PROFILES: Record<QualityPreset, [number, number, number]> = {
  auto: [480, 1500, 60],
  low: [480, 1000, 60],
  med: [720, 2500, 60],
  high: [1080, 5000, 60],
};

function formatBytes(n: number): string {
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${d > 0 ? `${d}d ` : ''}${h}h ${m}m`;
}

function downloadBlob(blob: Blob, ext: string, onSaved: () => void): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `screenshot_${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  onSaved();
}

export const RemoteViewer: React.FC<RemoteViewerProps> = ({
  onSnack,
  onOpenHostConsole,
  hostPinHint,
}) => {
  const scrRef = useRef<HTMLDivElement>(null);
  const vidRef = useRef<HTMLVideoElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const playerRef = useRef<StreamPlayer | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const retryRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const sentStreamRef = useRef('');
  const framesRef = useRef(0);
  const bytesRef = useRef(0);
  const latSumRef = useRef(0);
  const latNRef = useRef(0);
  const wheelTimeRef = useRef(0);
  const pointerDownRef = useRef<[number, number, number, number, number] | null>(null);

  const [pinInput, setPinInput] = useState(() => localStorage.getItem('pin') || '');
  const [loginOpen, setLoginOpen] = useState(() => !localStorage.getItem('pin'));
  const [loginError, setLoginError] = useState('');
  const [customHost, setCustomHost] = useState('');
  const [showCustomHost, setShowCustomHost] = useState(false);

  const [online, setOnline] = useState(false);
  const [renderMode, setRenderMode] = useState<StreamRenderMode>('none');
  const [placeholderText, setPlaceholderText] = useState('Connecting…');
  const [quality, setQuality] = useState<QualityPreset>(
    () => (localStorage.getItem('q') as QualityPreset) || 'auto'
  );
  const [info, setInfo] = useState<DeviceInfoPayload | null>(null);
  const [kbFlash, setKbFlash] = useState(false);
  const [stats, setStats] = useState<StreamStats>({
    fps: 0,
    kbps: 0,
    latencyMs: null,
    idle: true,
  });

  // Power hold ring state
  const pwBtnRef = useRef<HTMLButtonElement>(null);
  const [powerHeld, setPowerHeld] = useState(false);
  const pwTimerRef = useRef<{ t0: number | null; raf: number; fired: boolean }>({
    t0: null,
    raf: 0,
    fired: false,
  });

  // Volume repeat timers
  const volRepeatRef = useRef<number | null>(null);

  const sendMsg = useCallback((msg: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }, []);

  const sendAction = useCallback(
    (action: string) => {
      sendMsg(`a:${action}`);
    },
    [sendMsg]
  );

  const sendStreamConfig = useCallback(
    (qOverride?: QualityPreset) => {
      const activeQ = qOverride ?? quality;
      const profile = document.hidden
        ? [0, 0, 0]
        : QUALITY_PROFILES[activeQ] || QUALITY_PROFILES.auto;
      const cmd = `V:${profile.join(',')}`;
      if (cmd !== sentStreamRef.current) {
        sentStreamRef.current = cmd;
        sendMsg(cmd);
      }
    },
    [quality, sendMsg]
  );

  // Initialize StreamPlayer once refs exist
  useEffect(() => {
    const vid = vidRef.current;
    const cv = cvRef.current;
    const img = imgRef.current;
    if (!vid || !cv || !img) return;

    const player = new StreamPlayer(vid, cv, img, {
      onModeChange: (m) => setRenderMode(m),
      onFrameStats: (len) => {
        framesRef.current += 1;
        bytesRef.current += len;
      },
      onLatencySample: (ms) => {
        if (ms >= 0 && ms < 5000) {
          latSumRef.current += ms;
          latNRef.current += 1;
        }
      },
      onError: (m) => onSnack(m),
    });
    playerRef.current = player;
    return () => {
      player.destroy();
      playerRef.current = null;
    };
  }, [onSnack]);

  const connectWithPin = useCallback(
    (pin: string, hostOverride?: string) => {
      if (!pin) return;
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }

      const targetBase = (hostOverride ?? customHost).trim();
      let wsUrl: string;
      if (targetBase) {
        const normalized = targetBase.replace(/^http/i, 'ws').replace(/\/+$/, '');
        wsUrl = `${normalized}/ws?k=${encodeURIComponent(pin)}`;
      } else {
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        wsUrl = `${proto}://${window.location.host}/ws?k=${encodeURIComponent(pin)}`;
      }

      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;
      let opened = false;

      ws.onopen = () => {
        opened = true;
        retryRef.current = 0;
        setLoginOpen(false);
        setLoginError('');
        setOnline(true);
        setPlaceholderText('Starting stream…');
        sentStreamRef.current = '';
        sendStreamConfig();

        if (infoTimerRef.current !== null) clearInterval(infoTimerRef.current);
        infoTimerRef.current = window.setInterval(() => {
          if (!document.hidden) sendMsg('i');
        }, 4000);
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        setOnline(false);
        playerRef.current?.reset();
        setPlaceholderText('Reconnecting…');
        if (infoTimerRef.current !== null) {
          clearInterval(infoTimerRef.current);
          infoTimerRef.current = null;
        }
        if (!opened && retryRef.current === 0) {
          setLoginOpen(true);
          setLoginError('Wrong PIN or phone unreachable');
          retryRef.current = 1;
          return;
        }
        retryRef.current += 1;
        const delay = Math.min(5000, 500 * retryRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          const savedPin = localStorage.getItem('pin');
          if (savedPin) connectWithPin(savedPin);
        }, delay);
      };

      ws.onmessage = (e) => {
        if (typeof e.data !== 'string') {
          const d = new Uint8Array(e.data as ArrayBuffer);
          if (d[0] === 4) playerRef.current?.onFrame(d);
          else if (d[0] === 3) playerRef.current?.onConfig(d);
          else if (d[0] === 1) playerRef.current?.onJpeg(d);
          else if (d[0] === 2) {
            downloadBlob(new Blob([d.slice(1)], { type: 'image/jpeg' }), 'jpg', () =>
              onSnack('Screenshot saved')
            );
          }
          return;
        }
        try {
          const msg = JSON.parse(e.data) as { t: string; m?: string; video?: boolean } & Partial<DeviceInfoPayload>;
          if (msg.t === 'info') {
            setInfo((prev) => {
              if (prev && prev.video !== undefined && prev.video !== msg.video) {
                sentStreamRef.current = '';
                playerRef.current?.reset();
              }
              return msg as DeviceInfoPayload;
            });
            sendStreamConfig();
          } else if (msg.t === 'err' || msg.t === 'ok') {
            if (msg.m) onSnack(msg.m);
          }
        } catch {
          // ignore malformed JSON
        }
      };
    },
    [customHost, onSnack, sendMsg, sendStreamConfig]
  );

  // Auto-connect if PIN already stored
  useEffect(() => {
    const saved = localStorage.getItem('pin');
    if (saved) {
      connectWithPin(saved);
    }
    return () => {
      if (reconnectTimerRef.current !== null) clearTimeout(reconnectTimerRef.current);
      if (infoTimerRef.current !== null) clearInterval(infoTimerRef.current);
      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        ws.close();
      }
    };
  }, [connectWithPin]);

  // Visibility & resize stream adjustments
  useEffect(() => {
    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => sendStreamConfig(), 300);
    };
    const onVis = () => sendStreamConfig();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [sendStreamConfig]);

  // 1-second stats ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const f = framesRef.current;
      const b = bytesRef.current;
      const lN = latNRef.current;
      const lSum = latSumRef.current;
      setStats({
        fps: f,
        kbps: Math.round(b / 1024),
        latencyMs: lN > 0 ? Math.round(lSum / lN) : null,
        idle: f === 0,
      });
      framesRef.current = 0;
      bytesRef.current = 0;
      latSumRef.current = 0;
      latNRef.current = 0;
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Keyboard & paste forwarding
  const triggerKbFlash = useCallback(() => {
    setKbFlash(true);
    window.setTimeout(() => setKbFlash(false), 300);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (loginOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      let msg: string | null = null;
      if (e.key === 'Escape') msg = 'a:back';
      else if (e.key === 'Backspace') msg = 'b';
      else if (e.key === 'Enter') msg = 'e';
      else if (e.key.length === 1) msg = `x:${e.key}`;

      if (msg) {
        e.preventDefault();
        sendMsg(msg);
        triggerKbFlash();
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (loginOpen) return;
      const text = e.clipboardData?.getData('text');
      if (text) {
        e.preventDefault();
        sendMsg(`x:${text}`);
        triggerKbFlash();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('paste', onPaste);
    };
  }, [loginOpen, sendMsg, triggerKbFlash]);

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed) return;
    localStorage.setItem('pin', trimmed);
    retryRef.current = 0;
    connectWithPin(trimmed);
  };

  const selectQuality = (q: QualityPreset) => {
    setQuality(q);
    localStorage.setItem('q', q);
    sentStreamRef.current = '';
    sendStreamConfig(q);
  };

  const getActiveMediaEl = (): HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | null => {
    if (renderMode === 'jpeg') return imgRef.current;
    if (renderMode === 'canvas') return cvRef.current;
    return vidRef.current;
  };

  const normCoords = (e: React.PointerEvent | React.WheelEvent): [number, number, number, number] => {
    const scr = scrRef.current;
    const el = getActiveMediaEl();
    if (!scr) return [5000, 5000, e.clientX, e.clientY];

    let nw = 1080;
    let nh = 2340;
    if (el instanceof HTMLVideoElement && el.videoWidth) {
      nw = el.videoWidth;
      nh = el.videoHeight;
    } else if (el instanceof HTMLImageElement && el.naturalWidth) {
      nw = el.naturalWidth;
      nh = el.naturalHeight;
    } else if (el instanceof HTMLCanvasElement && el.width) {
      nw = el.width;
      nh = el.height;
    }

    const r = scr.getBoundingClientRect();
    const s = Math.min(r.width / nw, r.height / nh);
    const w = nw * s;
    const h = nh * s;
    const l = r.left + (r.width - w) / 2;
    const t = r.top + (r.height - h) / 2;

    const nx = Math.round(Math.min(1, Math.max(0, (e.clientX - l) / w)) * 1e4);
    const ny = Math.round(Math.min(1, Math.max(0, (e.clientY - t) / h)) * 1e4);
    return [nx, ny, e.clientX, e.clientY];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = normCoords(e);
    pointerDownRef.current = [p[0], p[1], p[2], p[3], performance.now()];
    if (info?.touch !== false) {
      sendMsg(`d:${p[0]},${p[1]}`);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current || info?.touch === false) return;
    const p = normCoords(e);
    sendMsg(`m:${p[0]},${p[1]}`);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const down = pointerDownRef.current;
    if (!down) return;
    const p = normCoords(e);
    if (info?.touch !== false) {
      sendMsg(`u:${p[0]},${p[1]}`);
    } else {
      const dt = Math.round(performance.now() - down[4]);
      const moved = Math.hypot(p[2] - down[2], p[3] - down[3]) > 8;
      if (!moved) {
        sendMsg(dt > 450 ? `l:${down[0]},${down[1]}` : `t:${down[0]},${down[1]}`);
      } else {
        sendMsg(`s:${down[0]},${down[1]},${p[0]},${p[1]},${Math.min(2000, Math.max(80, dt))}`);
      }
    }
    pointerDownRef.current = null;
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerDownRef.current && info?.touch !== false) {
      const p = normCoords(e);
      sendMsg(`u:${p[0]},${p[1]}`);
    }
    pointerDownRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - wheelTimeRef.current < 250) return;
    wheelTimeRef.current = now;
    const p = normCoords(e);
    const delta = e.deltaY > 0 ? -2000 : 2000;
    const targetY = Math.min(9500, Math.max(500, p[1] + delta));
    sendMsg(`s:${p[0]},${p[1]},${p[0]},${targetY},200`);
  };

  // Power button long-press ring
  const onPowerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pwTimerRef.current.t0 = performance.now();
    pwTimerRef.current.fired = false;
    setPowerHeld(true);

    const step = () => {
      const st = pwTimerRef.current;
      if (st.t0 === null) return;
      const pct = Math.min(1, (performance.now() - st.t0) / 600);
      pwBtnRef.current?.style.setProperty('--p', `${pct * 100}%`);
      if (pct >= 1 && !st.fired) {
        st.fired = true;
        sendAction('power');
      }
      if (!st.fired) {
        st.raf = requestAnimationFrame(step);
      }
    };
    pwTimerRef.current.raf = requestAnimationFrame(step);
  };

  const resetPowerHold = () => {
    cancelAnimationFrame(pwTimerRef.current.raf);
    setPowerHeld(false);
    pwBtnRef.current?.style.setProperty('--p', '0%');
    pwTimerRef.current.t0 = null;
  };

  const onPowerUp = () => {
    if (pwTimerRef.current.t0 === null) return;
    if (!pwTimerRef.current.fired) {
      sendMsg('P');
    }
    resetPowerHold();
  };

  const startVolHold = (cmd: string) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    sendMsg(cmd);
    if (volRepeatRef.current !== null) clearTimeout(volRepeatRef.current);
    const repeat = () => {
      sendMsg(cmd);
      volRepeatRef.current = window.setTimeout(repeat, 150);
    };
    volRepeatRef.current = window.setTimeout(repeat, 450);
  };

  const stopVolHold = () => {
    if (volRepeatRef.current !== null) {
      clearTimeout(volRepeatRef.current);
      volRepeatRef.current = null;
    }
  };

  const captureScreenshot = () => {
    if (info && info.sdk >= 30) {
      sendMsg('c');
      return;
    }
    const el = getActiveMediaEl();
    if (!el) return;
    const w =
      el instanceof HTMLVideoElement
        ? el.videoWidth
        : el instanceof HTMLImageElement
          ? el.naturalWidth
          : el.width;
    const h =
      el instanceof HTMLVideoElement
        ? el.videoHeight
        : el instanceof HTMLImageElement
          ? el.naturalHeight
          : el.height;
    if (!w || !h) return;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')?.drawImage(el, 0, 0);
    c.toBlob(
      (b) => {
        if (b) downloadBlob(b, 'png', () => onSnack('Screenshot saved'));
      },
      'image/png'
    );
  };

  const aspectRatio = info?.w && info?.h ? `${info.w}/${info.h}` : '9/19.5';
  const showHttpsHint =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder === 'undefined' &&
    window.location.protocol === 'http:';

  const ramUsed = info ? info.ramTotal - info.ramAvail : 0;
  const diskUsed = info ? info.diskTotal - info.diskFree : 0;

  return (
    <div className="relative flex flex-1 min-h-0 w-full items-stretch justify-center gap-7 px-4 py-5 md:px-7">
      {/* PIN Login Modal */}
      {loginOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleLogin}
            className="w-[min(340px,92vw)] rounded-[28px] bg-[var(--s2)] p-6 text-center shadow-xl"
          >
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--pc)] text-[var(--primary)]">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="mb-4 text-[22px] font-medium text-[var(--on)]">Enter PIN</h2>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••••"
              className="font-mono-tabular h-[52px] w-full rounded-xl border border-[var(--outline)] bg-transparent text-center text-[22px] tracking-[0.4em] text-[var(--on)] outline-none focus:border-2 focus:border-[var(--primary)]"
            />

            {showCustomHost && (
              <div className="mt-3 text-left">
                <label className="mb-1 block text-xs text-[var(--var)]">
                  Target host (optional, defaults to this server)
                </label>
                <input
                  type="text"
                  value={customHost}
                  onChange={(e) => setCustomHost(e.target.value)}
                  placeholder="ws://192.168.1.17:8080"
                  className="font-mono-tabular w-full rounded-lg border border-[var(--outline)] bg-transparent px-3 py-2 text-xs text-[var(--on)] outline-none focus:border-[var(--primary)]"
                />
              </div>
            )}

            <div className="my-2 min-h-[18px] text-xs text-[var(--error)]">{loginError}</div>

            <button
              type="submit"
              className="h-10 w-full cursor-pointer rounded-full bg-[var(--primary)] px-6 text-sm font-medium text-[var(--on-primary)] transition-opacity hover:opacity-95"
            >
              Connect
            </button>

            <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[var(--var)]">
              <button
                type="button"
                onClick={onOpenHostConsole}
                className="cursor-pointer font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
              >
                {hostPinHint ? `View Host PIN (${hostPinHint})` : 'Open Host Console'}
              </button>
              <button
                type="button"
                onClick={() => setShowCustomHost((v) => !v)}
                className="cursor-pointer hover:text-[var(--on)] whitespace-nowrap"
              >
                {showCustomHost ? 'Hide host URL' : 'Custom host'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Phone Stage + Hardware Keys */}
      <div className="flex h-full min-w-0 items-center gap-3">
        <div className="flex h-full flex-col items-center gap-2.5">
          <div
            ref={scrRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onWheel={handleWheel}
            onContextMenu={(e) => {
              e.preventDefault();
              sendAction('back');
            }}
            style={{ aspectRatio }}
            className="relative h-[calc(100%-84px)] flex-none cursor-pointer select-none overflow-hidden rounded-[24px] bg-black shadow-[0_2px_12px_rgba(0,0,0,0.25)] touch-none"
          >
            <video
              ref={vidRef}
              muted
              playsInline
              className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
                renderMode === 'video' ? 'block' : 'hidden'
              }`}
            />
            <canvas
              ref={cvRef}
              className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${
                renderMode === 'canvas' ? 'block' : 'hidden'
              }`}
            />
            <img
              ref={imgRef}
              alt="Live phone screen"
              referrerPolicy="no-referrer"
              className={`pointer-events-none absolute inset-0 h-full w-full select-none object-contain ${
                renderMode === 'jpeg' ? 'block' : 'hidden'
              }`}
            />
            {renderMode === 'none' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center text-[#9a9aa6]">
                <MonitorSmartphone className="h-10 w-10" />
                <span className="text-sm">{placeholderText}</span>
              </div>
            )}
          </div>

          {/* Android Navigation Bar */}
          <div className="flex items-center gap-1 rounded-[28px] bg-[var(--s1)] p-1">
            <button
              type="button"
              title="Back (Esc)"
              onClick={() => sendAction('back')}
              className="flex h-[44px] w-[68px] cursor-pointer items-center justify-center rounded-[22px] text-[var(--var)] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              title="Home"
              onClick={() => sendAction('home')}
              className="flex h-[44px] w-[68px] cursor-pointer items-center justify-center rounded-[22px] text-[var(--var)] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Circle className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              title="Recents"
              onClick={() => sendAction('recents')}
              className="flex h-[44px] w-[68px] cursor-pointer items-center justify-center rounded-[22px] text-[var(--var)] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Square className="h-[17px] w-[17px]" />
            </button>
          </div>

          {/* Live Stream Telemetry Line */}
          <div className="font-mono-tabular h-[16px] whitespace-nowrap text-[11px] text-[var(--var)]">
            {renderMode !== 'none'
              ? stats.idle
                ? 'Live · idle'
                : `${stats.fps} fps · ${stats.kbps} KB/s${
                    stats.latencyMs !== null ? ` · ${stats.latencyMs} ms` : ''
                  }`
              : ''}
          </div>
        </div>

        {/* Side Hardware Keys */}
        <div className="flex flex-col gap-2.5">
          <button
            ref={pwBtnRef}
            type="button"
            title="Tap: screen off / wake · Hold: power menu"
            onPointerDown={onPowerDown}
            onPointerUp={onPowerUp}
            onPointerCancel={resetPowerHold}
            className={`relative flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-full bg-[var(--pc)] text-[var(--on-pc)] transition-transform active:scale-95 ${
              powerHeld ? 'scale-95' : ''
            }`}
          >
            <span className="power-ring pointer-events-none absolute inset-0 rounded-full" />
            <Power className="h-5 w-5" />
          </button>

          <button
            type="button"
            title="Volume up"
            onPointerDown={startVolHold('v:up')}
            onPointerUp={stopVolHold}
            onPointerCancel={stopVolHold}
            className="flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-full bg-[var(--s1)] text-[var(--var)] transition-colors hover:bg-[var(--s2)]"
          >
            <Volume2 className="h-5 w-5" />
          </button>

          <button
            type="button"
            title="Volume down"
            onPointerDown={startVolHold('v:down')}
            onPointerUp={stopVolHold}
            onPointerCancel={stopVolHold}
            className="flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-full bg-[var(--s1)] text-[var(--var)] transition-colors hover:bg-[var(--s2)]"
          >
            <Volume1 className="h-5 w-5" />
          </button>

          <button
            type="button"
            title="Save screenshot"
            onClick={captureScreenshot}
            className="flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-full bg-[var(--s1)] text-[var(--var)] transition-colors hover:bg-[var(--s2)]"
          >
            <Camera className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Right Control & Device Info Panel */}
      <aside className="hidden md:flex w-[320px] min-h-0 flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <Cast className="h-5 w-5 text-[var(--primary)]" />
          <h2 className="m-0 text-[20px] font-medium text-[var(--on)]">Remote Session</h2>
          <div className="ml-auto flex items-center gap-1.5 rounded-lg border border-[var(--outline)] px-2.5 py-1 text-xs font-medium text-[var(--var)]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: online ? 'var(--ok)' : 'var(--error)' }}
            />
            <span>{online ? 'Online' : 'Offline'}</span>
          </div>
        </div>

        {/* Quality Segmented Selector */}
        <div className="flex h-9 overflow-hidden rounded-[20px] border border-[var(--outline)]">
          {(['auto', 'low', 'med', 'high'] as const).map((preset, idx) => {
            const label =
              preset === 'auto'
                ? 'Auto'
                : preset === 'low'
                  ? 'Low'
                  : preset === 'med'
                    ? 'Medium'
                    : 'High';
            const active = quality === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => selectQuality(preset)}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  idx > 0 ? 'border-l border-[var(--outline)]' : ''
                } ${
                  active
                    ? 'bg-[var(--pc)] text-[var(--on-pc)]'
                    : 'text-[var(--on)] hover:bg-[var(--s1)]'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {showHttpsHint && (
          <a
            href={`https://${window.location.hostname}:${(Number(window.location.port) || 80) + 1}/`}
            title="Accept the certificate warning once: enables WebCodecs, the lowest-latency video decoder"
            className="flex items-center gap-2.5 px-1 text-xs font-medium text-[var(--primary)] no-underline hover:underline"
          >
            <Zap className="h-4 w-4 shrink-0" />
            <span>Switch to low-latency mode (HTTPS)</span>
          </a>
        )}

        <div
          className={`flex items-center gap-2.5 px-1 text-xs transition-colors ${
            kbFlash ? 'text-[var(--primary)] font-medium' : 'text-[var(--var)]'
          }`}
        >
          <Keyboard className="h-4 w-4 shrink-0" />
          <span>Type anywhere to send text</span>
        </div>

        {!online && !loginOpen && (
          <button
            type="button"
            onClick={() => setLoginOpen(true)}
            className="cursor-pointer rounded-xl border border-[var(--outline)] bg-[var(--s1)] px-3 py-2 text-xs font-medium text-[var(--primary)] hover:bg-[var(--s2)]"
          >
            Change PIN or Host
          </button>
        )}

        {/* Device Telemetry Card */}
        <div className="min-h-0 flex-1 overflow-auto rounded-[20px] bg-[var(--s1)] px-4 py-1.5">
          {!info ? (
            <div className="py-8 text-center text-xs text-[var(--var)]">
              Waiting for device telemetry…
            </div>
          ) : (
            <div className="divide-y divide-black/5 dark:divide-white/5">
              <InfoRow
                icon={<Smartphone className="h-4 w-4 text-[var(--primary)]" />}
                label="Device"
                value={info.model}
              />
              <InfoRow
                icon={<Cpu className="h-4 w-4 text-[var(--primary)]" />}
                label="Android"
                value={`${info.android} · API ${info.sdk}`}
              />
              <InfoRow
                icon={
                  info.charging ? (
                    <BatteryCharging className="h-4 w-4 text-[var(--primary)]" />
                  ) : (
                    <BatteryFull className="h-4 w-4 text-[var(--primary)]" />
                  )
                }
                label="Battery"
                value={`${info.battery}%${info.charging ? ' · charging' : ''} · ${info.batTemp}°C`}
                progress={info.battery}
              />
              <InfoRow
                icon={<Cpu className="h-4 w-4 text-[var(--primary)]" />}
                label="RAM"
                value={`${formatBytes(ramUsed)} / ${formatBytes(info.ramTotal)}`}
                progress={(ramUsed / info.ramTotal) * 100}
              />
              <InfoRow
                icon={<HardDrive className="h-4 w-4 text-[var(--primary)]" />}
                label="Storage"
                value={`${formatBytes(diskUsed)} / ${formatBytes(info.diskTotal)}`}
                progress={(diskUsed / info.diskTotal) * 100}
              />
              <InfoRow
                icon={<Volume2 className="h-4 w-4 text-[var(--primary)]" />}
                label="Volume"
                value={`${info.vol}/${info.volMax}`}
                progress={(info.vol / info.volMax) * 100}
              />
              <InfoRow
                icon={<Wifi className="h-4 w-4 text-[var(--primary)]" />}
                label="IP"
                value={info.ip}
              />
              <InfoRow
                icon={<Clock className="h-4 w-4 text-[var(--primary)]" />}
                label="Uptime"
                value={formatUptime(info.uptime)}
              />
              <InfoRow
                icon={<Video className="h-4 w-4 text-[var(--primary)]" />}
                label="Stream"
                value={info.capture + (info.video ? ` · encode ${info.encMs} ms` : '')}
              />
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

interface InfoRowProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  progress?: number;
}

const InfoRow: React.FC<InfoRowProps> = ({ icon, label, value, progress }) => (
  <div className="flex items-center gap-3.5 py-2.5">
    <span className="shrink-0">{icon}</span>
    <div className="min-w-0 flex-1">
      <small className="block text-[11px] leading-[14px] text-[var(--var)]">{label}</small>
      <b
        title={value}
        className="tabular-nums block truncate text-sm font-normal text-[var(--on)]"
      >
        {value}
      </b>
      {progress !== undefined && (
        <div className="mt-1 h-[3px] overflow-hidden rounded-[2px] bg-[var(--s2)]">
          <div
            className="h-full bg-[var(--primary)] transition-all duration-200"
            style={{ width: `${Math.max(0, Math.min(100, Math.round(progress)))}%` }}
          />
        </div>
      )}
    </div>
  </div>
);
