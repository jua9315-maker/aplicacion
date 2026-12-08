export interface DeviceInfoPayload {
  t: 'info';
  model: string;
  device: string;
  android: string;
  sdk: number;
  patch: string;
  battery: number;
  charging: boolean;
  batTemp: number;
  batVolt: number;
  ramTotal: number;
  ramAvail: number;
  diskTotal: number;
  diskFree: number;
  screen: string;
  dpi: number;
  screenOn: boolean;
  vol: number;
  volMax: number;
  ringer: 'Silent' | 'Vibrate' | 'Ring';
  ip: string;
  uptime: number;
  cpu: string;
  cores: number;
  clients: number;
  svcUptime: number;
  capture: string;
  video: boolean;
  encMs: number;
  touch: boolean;
  w: number;
  h: number;
  ver: string;
}

export interface HostState {
  port: number;
  activePort: number;
  enabled: boolean;
  pin: string;
  accessibilityEnabled: boolean;
  screenCaptureEnabled: boolean;
  screenLockAdmin: boolean;
  batteryUnrestricted: boolean;
  running: boolean;
  clientCount: number;
  statusText: string;
  statusOk: boolean;
  urls: string[];
  device: DeviceInfoPayload;
}

export type QualityPreset = 'auto' | 'low' | 'med' | 'high';

export type StreamRenderMode = 'none' | 'video' | 'canvas' | 'jpeg';

export interface StreamStats {
  fps: number;
  kbps: number;
  latencyMs: number | null;
  idle: boolean;
}
