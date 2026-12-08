import os from 'node:os';
import type { DeviceInfoPayload } from '../src/types/protocol.ts';
import type { HostPrefs } from './prefs.ts';
import { localIps } from './prefs.ts';

export interface DeviceSnapshotInput {
  prefs: HostPrefs;
  clientCount: number;
  svcStartedAt: number;
  screenOn: boolean;
  vol: number;
  volMax: number;
  ringer: 'Silent' | 'Vibrate' | 'Ring';
  encMs: number;
}

export function buildDeviceInfo(input: DeviceSnapshotInput): DeviceInfoPayload {
  const { prefs, clientCount, svcStartedAt, screenOn, vol, volMax, ringer, encMs } = input;
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const cpus = os.cpus();
  const uptimeSec = Math.floor(os.uptime());
  const svcUptime = Math.max(0, Math.floor((Date.now() - svcStartedAt) / 1000));
  const captureMode = prefs.screenCaptureEnabled
    ? 'JPEG live stream (adaptive)'
    : 'JPEG (enable Screen capture for high FPS)';

  return {
    t: 'info',
    model: 'Google Pixel 8 (Virtual)',
    device: 'shiba',
    android: '15',
    sdk: 35,
    patch: '2026-12-05',
    battery: 84,
    charging: true,
    batTemp: 29.4,
    batVolt: 4210,
    ramTotal: totalMem,
    ramAvail: freeMem,
    diskTotal: 128_000_000_000,
    diskFree: 74_600_000_000,
    screen: '1080x2340',
    dpi: 440,
    screenOn,
    vol,
    volMax,
    ringer,
    ip: localIps().join(', '),
    uptime: uptimeSec,
    cpu: `${os.arch()} · ${cpus.length} cores`,
    cores: cpus.length,
    clients: clientCount,
    svcUptime,
    capture: captureMode,
    video: prefs.screenCaptureEnabled,
    encMs: Math.round(encMs),
    touch: true,
    w: 1080,
    h: 2340,
    ver: '1.0',
  };
}
