# Memory AI

Private notes app for Android. Memories stay on the phone. Voice, text, image, and camera captures are saved locally. Cloud titles and summaries are optional and use a Gemini or NVIDIA key you add in settings.

## Install

The debug APK is attached to [Releases](https://github.com/Sunny10-coder/memory-ai/releases). Download `MemoryAI.apk`, allow installs from your browser, and open it.

This is a debug build, not a Play Store listing.

## Build it yourself

```bash
npm ci
npm test
npm run build
npx cap add android
node scripts/patch-android.mjs
npx cap sync android
cd android && ./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

GitHub Actions builds the same file on every push to `main`.
