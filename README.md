# CONTROL TOTAL

**By Jcar93** — **View and control your Android phone from any web browser on your local network — with low-latency H.264 video and real-time touch.**

No root · No ADB · No desktop app · No cloud

## Features

- **Live screen**: H.264 hardware-encoded video (`MediaProjection` + `MediaCodec`), up to 60 fps, adaptive quality (Auto / Low / Medium / High), plus Accessibility screenshot JPEG fallback.
- **Real-time touch**: Continued stroke gestures (`AccessibilityService`), tap, long-press, swipe, mouse-wheel scroll, right-click = Back.
- **Keyboard**: Type straight into the focused field on the phone; Backspace, Enter, paste.
- **Hardware keys**: Power (tap = screen off / wake, hold = power menu), volume ± (hold to repeat), Back / Home / Recents.
- **Screenshot**: Full-resolution capture (Android 11+) or current video frame.
- **Device info**: Model, Android version, battery, RAM, storage, volume, IP, uptime, stream statistics.
- **Secure by default**: 6-digit PIN, LAN only, optional self-signed HTTPS (`Tls.kt`) for WebCodecs low-latency mode.

## Building from source

```bash
./gradlew assembleDebug
```
