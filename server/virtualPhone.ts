import { renderPhoneJpeg, type PhoneRenderState, type PhoneScreen } from './frameRenderer.ts';
import { localIps } from './prefs.ts';

export interface VirtualPhoneEvents {
  onInfoChanged: () => void;
  onFrameDirty: () => void;
  onNotify: (type: 'ok' | 'err', message: string) => void;
  onScreenshot: (clientId: string, jpegPayload: Buffer) => void;
}

export class VirtualPhone {
  readonly state: PhoneRenderState;
  private events: VirtualPhoneEvents;
  private dragStartY = 0;
  private dragStartScroll = 0;
  private isDragging = false;

  constructor(events: VirtualPhoneEvents) {
    this.events = events;
    this.state = {
      screenOn: true,
      locked: false,
      activeApp: 'home',
      searchQuery: '',
      focusedField: null,
      notes: [
        {
          id: 'n1',
          title: 'vitRemote Checklist',
          body: 'Tap any field and type on your keyboard.\nUse mouse wheel or drag to scroll.',
        },
        {
          id: 'n2',
          title: 'LAN Shortcuts',
          body: 'Esc = Back\nRight-click = Back\nHold Power = Power menu',
        },
      ],
      selectedNoteIdx: 0,
      messages: [
        { id: 'm1', sender: 'them', text: 'Connected via LAN WebSocket.', time: '14:20' },
        { id: 'm2', sender: 'me', text: 'Latency feels snappy!', time: '14:21' },
      ],
      messageDraft: '',
      scrollY: 0,
      notifOpen: false,
      powerMenuOpen: false,
      vol: 9,
      volMax: 15,
      ringer: 'Ring',
      volumeHudUntil: 0,
      battery: 84,
      charging: true,
      wifiIp: localIps()[0] || '127.0.0.1',
      darkTheme: false,
      touchX: null,
      touchY: null,
      touchActive: false,
      toastText: null,
      toastUntil: 0,
    };
  }

  private dirty(infoChanged = false): void {
    this.events.onFrameDirty();
    if (infoChanged) this.events.onInfoChanged();
  }

  private showToast(msg: string): void {
    this.state.toastText = msg;
    this.state.toastUntil = Date.now() + 2000;
    this.dirty();
  }

  handleCommand(clientId: string, msg: string): string | null {
    if (!msg) return null;
    const cmd = msg[0];
    const arg = msg.length > 2 ? msg.slice(2) : '';

    switch (cmd) {
      case 'a':
        this.globalAction(clientId, arg);
        return null;
      case 'P':
        this.powerKey();
        return null;
      case 'v':
        this.adjustVolume(arg);
        return null;
      case 't': {
        const [x, y] = this.parseNums(arg);
        this.handleTap(clientId, x, y);
        return null;
      }
      case 'l': {
        const [x, y] = this.parseNums(arg);
        this.handleTap(clientId, x, y);
        return null;
      }
      case 's': {
        const [x1, y1, x2, y2] = this.parseNums(arg);
        this.handleSwipe(x1, y1, x2, y2);
        return null;
      }
      case 'd': {
        const [x, y] = this.parseNums(arg);
        this.state.touchX = x;
        this.state.touchY = y;
        this.state.touchActive = true;
        this.dragStartY = y;
        this.dragStartScroll = this.state.scrollY;
        this.isDragging = false;
        this.dirty();
        return null;
      }
      case 'm': {
        const [x, y] = this.parseNums(arg);
        this.state.touchX = x;
        this.state.touchY = y;
        const dy = Math.abs(y - this.dragStartY);
        if (dy > 140) {
          this.isDragging = true;
          const deltaPx = Math.round(((this.dragStartY - y) / 10000) * 975);
          this.state.scrollY = Math.max(0, Math.min(480, this.dragStartScroll + deltaPx));
        }
        this.dirty();
        return null;
      }
      case 'u': {
        const [x, y] = this.parseNums(arg);
        this.state.touchActive = false;
        if (!this.isDragging) {
          this.handleTap(clientId, x, y);
        } else if (this.state.locked && this.dragStartY - y > 1200) {
          this.state.locked = false;
        }
        this.state.touchX = null;
        this.state.touchY = null;
        this.isDragging = false;
        this.dirty();
        return null;
      }
      case 'x':
        return this.typeText(arg);
      case 'b':
        return this.backspace();
      case 'e':
        return this.enterKey();
      case 'c': {
        const jpg = renderPhoneJpeg(this.state, 720, 88);
        const out = Buffer.allocUnsafe(1 + jpg.length);
        out[0] = 2; // MSG_SCREENSHOT
        jpg.copy(out, 1);
        this.events.onScreenshot(clientId, out);
        return null;
      }
      default:
        return null;
    }
  }

  private parseNums(s: string): number[] {
    return s.split(',').map((v) => Number.parseInt(v.trim(), 10) || 0);
  }

  private globalAction(clientId: string, action: string): void {
    switch (action) {
      case 'back':
        if (this.state.powerMenuOpen) {
          this.state.powerMenuOpen = false;
        } else if (this.state.notifOpen) {
          this.state.notifOpen = false;
        } else if (this.state.focusedField) {
          this.state.focusedField = null;
        } else if (this.state.activeApp !== 'home') {
          this.state.activeApp = 'home';
          this.state.scrollY = 0;
        }
        this.dirty();
        break;
      case 'home':
        this.state.powerMenuOpen = false;
        this.state.notifOpen = false;
        this.state.focusedField = null;
        this.state.activeApp = 'home';
        this.state.scrollY = 0;
        this.dirty();
        break;
      case 'recents':
        this.state.powerMenuOpen = false;
        this.state.notifOpen = false;
        this.state.focusedField = null;
        this.state.activeApp = 'recents';
        this.state.scrollY = 0;
        this.dirty();
        break;
      case 'notif':
      case 'qs':
        this.state.notifOpen = !this.state.notifOpen;
        this.dirty();
        break;
      case 'power':
        if (!this.state.screenOn) {
          this.state.screenOn = true;
          this.state.locked = true;
        }
        this.state.powerMenuOpen = true;
        this.dirty(true);
        break;
      case 'lock':
        this.state.screenOn = false;
        this.state.locked = true;
        this.state.powerMenuOpen = false;
        this.dirty(true);
        break;
      case 'shot': {
        const jpg = renderPhoneJpeg(this.state, 720, 88);
        const out = Buffer.allocUnsafe(1 + jpg.length);
        out[0] = 2;
        jpg.copy(out, 1);
        this.events.onScreenshot(clientId, out);
        this.showToast('Screenshot captured');
        break;
      }
      default:
        this.events.onNotify('err', `Unsupported action: ${action}`);
    }
  }

  private powerKey(): void {
    if (this.state.screenOn) {
      this.state.screenOn = false;
      this.state.locked = true;
      this.state.powerMenuOpen = false;
    } else {
      this.state.screenOn = true;
    }
    this.dirty(true);
  }

  private adjustVolume(dir: string): void {
    if (dir === 'up') {
      this.state.vol = Math.min(this.state.volMax, this.state.vol + 1);
    } else if (dir === 'down') {
      this.state.vol = Math.max(0, this.state.vol - 1);
    } else if (dir === 'mute') {
      this.state.vol = this.state.vol === 0 ? 8 : 0;
    }
    this.state.ringer = this.state.vol === 0 ? 'Silent' : 'Ring';
    this.state.volumeHudUntil = Date.now() + 2000;
    this.dirty(true);
  }

  private handleSwipe(x1: number, y1: number, x2: number, y2: number): void {
    if (!this.state.screenOn) return;
    if (this.state.locked && y1 - y2 > 1200) {
      this.state.locked = false;
      this.dirty();
      return;
    }
    if (y1 < 800 && y2 - y1 > 1200) {
      this.state.notifOpen = true;
      this.dirty();
      return;
    }
    if (this.state.notifOpen && y1 - y2 > 1000) {
      this.state.notifOpen = false;
      this.dirty();
      return;
    }
    const deltaPx = Math.round(((y1 - y2) / 10000) * 975);
    this.state.scrollY = Math.max(0, Math.min(480, this.state.scrollY + deltaPx));
    this.dirty();
  }

  private handleTap(clientId: string, normX: number, normY: number): void {
    if (!this.state.screenOn) {
      this.state.screenOn = true;
      this.dirty(true);
      return;
    }
    const x = (normX / 10000) * 450;
    const y = (normY / 10000) * 975;

    if (this.state.powerMenuOpen) {
      if (x >= 78 && x <= 372) {
        if (y >= 388 && y <= 444) {
          this.state.powerMenuOpen = false;
          this.state.screenOn = false;
          this.state.locked = true;
          this.dirty(true);
          return;
        }
        if (y >= 462 && y <= 518) {
          this.state.powerMenuOpen = false;
          const jpg = renderPhoneJpeg(this.state, 720, 88);
          const out = Buffer.allocUnsafe(1 + jpg.length);
          out[0] = 2;
          jpg.copy(out, 1);
          this.events.onScreenshot(clientId, out);
          this.showToast('Screenshot saved');
          return;
        }
        if (y >= 564 && y <= 620) {
          this.state.powerMenuOpen = false;
          this.dirty();
          return;
        }
      }
      this.state.powerMenuOpen = false;
      this.dirty();
      return;
    }

    if (this.state.notifOpen) {
      if (y > 420) {
        this.state.notifOpen = false;
        this.dirty();
        return;
      }
      if (y >= 120 && y <= 184 && x >= 234 && x <= 412) {
        this.state.darkTheme = !this.state.darkTheme;
        this.dirty();
        return;
      }
      return;
    }

    if (this.state.locked) {
      if (y >= 780 && y <= 880) {
        this.state.locked = false;
        this.dirty();
      }
      return;
    }

    // Top-left back button in sub-apps
    if (this.state.activeApp !== 'home' && this.state.activeApp !== 'recents' && y >= 46 && y <= 108 && x <= 180) {
      this.state.activeApp = 'home';
      this.state.focusedField = null;
      this.state.scrollY = 0;
      this.dirty();
      return;
    }

    if (this.state.activeApp === 'home') {
      if (y >= 196 && y <= 252 && x >= 24 && x <= 426) {
        this.state.focusedField = 'search';
        this.dirty();
        return;
      }
      this.state.focusedField = null;
      if (y >= 444 && y <= 594) {
        this.openApp(x < 225 ? 'notes' : 'messages');
      } else if (y >= 616 && y <= 766) {
        this.openApp(x < 225 ? 'settings' : 'feed');
      } else {
        this.dirty();
      }
      return;
    }

    if (this.state.activeApp === 'notes') {
      if (y >= 56 && y <= 94 && x >= 336 && x <= 426) {
        const idx = this.state.notes.length;
        this.state.notes.unshift({ id: `n${Date.now()}`, title: `Note ${idx + 1}`, body: '' });
        this.state.selectedNoteIdx = 0;
        this.state.focusedField = 'noteBody';
        this.dirty();
        return;
      }
      if (y >= 126 && y <= 186) {
        this.state.focusedField = 'noteTitle';
        this.dirty();
        return;
      }
      if (y >= 204 && y <= 560) {
        this.state.focusedField = 'noteBody';
        this.dirty();
        return;
      }
      for (let i = 0; i < this.state.notes.length; i++) {
        const ny = 614 + i * 74 - this.state.scrollY;
        if (y >= ny && y <= ny + 62) {
          this.state.selectedNoteIdx = i;
          this.state.focusedField = 'noteBody';
          this.dirty();
          return;
        }
      }
      this.state.focusedField = null;
      this.dirty();
      return;
    }

    if (this.state.activeApp === 'messages') {
      if (y >= 832 && y <= 888) {
        if (x >= 354) {
          this.sendDraftMessage();
          return;
        }
        this.state.focusedField = 'message';
        this.dirty();
        return;
      }
      this.state.focusedField = null;
      this.dirty();
      return;
    }

    if (this.state.activeApp === 'settings') {
      const idx = Math.floor((y + this.state.scrollY - 128) / 96);
      if (idx === 1) {
        this.state.darkTheme = !this.state.darkTheme;
        this.showToast(this.state.darkTheme ? 'Dark theme enabled' : 'Light theme enabled');
      } else if (idx === 2) {
        this.adjustVolume('up');
      }
      return;
    }

    if (this.state.activeApp === 'recents') {
      if (y >= 824 && y <= 868) {
        this.openApp('home');
        return;
      }
      const apps: PhoneScreen[] = ['notes', 'messages', 'settings', 'feed'];
      const idx = Math.floor((y - 140) / 165);
      if (idx >= 0 && idx < apps.length) {
        this.openApp(apps[idx]);
      }
    }
  }

  private openApp(app: PhoneScreen): void {
    this.state.activeApp = app;
    this.state.focusedField = null;
    this.state.scrollY = 0;
    this.dirty();
  }

  private typeText(text: string): string | null {
    if (!this.state.focusedField) {
      return 'Tap a text field on the phone first';
    }
    if (this.state.focusedField === 'search') {
      this.state.searchQuery += text;
    } else if (this.state.focusedField === 'noteTitle') {
      const note = this.state.notes[this.state.selectedNoteIdx];
      if (note) note.title += text;
    } else if (this.state.focusedField === 'noteBody') {
      const note = this.state.notes[this.state.selectedNoteIdx];
      if (note) note.body += text;
    } else if (this.state.focusedField === 'message') {
      this.state.messageDraft += text;
    }
    this.dirty();
    return null;
  }

  private backspace(): string | null {
    if (!this.state.focusedField) {
      return 'Tap a text field on the phone first';
    }
    if (this.state.focusedField === 'search') {
      this.state.searchQuery = this.state.searchQuery.slice(0, -1);
    } else if (this.state.focusedField === 'noteTitle') {
      const note = this.state.notes[this.state.selectedNoteIdx];
      if (note) note.title = note.title.slice(0, -1);
    } else if (this.state.focusedField === 'noteBody') {
      const note = this.state.notes[this.state.selectedNoteIdx];
      if (note) note.body = note.body.slice(0, -1);
    } else if (this.state.focusedField === 'message') {
      this.state.messageDraft = this.state.messageDraft.slice(0, -1);
    }
    this.dirty();
    return null;
  }

  private enterKey(): string | null {
    if (!this.state.focusedField) {
      return 'Tap a text field on the phone first';
    }
    if (this.state.focusedField === 'message') {
      this.sendDraftMessage();
    } else if (this.state.focusedField === 'noteBody') {
      const note = this.state.notes[this.state.selectedNoteIdx];
      if (note) note.body += '\n';
      this.dirty();
    } else if (this.state.focusedField === 'noteTitle') {
      this.state.focusedField = 'noteBody';
      this.dirty();
    } else if (this.state.focusedField === 'search') {
      const q = this.state.searchQuery.toLowerCase();
      if (q.includes('note')) this.openApp('notes');
      else if (q.includes('msg') || q.includes('mess')) this.openApp('messages');
      else if (q.includes('set')) this.openApp('settings');
      else if (q.includes('feed')) this.openApp('feed');
      else this.showToast(`Searched: ${this.state.searchQuery || 'empty'}`);
    }
    return null;
  }

  private sendDraftMessage(): void {
    const trimmed = this.state.messageDraft.trim();
    if (!trimmed) return;
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.state.messages.push({
      id: `m${Date.now()}`,
      sender: 'me',
      text: trimmed,
      time,
    });
    this.state.messageDraft = '';
    this.dirty();
  }
}
