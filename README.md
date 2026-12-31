# MovePlay 3D — Kids Motion Playground

A stylized 3D motion-controlled game for kids where a 3D toy avatar mimics their live body movements (running, jumping, ducking, waving, leaning, and moving across lanes) across colorful play areas — on **iPhone, Android, Desktop, and TV**!

## Features
- **Real-Time AI Body Tracking** powered by on-device MediaPipe Pose Landmarker (video never leaves the device — 100% kid-safe & private!).
- **5 Articulated 3D Toy Avatars**: Bibo Bot 🤖, Rexy Dino 🦖, Astro Nova 🧑‍🚀, Capt. Zoom 🦸, and Mochi Cat 🐱.
- **4 Stylized 3D Play Areas**: Metro Subway 🚇, Sunny Street 🏙️, Wonder Park 🎠, and Cosmic Moon 🚀.
- **2 Kid-Friendly Modes**:
  - **Free Play** — Pure movement mimicry, floating bubbles, sparkles, and zero fail states.
  - **Star Runner** — Collect golden stars & high rainbow gems, jump over toy hurdles, and duck under glowing limbo arches!
- **Dual TV Connection Modes**:
  - **Wireless TV Cast**: Open `/?mode=tv` on your Smart TV browser (or laptop plugged into your TV), then scan the QR code or enter the 4-digit Room Code on your phone. Your phone acts as the motion camera + remote control while your TV renders the full-screen 3D world!
  - **Direct Screen Mirroring**: Mirror iPhone (AirPlay) or Android (Cast / Smart View / HDMI) and tap **Fullscreen** for a clean TV experience.
- **Built-in Demo Mode**: Test every move instantly with on-screen buttons or keyboard (`A/D` or `◀/▶`, `Space` jump, `S/▼` duck, `W` wave).

## Run Locally
```bash
npm install
npm run dev
```
- Main game: `http://localhost:5173`
- Smart TV Receiver screen: `http://localhost:5173/?mode=tv`

### Production / Home Wi-Fi TV Server
```bash
npm run build
npm run tv-server
```

## Packaging for Android & iPhone (Capacitor)
1. Build the web bundle:
   ```bash
   npm run build
   ```
2. **Android** (requires Android Studio + JDK):
   ```bash
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
   Ensure `android/app/src/main/AndroidManifest.xml` includes:
   ```xml
   <uses-permission android:name="android.permission.CAMERA" />
   ```
3. **iPhone / iOS** (requires macOS + Xcode):
   ```bash
   npx cap add ios
   npx cap sync ios
   npx cap open ios
   ```
   Ensure `ios/App/App/Info.plist` includes:
   ```xml
   <key>NSCameraUsageDescription</key>
   <string>MovePlay 3D uses the camera on your device so your 3D avatar can copy your movements.</string>
   ```
