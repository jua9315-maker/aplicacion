import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { HostState } from './src/types/protocol.ts';
import { createPrefs, generatePin, localIps } from './server/prefs.ts';
import { buildDeviceInfo } from './server/deviceInfo.ts';
import { renderPhoneJpeg } from './server/frameRenderer.ts';
import { VirtualPhone } from './server/virtualPhone.ts';

interface StreamClient {
  id: string;
  ws: WebSocket;
  liveWidth: number;
  kbps: number;
  fps: number;
  lastCrc: string;
}

const PORT = Number(process.env.PORT || 3000);
const prefs = createPrefs(PORT);
const svcStartedAt = Date.now();
const clients = new Map<string, StreamClient>();

let encMs = 14;
let lastFrameHash = '';
let cachedFrame: { width: number; quality: number; payload: Buffer } | null = null;
let frameDirty = true;

const phone = new VirtualPhone({
  onInfoChanged: () => {
    broadcastInfo();
  },
  onFrameDirty: () => {
    frameDirty = true;
    scheduleBroadcast();
  },
  onNotify: (type, message) => {
    const payload = JSON.stringify({ t: type, m: message });
    for (const c of clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
    }
  },
  onScreenshot: (clientId, jpegPayload) => {
    const c = clients.get(clientId);
    if (c && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(jpegPayload, { binary: true });
    }
  },
});

function currentInfo() {
  return buildDeviceInfo({
    prefs,
    clientCount: clients.size,
    svcStartedAt,
    screenOn: phone.state.screenOn,
    vol: phone.state.vol,
    volMax: phone.state.volMax,
    ringer: phone.state.ringer,
    encMs,
  });
}

function currentHostState(): HostState {
  const running = prefs.enabled && prefs.accessibilityEnabled;
  let statusText = 'Ready';
  let statusOk = true;
  if (!prefs.accessibilityEnabled) {
    statusText = 'Inactive';
    statusOk = false;
  } else if (!prefs.enabled) {
    statusText = 'Server off';
    statusOk = false;
  } else if (clients.size > 0) {
    statusText = `${clients.size} connected`;
    statusOk = true;
  }

  return {
    port: prefs.port,
    activePort: PORT,
    enabled: prefs.enabled,
    pin: prefs.pin,
    accessibilityEnabled: prefs.accessibilityEnabled,
    screenCaptureEnabled: prefs.screenCaptureEnabled,
    screenLockAdmin: prefs.screenLockAdmin,
    batteryUnrestricted: prefs.batteryUnrestricted,
    running,
    clientCount: clients.size,
    statusText,
    statusOk,
    urls: localIps().map((ip) => `http://${ip}:${PORT}`),
    device: currentInfo(),
  };
}

function broadcastInfo(): void {
  const json = JSON.stringify(currentInfo());
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(json);
  }
}

let broadcastPending = false;
function scheduleBroadcast(): void {
  if (broadcastPending) return;
  broadcastPending = true;
  setTimeout(() => {
    broadcastPending = false;
    pushFrameToViewers();
  }, 16);
}

function pushFrameToViewers(): void {
  const active = Array.from(clients.values()).filter(
    (c) => c.liveWidth > 0 && c.ws.readyState === WebSocket.OPEN
  );
  if (active.length === 0) return;

  const maxReqWidth = Math.max(...active.map((c) => c.liveWidth));
  const renderWidth = maxReqWidth >= 1080 ? 540 : maxReqWidth >= 720 ? 450 : 360;
  const quality = prefs.screenCaptureEnabled
    ? maxReqWidth >= 1080
      ? 82
      : maxReqWidth >= 720
        ? 72
        : 62
    : 55;

  const now = Date.now();
  const hudActive =
    now < phone.state.volumeHudUntil ||
    now < phone.state.toastUntil ||
    phone.state.touchActive;

  if (frameDirty || hudActive || !cachedFrame || cachedFrame.width !== renderWidth || cachedFrame.quality !== quality) {
    const t0 = performance.now();
    const jpg = renderPhoneJpeg(phone.state, renderWidth, quality);
    const dt = performance.now() - t0;
    encMs = encMs * 0.8 + dt * 0.2;

    const payload = Buffer.allocUnsafe(1 + jpg.length);
    payload[0] = 1; // MSG_JPEG_LIVE
    jpg.copy(payload, 1);

    lastFrameHash = crypto.createHash('md5').update(jpg).digest('hex');
    cachedFrame = { width: renderWidth, quality, payload };
    frameDirty = false;
  }

  for (const c of active) {
    if (c.lastCrc !== lastFrameHash && c.ws.readyState === WebSocket.OPEN) {
      c.lastCrc = lastFrameHash;
      c.ws.send(cachedFrame.payload, { binary: true });
    }
  }
}

// Periodic HUD expiration & clock minute refresh (idle when nothing changed)
setInterval(() => {
  if (clients.size === 0) return;
  const now = Date.now();
  if (
    (phone.state.volumeHudUntil > 0 && now >= phone.state.volumeHudUntil && now - phone.state.volumeHudUntil < 400) ||
    (phone.state.toastUntil > 0 && now >= phone.state.toastUntil && now - phone.state.toastUntil < 400)
  ) {
    frameDirty = true;
    pushFrameToViewers();
  }
}, 250);

// Clock tick every 15s for status bar minute accuracy
setInterval(() => {
  if (clients.size > 0 && phone.state.screenOn) {
    frameDirty = true;
    pushFrameToViewers();
  }
}, 15000);

function disconnectAllClients(reason: string): void {
  for (const c of clients.values()) {
    try {
      c.ws.close(1000, reason);
    } catch {
      // ignore
    }
  }
  clients.clear();
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/host', (_req, res) => {
    res.json(currentHostState());
  });

  app.post('/api/host/pin', (_req, res) => {
    prefs.pin = generatePin();
    disconnectAllClients('PIN rotated');
    res.json(currentHostState());
  });

  app.patch('/api/host/config', (req, res) => {
    const body = req.body as Partial<{
      enabled: boolean;
      port: number;
      accessibilityEnabled: boolean;
      screenCaptureEnabled: boolean;
      screenLockAdmin: boolean;
      batteryUnrestricted: boolean;
    }>;

    if (typeof body.port === 'number') {
      if (!Number.isInteger(body.port) || body.port < 1024 || body.port > 65535) {
        res.status(400).json({ error: 'Port: 1024–65535' });
        return;
      }
      prefs.port = body.port;
    }
    if (typeof body.enabled === 'boolean') prefs.enabled = body.enabled;
    if (typeof body.accessibilityEnabled === 'boolean') prefs.accessibilityEnabled = body.accessibilityEnabled;
    if (typeof body.screenCaptureEnabled === 'boolean') prefs.screenCaptureEnabled = body.screenCaptureEnabled;
    if (typeof body.screenLockAdmin === 'boolean') prefs.screenLockAdmin = body.screenLockAdmin;
    if (typeof body.batteryUnrestricted === 'boolean') prefs.batteryUnrestricted = body.batteryUnrestricted;

    if (!prefs.enabled || !prefs.accessibilityEnabled) {
      disconnectAllClients('Host service disabled');
    } else {
      broadcastInfo();
      frameDirty = true;
      pushFrameToViewers();
    }

    res.json(currentHostState());
  });

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
    if (parsed.pathname !== '/ws') {
      return;
    }

    if (!prefs.enabled || !prefs.accessibilityEnabled) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nServer off');
      socket.destroy();
      return;
    }

    const k = parsed.searchParams.get('k') || '';
    if (k !== prefs.pin) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nWrong PIN');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    const client: StreamClient = {
      id,
      ws,
      liveWidth: 0,
      kbps: 2000,
      fps: 30,
      lastCrc: '',
    };
    clients.set(id, client);
    ws.send(JSON.stringify(currentInfo()));

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const msg = data.toString('utf8');
      if (!msg) return;
      const cmd = msg[0];
      const arg = msg.length > 2 ? msg.slice(2) : '';

      if (cmd === 'i') {
        ws.send(JSON.stringify(currentInfo()));
        return;
      }
      if (cmd === 'p') {
        ws.send(JSON.stringify({ t: 'pong' }));
        return;
      }
      if (cmd === 'V') {
        const parts = arg.split(',').map((v) => Number.parseInt(v.trim(), 10) || 0);
        const was = client.liveWidth;
        client.liveWidth = Math.max(0, Math.min(1440, parts[0] ?? 0));
        client.kbps = Math.max(200, Math.min(20000, parts[1] ?? 2000));
        client.fps = Math.max(5, Math.min(60, parts[2] ?? 30));
        client.lastCrc = '';
        if (client.liveWidth > 0 && was === 0) {
          frameDirty = true;
          pushFrameToViewers();
        }
        return;
      }

      const err = phone.handleCommand(id, msg);
      if (err) {
        ws.send(JSON.stringify({ t: 'err', m: err }));
      }
    });

    ws.on('close', () => {
      clients.delete(id);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`vitRemote server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start vitRemote server:', err);
  process.exit(1);
});
