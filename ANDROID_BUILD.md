# Building the Native Android APK (Capacitor)

Atelier Touch is pre-configured with **Capacitor 9** (`com.ateliertouch.studio`), including native Android edge-to-edge status bar theming, system back-button handling, native linear haptics, and Android Filesystem/Share PNG export.

## Prerequisites
- **Node.js 24+** (for Capacitor CLI 9)
- **Android Studio** (with Android 17 / SDK 37, AGP 9.4+, & JDK 21+ installed)

## 1. Install dependencies & sync the web bundle into `android/`
```bash
npm install
npm run android:sync
```

## 2. Build & run on your Samsung / Android device
### Option A — Android Studio (recommended)
```bash
npm run android:open
```
In Android Studio:
1. Connect your Samsung phone via USB (with **USB Debugging** enabled) or choose an emulator.
2. Click **Run** (▶) to install directly, or go to **Build → Build Bundle(s) / APK(s) → Build APK(s)** to generate an `.apk` file.

### Option B — Command Line (Gradle)
```bash
cd android
./gradlew assembleDebug
```
The debug APK will be generated at:
`android/app/build/outputs/apk/debug/app-debug.apk`

## Notes for Samsung S Pen
- The Capacitor Android WebView preserves full `PointerEvent` pressure, tilt (`tiltX`/`tiltY`), twist, hover, and S Pen barrel button input.
- Exported PNGs save directly to `Documents/AtelierTouch/` or open the native Android Share sheet.
