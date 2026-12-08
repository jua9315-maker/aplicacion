import jpeg from 'jpeg-js';

export interface PhoneMessage {
  id: string;
  sender: 'me' | 'them';
  text: string;
  time: string;
}

export interface PhoneNote {
  id: string;
  title: string;
  body: string;
}

export type PhoneScreen = 'home' | 'notes' | 'messages' | 'settings' | 'feed' | 'recents';
export type FocusedField = 'search' | 'noteTitle' | 'noteBody' | 'message' | null;

export interface PhoneRenderState {
  screenOn: boolean;
  locked: boolean;
  activeApp: PhoneScreen;
  searchQuery: string;
  focusedField: FocusedField;
  notes: PhoneNote[];
  selectedNoteIdx: number;
  messages: PhoneMessage[];
  messageDraft: string;
  scrollY: number;
  notifOpen: boolean;
  powerMenuOpen: boolean;
  vol: number;
  volMax: number;
  ringer: 'Silent' | 'Vibrate' | 'Ring';
  volumeHudUntil: number;
  battery: number;
  charging: boolean;
  wifiIp: string;
  darkTheme: boolean;
  touchX: number | null;
  touchY: number | null;
  touchActive: boolean;
  toastText: string | null;
  toastUntil: number;
}

// Compact 5x7 bitmap font (columns packed LSB-top, 5 bytes per char, ASCII 32..126)
const FONT_5X7: Record<string, number[]> = {
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00],
  '!': [0x00, 0x00, 0x5f, 0x00, 0x00],
  '"': [0x00, 0x07, 0x00, 0x07, 0x00],
  '#': [0x14, 0x7f, 0x14, 0x7f, 0x14],
  '$': [0x24, 0x2a, 0x7f, 0x2a, 0x12],
  '%': [0x23, 0x13, 0x08, 0x64, 0x62],
  '&': [0x36, 0x49, 0x55, 0x22, 0x50],
  "'": [0x00, 0x05, 0x03, 0x00, 0x00],
  '(': [0x00, 0x1c, 0x22, 0x41, 0x00],
  ')': [0x00, 0x41, 0x22, 0x1c, 0x00],
  '*': [0x14, 0x08, 0x3e, 0x08, 0x14],
  '+': [0x08, 0x08, 0x3e, 0x08, 0x08],
  ',': [0x00, 0x50, 0x30, 0x00, 0x00],
  '-': [0x08, 0x08, 0x08, 0x08, 0x08],
  '.': [0x00, 0x60, 0x60, 0x00, 0x00],
  '/': [0x20, 0x10, 0x08, 0x04, 0x02],
  '0': [0x3e, 0x51, 0x49, 0x45, 0x3e],
  '1': [0x00, 0x42, 0x7f, 0x40, 0x00],
  '2': [0x42, 0x61, 0x51, 0x49, 0x46],
  '3': [0x21, 0x41, 0x45, 0x4b, 0x31],
  '4': [0x18, 0x14, 0x12, 0x7f, 0x10],
  '5': [0x27, 0x45, 0x45, 0x45, 0x39],
  '6': [0x3c, 0x4a, 0x49, 0x49, 0x30],
  '7': [0x01, 0x71, 0x09, 0x05, 0x03],
  '8': [0x36, 0x49, 0x49, 0x49, 0x36],
  '9': [0x06, 0x49, 0x49, 0x29, 0x1e],
  ':': [0x00, 0x36, 0x36, 0x00, 0x00],
  ';': [0x00, 0x56, 0x36, 0x00, 0x00],
  '<': [0x08, 0x14, 0x22, 0x41, 0x00],
  '=': [0x14, 0x14, 0x14, 0x14, 0x14],
  '>': [0x00, 0x41, 0x22, 0x14, 0x08],
  '?': [0x02, 0x01, 0x51, 0x09, 0x06],
  '@': [0x32, 0x49, 0x79, 0x41, 0x3e],
  'A': [0x7e, 0x11, 0x11, 0x11, 0x7e],
  'B': [0x7f, 0x49, 0x49, 0x49, 0x36],
  'C': [0x3e, 0x41, 0x41, 0x41, 0x22],
  'D': [0x7f, 0x41, 0x41, 0x22, 0x1c],
  'E': [0x7f, 0x49, 0x49, 0x49, 0x41],
  'F': [0x7f, 0x09, 0x09, 0x09, 0x01],
  'G': [0x3e, 0x41, 0x49, 0x49, 0x7a],
  'H': [0x7f, 0x08, 0x08, 0x08, 0x7f],
  'I': [0x00, 0x41, 0x7f, 0x41, 0x00],
  'J': [0x20, 0x40, 0x41, 0x3f, 0x01],
  'K': [0x7f, 0x08, 0x14, 0x22, 0x41],
  'L': [0x7f, 0x40, 0x40, 0x40, 0x40],
  'M': [0x7f, 0x02, 0x0c, 0x02, 0x7f],
  'N': [0x7f, 0x04, 0x08, 0x10, 0x7f],
  'O': [0x3e, 0x41, 0x41, 0x41, 0x3e],
  'P': [0x7f, 0x09, 0x09, 0x09, 0x06],
  'Q': [0x3e, 0x41, 0x51, 0x21, 0x5e],
  'R': [0x7f, 0x09, 0x19, 0x29, 0x46],
  'S': [0x46, 0x49, 0x49, 0x49, 0x31],
  'T': [0x01, 0x01, 0x7f, 0x01, 0x01],
  'U': [0x3f, 0x40, 0x40, 0x40, 0x3f],
  'V': [0x1f, 0x20, 0x40, 0x20, 0x1f],
  'W': [0x3f, 0x40, 0x38, 0x40, 0x3f],
  'X': [0x63, 0x14, 0x08, 0x14, 0x63],
  'Y': [0x07, 0x08, 0x70, 0x08, 0x07],
  'Z': [0x61, 0x51, 0x49, 0x45, 0x43],
  '[': [0x00, 0x7f, 0x41, 0x41, 0x00],
  '\\': [0x02, 0x04, 0x08, 0x10, 0x20],
  ']': [0x00, 0x41, 0x41, 0x7f, 0x00],
  '^': [0x04, 0x02, 0x01, 0x02, 0x04],
  '_': [0x40, 0x40, 0x40, 0x40, 0x40],
  '`': [0x00, 0x01, 0x02, 0x04, 0x00],
  'a': [0x20, 0x54, 0x54, 0x54, 0x78],
  'b': [0x7f, 0x48, 0x44, 0x44, 0x38],
  'c': [0x38, 0x44, 0x44, 0x44, 0x20],
  'd': [0x38, 0x44, 0x44, 0x48, 0x7f],
  'e': [0x38, 0x54, 0x54, 0x54, 0x18],
  'f': [0x08, 0x7e, 0x09, 0x01, 0x02],
  'g': [0x0c, 0x52, 0x52, 0x52, 0x3e],
  'h': [0x7f, 0x08, 0x04, 0x04, 0x78],
  'i': [0x00, 0x44, 0x7d, 0x40, 0x00],
  'j': [0x20, 0x40, 0x44, 0x3d, 0x00],
  'k': [0x7f, 0x10, 0x28, 0x44, 0x00],
  'l': [0x00, 0x41, 0x7f, 0x40, 0x00],
  'm': [0x7c, 0x04, 0x18, 0x04, 0x78],
  'n': [0x7c, 0x08, 0x04, 0x04, 0x78],
  'o': [0x38, 0x44, 0x44, 0x44, 0x38],
  'p': [0x7c, 0x14, 0x14, 0x14, 0x08],
  'q': [0x08, 0x14, 0x14, 0x18, 0x7c],
  'r': [0x7c, 0x08, 0x04, 0x04, 0x08],
  's': [0x48, 0x54, 0x54, 0x54, 0x20],
  't': [0x04, 0x3f, 0x44, 0x40, 0x20],
  'u': [0x3c, 0x40, 0x40, 0x20, 0x7c],
  'v': [0x1c, 0x20, 0x40, 0x20, 0x1c],
  'w': [0x3c, 0x40, 0x30, 0x40, 0x3c],
  'x': [0x44, 0x28, 0x10, 0x28, 0x44],
  'y': [0x0c, 0x50, 0x50, 0x50, 0x3c],
  'z': [0x44, 0x64, 0x54, 0x4c, 0x44],
  '{': [0x00, 0x08, 0x36, 0x41, 0x00],
  '|': [0x00, 0x00, 0x7f, 0x00, 0x00],
  '}': [0x00, 0x41, 0x36, 0x08, 0x00],
  '~': [0x10, 0x08, 0x08, 0x10, 0x08],
};

type RGBA = [number, number, number, number];

class CanvasBuf {
  readonly w: number;
  readonly h: number;
  readonly buf: Uint8Array;
  private readonly scale: number;

  constructor(width: number, height: number) {
    this.w = width;
    this.h = height;
    this.scale = width / 450;
    this.buf = new Uint8Array(width * height * 4);
  }

  private sx(v: number): number {
    return Math.round(v * this.scale);
  }

  fill(c: RGBA): void {
    const [r, g, b, a] = c;
    const d = this.buf;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = a;
    }
  }

  fillVerticalGradient(top: RGBA, bottom: RGBA): void {
    const d = this.buf;
    for (let y = 0; y < this.h; y++) {
      const t = y / Math.max(1, this.h - 1);
      const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
      const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
      const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
      const rowOff = y * this.w * 4;
      for (let x = 0; x < this.w; x++) {
        const i = rowOff + x * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      }
    }
  }

  private blendPixel(px: number, py: number, c: RGBA): void {
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = (py * this.w + px) * 4;
    const a = c[3] / 255;
    if (a >= 0.999) {
      this.buf[i] = c[0];
      this.buf[i + 1] = c[1];
      this.buf[i + 2] = c[2];
      this.buf[i + 3] = 255;
    } else if (a > 0) {
      const inv = 1 - a;
      this.buf[i] = Math.round(this.buf[i] * inv + c[0] * a);
      this.buf[i + 1] = Math.round(this.buf[i + 1] * inv + c[1] * a);
      this.buf[i + 2] = Math.round(this.buf[i + 2] * inv + c[2] * a);
      this.buf[i + 3] = 255;
    }
  }

  rect(x: number, y: number, w: number, h: number, c: RGBA): void {
    const x0 = Math.max(0, this.sx(x));
    const y0 = Math.max(0, this.sx(y));
    const x1 = Math.min(this.w, this.sx(x + w));
    const y1 = Math.min(this.h, this.sx(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.blendPixel(px, py, c);
      }
    }
  }

  roundRect(x: number, y: number, w: number, h: number, r: number, c: RGBA): void {
    const x0 = this.sx(x);
    const y0 = this.sx(y);
    const x1 = this.sx(x + w);
    const y1 = this.sx(y + h);
    const rad = Math.min(this.sx(r), Math.floor((x1 - x0) / 2), Math.floor((y1 - y0) / 2));
    const r2 = rad * rad;
    const cxL = x0 + rad;
    const cxR = x1 - rad - 1;
    const cyT = y0 + rad;
    const cyB = y1 - rad - 1;

    for (let py = Math.max(0, y0); py < Math.min(this.h, y1); py++) {
      for (let px = Math.max(0, x0); px < Math.min(this.w, x1); px++) {
        let inside = true;
        if (px < cxL && py < cyT) {
          const dx = cxL - px;
          const dy = cyT - py;
          inside = dx * dx + dy * dy <= r2;
        } else if (px > cxR && py < cyT) {
          const dx = px - cxR;
          const dy = cyT - py;
          inside = dx * dx + dy * dy <= r2;
        } else if (px < cxL && py > cyB) {
          const dx = cxL - px;
          const dy = py - cyB;
          inside = dx * dx + dy * dy <= r2;
        } else if (px > cxR && py > cyB) {
          const dx = px - cxR;
          const dy = py - cyB;
          inside = dx * dx + dy * dy <= r2;
        }
        if (inside) this.blendPixel(px, py, c);
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: RGBA): void {
    const pxC = this.sx(cx);
    const pyC = this.sx(cy);
    const rad = this.sx(r);
    const r2 = rad * rad;
    for (let py = Math.max(0, pyC - rad); py <= Math.min(this.h - 1, pyC + rad); py++) {
      for (let px = Math.max(0, pxC - rad); px <= Math.min(this.w - 1, pxC + rad); px++) {
        const dx = px - pxC;
        const dy = py - pyC;
        if (dx * dx + dy * dy <= r2) this.blendPixel(px, py, c);
      }
    }
  }

  ring(cx: number, cy: number, rOuter: number, rInner: number, c: RGBA): void {
    const pxC = this.sx(cx);
    const pyC = this.sx(cy);
    const ro = this.sx(rOuter);
    const ri = this.sx(rInner);
    const ro2 = ro * ro;
    const ri2 = ri * ri;
    for (let py = Math.max(0, pyC - ro); py <= Math.min(this.h - 1, pyC + ro); py++) {
      for (let px = Math.max(0, pxC - ro); px <= Math.min(this.w - 1, pxC + ro); px++) {
        const dx = px - pxC;
        const dy = py - pyC;
        const d2 = dx * dx + dy * dy;
        if (d2 <= ro2 && d2 >= ri2) this.blendPixel(px, py, c);
      }
    }
  }

  text(str: string, x: number, y: number, size: number, c: RGBA, maxChars = 48): void {
    const safe = str.slice(0, maxChars);
    const pxSize = Math.max(1, Math.round(size * this.scale));
    let curX = this.sx(x);
    const curY = this.sx(y);
    for (let idx = 0; idx < safe.length; idx++) {
      const ch = safe[idx];
      const glyph = FONT_5X7[ch] || FONT_5X7[' '];
      for (let col = 0; col < 5; col++) {
        const bits = glyph[col];
        for (let row = 0; row < 7; row++) {
          if ((bits >> row) & 1) {
            for (let dy = 0; dy < pxSize; dy++) {
              for (let dx = 0; dx < pxSize; dx++) {
                this.blendPixel(curX + col * pxSize + dx, curY + row * pxSize + dy, c);
              }
            }
          }
        }
      }
      curX += 6 * pxSize;
    }
  }
}

export function renderPhoneJpeg(
  state: PhoneRenderState,
  targetWidth = 450,
  jpegQuality = 72
): Buffer {
  const w = Math.max(240, Math.min(1080, targetWidth));
  const h = Math.round((w * 19.5) / 9);
  const cv = new CanvasBuf(w, h);

  if (!state.screenOn) {
    cv.fill([6, 7, 10, 255]);
    const encoded = jpeg.encode({ data: cv.buf, width: w, height: h }, jpegQuality);
    return encoded.data;
  }

  const dark = state.darkTheme;
  const bgTop: RGBA = dark ? [18, 19, 28, 255] : [245, 246, 255, 255];
  const bgBot: RGBA = dark ? [24, 27, 46, 255] : [223, 224, 255, 255];
  const surface: RGBA = dark ? [30, 32, 42, 255] : [255, 255, 255, 255];
  const surfaceAlt: RGBA = dark ? [41, 42, 55, 255] : [240, 241, 251, 255];
  const onSurface: RGBA = dark ? [232, 232, 240, 255] : [27, 27, 33, 255];
  const muted: RGBA = dark ? [168, 170, 188, 255] : [92, 94, 110, 255];
  const primary: RGBA = dark ? [185, 195, 255, 255] : [61, 90, 254, 255];
  const onPrimary: RGBA = dark ? [17, 39, 127, 255] : [255, 255, 255, 255];
  const primaryContainer: RGBA = dark ? [44, 62, 150, 255] : [223, 224, 255, 255];

  cv.fillVerticalGradient(bgTop, bgBot);

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;

  // Status Bar (y: 0..42)
  cv.text(timeStr, 24, 16, 2, onSurface);
  cv.text(`${state.battery}%`, 365, 16, 2, onSurface);
  cv.roundRect(410, 16, 22, 13, 3, muted);
  cv.roundRect(412, 18, Math.max(2, Math.round((18 * state.battery) / 100)), 9, 2, state.charging ? [30, 142, 62, 255] : onSurface);

  if (state.locked) {
    // Lock Screen
    cv.text(timeStr, 130, 170, 6, onSurface);
    cv.text('Dec 8  Tue', 165, 230, 2, muted);
    cv.roundRect(48, 340, 354, 110, 24, surface);
    cv.text('vitRemote Host Ready', 76, 368, 2, primary);
    cv.text('Tap or swipe up to unlock', 76, 402, 2, muted);

    cv.roundRect(140, 810, 170, 48, 24, primary);
    cv.text('Unlock', 188, 826, 2, onPrimary);
  } else if (state.activeApp === 'home') {
    // Clock & Date
    cv.text(timeStr, 36, 92, 5, onSurface);
    cv.text('Pixel 8  Remote Session', 38, 142, 2, muted);

    // Search bar (y: 196..252)
    cv.roundRect(24, 196, 402, 56, 28, surface);
    if (state.focusedField === 'search') {
      cv.roundRect(24, 196, 402, 56, 28, [61, 90, 254, 30]);
    }
    const qText = state.searchQuery ? state.searchQuery + (state.focusedField === 'search' ? '_' : '') : 'Search device or type...';
    cv.text(qText, 48, 217, 2, state.searchQuery ? onSurface : muted, 28);

    // Quick status card (y: 280..410)
    cv.roundRect(24, 280, 402, 132, 24, surface);
    cv.text('LAN Bridge', 46, 304, 2, primary);
    cv.text(`IP: ${state.wifiIp || '127.0.0.1'}`, 46, 336, 2, onSurface, 28);
    cv.text(`Audio Vol: ${state.vol}/${state.volMax}  (${state.ringer})`, 46, 368, 2, muted, 28);

    // App Grid (4 apps, 2x2)
    const apps: Array<{ label: string; sub: string; x: number; y: number; bg: RGBA }> = [
      { label: 'Notes', sub: `${state.notes.length} notes`, x: 24, y: 444, bg: [61, 90, 254, 255] },
      { label: 'Messages', sub: `${state.messages.length} msgs`, x: 232, y: 444, bg: [30, 142, 62, 255] },
      { label: 'Settings', sub: 'System', x: 24, y: 616, bg: [108, 71, 184, 255] },
      { label: 'Feed', sub: 'Scroll demo', x: 232, y: 616, bg: [217, 119, 6, 255] },
    ];
    for (const app of apps) {
      cv.roundRect(app.x, app.y, 194, 150, 24, surface);
      cv.roundRect(app.x + 20, app.y + 20, 48, 48, 14, app.bg);
      cv.text(app.label[0], app.x + 36, app.y + 34, 3, [255, 255, 255, 255]);
      cv.text(app.label, app.x + 20, app.y + 84, 2, onSurface);
      cv.text(app.sub, app.x + 20, app.y + 110, 2, muted);
    }

    // Bottom Dock
    cv.roundRect(24, 830, 402, 78, 28, surfaceAlt);
    cv.text('Tap an app to launch', 105, 861, 2, muted);
  } else if (state.activeApp === 'notes') {
    const note = state.notes[state.selectedNoteIdx] || state.notes[0];
    // App bar
    cv.rect(0, 46, 450, 62, surface);
    cv.text('<  Notes', 24, 68, 2, onSurface);
    cv.roundRect(336, 56, 90, 38, 19, primaryContainer);
    cv.text('New', 363, 68, 2, primary);

    // Note Title Field (y: 126..186)
    cv.roundRect(24, 126, 402, 60, 16, surface);
    if (state.focusedField === 'noteTitle') {
      cv.roundRect(24, 126, 402, 60, 16, [61, 90, 254, 25]);
    }
    const titleVal = (note?.title || '') + (state.focusedField === 'noteTitle' ? '_' : '');
    cv.text(titleVal || 'Note title...', 42, 148, 2, note?.title ? onSurface : muted, 28);

    // Note Body Field (y: 204..560)
    cv.roundRect(24, 204, 402, 356, 20, surface);
    if (state.focusedField === 'noteBody') {
      cv.roundRect(24, 204, 402, 356, 20, [61, 90, 254, 20]);
    }
    const bodyText = (note?.body || '') + (state.focusedField === 'noteBody' ? '_' : '');
    const lines = wrapText(bodyText || 'Tap here and type on your keyboard...', 28);
    for (let i = 0; i < Math.min(11, lines.length); i++) {
      cv.text(lines[i], 42, 228 + i * 28, 2, bodyText ? onSurface : muted, 29);
    }

    // Other Notes List (scrollable)
    cv.text('Saved Notes', 28, 582, 2, primary);
    for (let i = 0; i < state.notes.length; i++) {
      const y = 614 + i * 74 - state.scrollY;
      if (y < 590 || y > 880) continue;
      const selected = i === state.selectedNoteIdx;
      cv.roundRect(24, y, 402, 62, 16, selected ? primaryContainer : surface);
      cv.text(state.notes[i].title || 'Untitled', 42, y + 14, 2, onSurface, 26);
      cv.text(state.notes[i].body.replace(/\n/g, ' ') || 'Empty note', 42, y + 36, 2, muted, 28);
    }
  } else if (state.activeApp === 'messages') {
    cv.rect(0, 46, 450, 62, surface);
    cv.text('<  Messages', 24, 68, 2, onSurface);
    cv.text('Local Chat', 310, 68, 2, muted);

    // Message bubbles
    let y = 128 - state.scrollY;
    for (const msg of state.messages) {
      const msgLines = wrapText(msg.text, 22);
      const boxH = 38 + msgLines.length * 22;
      if (y + boxH > 110 && y < 810) {
        const isMe = msg.sender === 'me';
        const bx = isMe ? 108 : 24;
        const bw = 318;
        cv.roundRect(bx, y, bw, boxH, 18, isMe ? primary : surface);
        for (let l = 0; l < msgLines.length; l++) {
          cv.text(msgLines[l], bx + 16, y + 14 + l * 22, 2, isMe ? onPrimary : onSurface, 24);
        }
        cv.text(msg.time, bx + bw - 74, y + boxH - 18, 1, isMe ? onPrimary : muted);
      }
      y += boxH + 14;
    }

    // Composer Bar (y: 828..900)
    cv.rect(0, 816, 450, 114, surfaceAlt);
    cv.roundRect(20, 832, 322, 56, 28, surface);
    const draft = state.messageDraft + (state.focusedField === 'message' ? '_' : '');
    cv.text(draft || 'Tap to type message...', 42, 853, 2, state.messageDraft ? onSurface : muted, 22);
    cv.roundRect(354, 832, 76, 56, 28, primary);
    cv.text('Send', 368, 853, 2, onPrimary);
  } else if (state.activeApp === 'settings') {
    cv.rect(0, 46, 450, 62, surface);
    cv.text('<  Settings', 24, 68, 2, onSurface);

    const items = [
      { title: 'Wi-Fi & Network', desc: state.wifiIp || 'Connected' },
      { title: 'Dark Theme', desc: state.darkTheme ? 'On (tap to toggle)' : 'Off (tap to toggle)' },
      { title: 'Media Volume', desc: `${state.vol} / ${state.volMax} · ${state.ringer}` },
      { title: 'Battery', desc: `${state.battery}%${state.charging ? ' · Charging' : ''}` },
      { title: 'Accessibility', desc: 'vitRemote control active' },
      { title: 'Display', desc: '1080x2340 · 440 dpi' },
      { title: 'About Phone', desc: 'Pixel 8 · Android 15 (API 35)' },
    ];
    for (let i = 0; i < items.length; i++) {
      const y = 128 + i * 96 - state.scrollY;
      if (y < 95 || y > 900) continue;
      cv.roundRect(24, y, 402, 82, 20, surface);
      cv.text(items[i].title, 44, y + 18, 2, onSurface, 26);
      cv.text(items[i].desc, 44, y + 46, 2, primary, 28);
    }
  } else if (state.activeApp === 'feed') {
    cv.rect(0, 46, 450, 62, surface);
    cv.text('<  Scroll Feed', 24, 68, 2, onSurface);
    cv.text('Drag or wheel', 280, 68, 2, muted);

    const cards = [
      { title: 'Low-Latency Capture', sub: 'Zero-copy virtual display stream' },
      { title: 'Real-Time Gestures', sub: 'Continued stroke injection over WS' },
      { title: 'Keyboard Bridge', sub: 'Direct text input and clipboard paste' },
      { title: 'Adaptive Bitrate', sub: 'Auto, Low, Medium, High profiles' },
      { title: 'Hardware Keys', sub: 'Power lock, power menu, volume +/-' },
      { title: 'Full Screenshots', sub: 'On-demand lossless frame capture' },
      { title: 'Device Telemetry', sub: 'Live battery, RAM, storage, uptime' },
    ];
    for (let i = 0; i < cards.length; i++) {
      const y = 128 + i * 116 - state.scrollY;
      if (y < 95 || y > 900) continue;
      cv.roundRect(24, y, 402, 100, 22, surface);
      cv.text(`0${i + 1}. ${cards[i].title}`, 44, y + 22, 2, primary, 27);
      cv.text(cards[i].sub, 44, y + 54, 2, muted, 29);
    }
  } else if (state.activeApp === 'recents') {
    cv.text('Recent Apps', 28, 72, 3, onSurface);
    const recents: Array<{ name: string; app: PhoneScreen }> = [
      { name: 'Notes', app: 'notes' },
      { name: 'Messages', app: 'messages' },
      { name: 'Settings', app: 'settings' },
      { name: 'Scroll Feed', app: 'feed' },
    ];
    for (let i = 0; i < recents.length; i++) {
      const y = 140 + i * 165;
      cv.roundRect(36, y, 378, 144, 24, surface);
      cv.roundRect(56, y + 22, 44, 44, 12, primaryContainer);
      cv.text(recents[i].name[0], 71, y + 34, 2, primary);
      cv.text(recents[i].name, 118, y + 36, 2, onSurface);
      cv.text('Tap card to switch', 118, y + 84, 2, muted);
    }
    cv.roundRect(140, 824, 170, 44, 22, primaryContainer);
    cv.text('Go Home', 180, 839, 2, primary);
  }

  // Notification Shade Overlay
  if (state.notifOpen) {
    cv.rect(0, 42, 450, 933, [0, 0, 0, 120]);
    cv.roundRect(16, 54, 418, 360, 28, surface);
    cv.text('Quick Settings', 42, 82, 2, onSurface);
    cv.roundRect(38, 120, 178, 64, 20, primaryContainer);
    cv.text('Wi-Fi: Active', 58, 145, 2, primary);
    cv.roundRect(234, 120, 178, 64, 20, primaryContainer);
    cv.text(`Theme: ${dark ? 'Dark' : 'Light'}`, 254, 145, 2, primary);
    cv.roundRect(38, 204, 374, 96, 20, surfaceAlt);
    cv.text('vitRemote Service', 58, 226, 2, onSurface);
    cv.text('Screen mirroring ready on LAN', 58, 256, 2, muted);
    cv.text('Tap outside to close', 132, 368, 2, muted);
  }

  // Volume HUD Overlay (right edge)
  if (Date.now() < state.volumeHudUntil) {
    cv.roundRect(370, 280, 56, 240, 28, surface);
    const pct = state.volMax > 0 ? state.vol / state.volMax : 0;
    const fillH = Math.round(160 * pct);
    cv.roundRect(390, 310, 16, 160, 8, surfaceAlt);
    if (fillH > 0) {
      cv.roundRect(390, 310 + (160 - fillH), 16, fillH, 8, primary);
    }
    cv.text(String(state.vol), state.vol >= 10 ? 386 : 392, 486, 2, onSurface);
  }

  // Power Menu Overlay
  if (state.powerMenuOpen) {
    cv.rect(0, 0, 450, 975, [0, 0, 0, 150]);
    cv.roundRect(48, 300, 354, 360, 28, surface);
    cv.text('Power Options', 138, 334, 2, onSurface);
    const btns = [
      { label: 'Lock Screen', y: 388, bg: primaryContainer, fg: primary },
      { label: 'Screenshot', y: 462, bg: surfaceAlt, fg: onSurface },
      { label: 'Cancel', y: 564, bg: surfaceAlt, fg: muted },
    ];
    for (const b of btns) {
      cv.roundRect(78, b.y, 294, 56, 20, b.bg);
      cv.text(b.label, 148, b.y + 20, 2, b.fg);
    }
  }

  // Toast Overlay
  if (state.toastText && Date.now() < state.toastUntil) {
    cv.roundRect(65, 845, 320, 44, 22, [27, 27, 33, 230]);
    cv.text(state.toastText, 92, 860, 2, [255, 255, 255, 255], 24);
  }

  // Touch Indicator
  if (state.touchActive && state.touchX !== null && state.touchY !== null) {
    const px = (state.touchX / 10000) * 450;
    const py = (state.touchY / 10000) * 975;
    cv.circle(px, py, 16, [61, 90, 254, 80]);
    cv.ring(px, py, 20, 16, [61, 90, 254, 200]);
  }

  // Gesture Home Bar (y: 952)
  cv.roundRect(150, 954, 150, 6, 3, muted);

  const encoded = jpeg.encode({ data: cv.buf, width: w, height: h }, jpegQuality);
  return encoded.data;
}

function wrapText(text: string, maxCols: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) {
      out.push('');
      continue;
    }
    let idx = 0;
    while (idx < para.length) {
      out.push(para.slice(idx, idx + maxCols));
      idx += maxCols;
    }
  }
  return out;
}
