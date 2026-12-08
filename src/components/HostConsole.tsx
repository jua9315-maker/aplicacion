import React, { useCallback, useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import type { HostState } from '../types/protocol';

interface HostConsoleProps {
  onSnack: (message: string) => void;
  onPinUpdated: (pin: string) => void;
  onConnectWithPin: (pin: string) => void;
}

function gb(b: number): string {
  return b >= 1_000_000_000 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1_000_000)} MB`;
}

function uptime(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d > 0 ? `${d}d ` : ''}${h}h ${m}m`;
}

export const HostConsole: React.FC<HostConsoleProps> = ({
  onSnack,
  onPinUpdated,
  onConnectWithPin,
}) => {
  const [host, setHost] = useState<HostState | null>(null);
  const [portDraft, setPortDraft] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchHost = useCallback(async () => {
    try {
      const res = await fetch('/api/host');
      if (!res.ok) return;
      const data = (await res.json()) as HostState;
      setHost(data);
      setPortDraft((prev) => (document.activeElement?.id === 'host-port' ? prev : String(data.port)));
      onPinUpdated(data.pin);
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [onPinUpdated]);

  useEffect(() => {
    fetchHost();
    const id = window.setInterval(fetchHost, 2000);
    return () => clearInterval(id);
  }, [fetchHost]);

  const updateConfig = async (patch: Record<string, unknown>) => {
    try {
      const res = await fetch('/api/host/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as HostState & { error?: string };
      if (!res.ok) {
        onSnack(data.error || 'Failed to update host settings');
        if (host) setPortDraft(String(host.port));
        return;
      }
      setHost(data);
      setPortDraft(String(data.port));
      onPinUpdated(data.pin);
    } catch {
      onSnack('Unable to reach host service');
    }
  };

  const rotatePin = async () => {
    try {
      const res = await fetch('/api/host/pin', { method: 'POST' });
      if (!res.ok) return;
      const data = (await res.json()) as HostState;
      setHost(data);
      onPinUpdated(data.pin);
      onSnack(`New PIN: ${data.pin}`);
    } catch {
      onSnack('Failed to rotate PIN');
    }
  };

  const commitPort = () => {
    if (!host) return;
    const p = Number.parseInt(portDraft.trim(), 10);
    if (!Number.isInteger(p) || p < 1024 || p > 65535) {
      setPortDraft(String(host.port));
      onSnack('Port: 1024–65535');
      return;
    }
    if (p !== host.port) {
      updateConfig({ port: p });
    }
  };

  const copyUrl = async () => {
    const primaryUrl = host?.urls[0];
    if (!primaryUrl) return;
    try {
      await navigator.clipboard.writeText(primaryUrl);
      onSnack('Copied');
    } catch {
      onSnack(primaryUrl);
    }
  };

  if (loading || !host) {
    return (
      <div className="mx-auto w-full max-w-[540px] flex-1 overflow-y-auto px-4 py-6">
        <div className="h-32 animate-pulse rounded-[28px] bg-[var(--s1)]" />
      </div>
    );
  }

  const d = host.device;
  const ramUsed = d.ramTotal - d.ramAvail;
  const diskUsed = d.diskTotal - d.diskFree;
  const primaryUrl = host.urls[0] || 'No network';

  const deviceRows: Array<[string, string]> = [
    ['Model', d.model],
    ['Android', `${d.android} (API ${d.sdk})`],
    ['Security patch', d.patch],
    ['CPU', d.cpu],
    ['Battery', `${d.battery}%${d.charging ? ' · charging' : ''} · ${d.batTemp}°C`],
    ['RAM', `${gb(ramUsed)} / ${gb(d.ramTotal)}`],
    ['Storage', `${gb(diskUsed)} / ${gb(d.diskTotal)}`],
    ['Display', `${d.screen.replace('x', '×')} · ${d.dpi} dpi`],
    ['IP', d.ip || '—'],
    ['Uptime', uptime(d.uptime)],
  ];

  return (
    <div className="w-full flex-1 overflow-y-auto px-4 py-6">
      <div className="mx-auto flex w-full max-w-[540px] flex-col">
        {/* Header */}
        <div className="mb-5 flex items-center px-1">
          <h2 className="m-0 flex-1 text-[26px] font-medium text-[var(--on)]">Host Console</h2>
          <span
            className="mr-2 h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: host.statusOk ? 'var(--ok)' : 'var(--error)' }}
          />
          <span className="text-sm font-medium text-[var(--var)]">{host.statusText}</span>
        </div>

        {/* Connect Card */}
        <div className="rounded-[28px] bg-[var(--pc)] p-5 text-[var(--on-pc)]">
          <button
            type="button"
            onClick={copyUrl}
            title="Copy host URL"
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg text-left text-lg font-medium hover:opacity-80"
          >
            <span className="font-mono-tabular truncate">{primaryUrl}</span>
            <Copy className="h-4 w-4 shrink-0 opacity-75" />
          </button>

          <div className="mt-2 flex items-center gap-3">
            <span className="font-mono-tabular flex-1 text-[34px] font-semibold tracking-[0.15em]">
              {host.pin}
            </span>
            <button
              type="button"
              onClick={() => onConnectWithPin(host.pin)}
              className="cursor-pointer rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--on-primary)] whitespace-nowrap hover:opacity-95"
            >
              Connect
            </button>
            <button
              type="button"
              onClick={rotatePin}
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--on-pc)]/30 px-4 py-2 text-xs font-medium text-[var(--on-pc)] whitespace-nowrap hover:bg-black/5 dark:hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>New PIN</span>
            </button>
          </div>
        </div>

        {/* Permissions Section */}
        <h3 className="mb-2 mt-6 pl-2 text-sm font-medium text-[var(--primary)]">Permissions</h3>
        <div className="rounded-[24px] bg-[var(--s1)] px-5 py-1.5">
          <PermissionRow
            label="Accessibility"
            active={host.accessibilityEnabled}
            onText="On"
            offText="Enable"
            onToggle={() =>
              updateConfig({ accessibilityEnabled: !host.accessibilityEnabled })
            }
          />
          <div className="flex min-h-[56px] items-center justify-between">
            <span className="text-base text-[var(--on)]">Screen capture</span>
            <ToggleSwitch
              checked={host.screenCaptureEnabled}
              onChange={(checked) => updateConfig({ screenCaptureEnabled: checked })}
              label="Screen capture"
            />
          </div>
          <PermissionRow
            label="Screen lock"
            active={host.screenLockAdmin}
            onText="On"
            offText="Allow"
            onToggle={() => updateConfig({ screenLockAdmin: !host.screenLockAdmin })}
          />
          <PermissionRow
            label="Unrestricted battery"
            active={host.batteryUnrestricted}
            onText="On"
            offText="Allow"
            onToggle={() =>
              updateConfig({ batteryUnrestricted: !host.batteryUnrestricted })
            }
          />
        </div>

        {/* Server Section */}
        <h3 className="mb-2 mt-6 pl-2 text-sm font-medium text-[var(--primary)]">Server</h3>
        <div className="rounded-[24px] bg-[var(--s1)] px-5 py-1.5">
          <div className="flex min-h-[56px] items-center justify-between">
            <span className="text-base text-[var(--on)]">Web server</span>
            <ToggleSwitch
              checked={host.enabled}
              onChange={(checked) => updateConfig({ enabled: checked })}
              label="Web server"
            />
          </div>
          <div className="flex min-h-[56px] items-center justify-between">
            <span className="text-base text-[var(--on)]">Port</span>
            <input
              id="host-port"
              type="text"
              inputMode="numeric"
              maxLength={5}
              value={portDraft}
              onChange={(e) => setPortDraft(e.target.value)}
              onBlur={commitPort}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitPort();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="font-mono-tabular w-24 bg-transparent text-right text-base font-medium text-[var(--primary)] outline-none"
            />
          </div>
        </div>

        {/* Device Section */}
        <h3 className="mb-2 mt-6 pl-2 text-sm font-medium text-[var(--primary)]">Device</h3>
        <div className="rounded-[24px] bg-[var(--s1)] px-5 py-2.5">
          {deviceRows.map(([k, v]) => (
            <div key={k} className="flex items-center py-2 text-sm">
              <span className="flex-1 text-[var(--var)]">{k}</span>
              <span className="font-mono-tabular flex-[1.6] text-right text-[var(--on)]">
                {v}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface PermissionRowProps {
  label: string;
  active: boolean;
  onText: string;
  offText: string;
  onToggle: () => void;
}

const PermissionRow: React.FC<PermissionRowProps> = ({
  label,
  active,
  onText,
  offText,
  onToggle,
}) => (
  <div className="flex min-h-[56px] items-center justify-between gap-4">
    <span className="text-base text-[var(--on)]">{label}</span>
    <button
      type="button"
      onClick={onToggle}
      className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
        active
          ? 'bg-[var(--s2)] text-[var(--var)]'
          : 'bg-[var(--pc)] text-[var(--on-pc)] hover:opacity-90'
      }`}
    >
      {active ? onText : offText}
    </button>
  </div>
);

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-8 w-[52px] cursor-pointer items-center rounded-full border transition-colors ${
      checked
        ? 'border-[var(--primary)] bg-[var(--primary)]'
        : 'border-[var(--outline)] bg-[var(--s2)]'
    }`}
  >
    <span
      className={`inline-block rounded-full transition-transform ${
        checked
          ? 'h-6 w-6 translate-x-6 bg-[var(--on-primary)]'
          : 'h-4 w-4 translate-x-1.5 bg-[var(--var)]'
      }`}
    />
  </button>
);
