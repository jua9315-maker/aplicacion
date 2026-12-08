import os from 'node:os';
import crypto from 'node:crypto';

export interface HostPrefs {
  port: number;
  enabled: boolean;
  pin: string;
  accessibilityEnabled: boolean;
  screenCaptureEnabled: boolean;
  screenLockAdmin: boolean;
  batteryUnrestricted: boolean;
}

export function generatePin(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function createPrefs(activePort: number): HostPrefs {
  return {
    port: activePort,
    enabled: true,
    pin: generatePin(),
    accessibilityEnabled: true,
    screenCaptureEnabled: true,
    screenLockAdmin: true,
    batteryUnrestricted: true,
  };
}

export function localIps(): string[] {
  const result: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal && iface.address) {
        result.push(iface.address);
      }
    }
  }
  return result.length > 0 ? result : ['127.0.0.1'];
}
