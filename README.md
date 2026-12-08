# vitRemote

View and control your Android device (or the built-in interactive virtual device host) from any web browser with low-latency video streaming, real-time touch, keyboard input, and hardware controls.

## Features

- **Remote Viewer (`src/components/RemoteViewer.tsx`)**:
  - 6-digit PIN authentication modal over WebSocket (`/ws?k=<PIN>`)
  - Live stream decoder supporting WebCodecs (`VideoDecoder`), MediaSource Extensions (fMP4 muxer), and adaptive JPEG frames
  - Real-time touch & pointer injection (`d/m/u`, tap, long-press, swipe, mouse-wheel scroll, right-click = Back)
  - Computer keyboard & clipboard paste forwarding (`Esc`, `Backspace`, `Enter`, text, `Ctrl+V`)
  - Hardware keys: Power (tap to lock/wake, hold 600 ms for power menu), Volume ± (hold to repeat), Back / Home / Recents, Screenshot download
  - Quality selector (`Auto` / `Low` / `Medium` / `High`) and live device telemetry (Battery, RAM, Storage, Volume, IP, Uptime, Stream stats)
- **Host Console (`src/components/HostConsole.tsx`)**:
  - Live host status, LAN URL copy, 6-digit PIN display, and `New PIN` rotation
  - Permission toggles (`Accessibility`, `Screen capture`, `Screen lock`, `Unrestricted battery`)
  - Web server toggle and configurable port (`1024–65535`)
  - Live host hardware and OS telemetry
- **Express + WebSocket Server (`server.ts`, `server/`)**:
  - Implements the vitRemote WebSocket protocol (`/ws?k=<PIN>`) and Host REST API (`/api/host`)
  - Built-in interactive virtual device engine (`server/virtualPhone.ts` + `server/frameRenderer.ts`) for immediate end-to-end testing in the browser

## Development

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000`.
