# Memory AI

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Build Android APK](https://github.com/Sunny10-coder/memory-ai/actions/workflows/android.yml/badge.svg)](https://github.com/Sunny10-coder/memory-ai/actions/workflows/android.yml)

Memory AI is a private notes app for an Android phone. You save text, voice, photos, and links, and they stay on the device. It is for someone who wants that notebook without an account. Cloud titles and summaries are optional and use a Gemini or NVIDIA key you add in settings.

The debug APK is attached to [Releases](https://github.com/Sunny10-coder/memory-ai/releases) as `MemoryAI.apk`. Download it, allow installs from your browser, and open it. This is a debug build, not a Play Store listing. Current release tags are `v0.1.2`, `v0.1.3`, and `v0.1.4`.

## Features

- Save text, a voice recording (with an editable speech-to-text transcript when the browser provides it), gallery images, a camera photo, or a file. Text files are stored with the note. A PDF is not parsed as a document; the app keeps parenthesized text strings it can see in the file bytes.
- Keep every memory, attachment, collection, and chat in IndexedDB on the device. There is no account.
- File a memory into a collection yourself, or let on-device rules suggest one when the text is specific enough (for example Travel, Work, Documents, GitHub, Promo, Movie watchlist, or Tools). Rename, merge, and delete collections.
- Write a title, summary, and tags on the device. After you allow cloud processing, the same job can run on Gemini or NVIDIA. A small image preview is sent only when "Send image previews" is on. The original stays on the phone.
- Search on the device by words, kind (voice, image, text, file), source name, and phrases such as "yesterday" or "last week". If the words miss, a local 128-dimension hash embedding can rank similar notes. Ask a question over the matches when cloud processing is on.
- Open a memory to see related notes, image text returned by a cloud analysis, a reminder, and a rough token estimate.
- Soft-delete into a recycle bin for 30 days, or delete immediately when the bin is off.
- Lock the app with a PIN (PBKDF2). Encrypt a `.mia` backup with a passphrase you choose (AES-GCM). Gemini and NVIDIA keys are encrypted in the same database.
- On the Android build, accept shared text from other apps. A shared http(s) link is fetched from the device before cloud consent is checked, so the title can come from the page instead of the site name.
- Switch between dark and light. Choose an AI language of English, Malayalam, Hindi, Tamil, Arabic, or "match the content".

Grok is listed as a provider and is the default, but this build has no built-in Grok key. With automatic fallback on, a saved Gemini or NVIDIA key is used next, and otherwise the on-device title is kept.

The page loads Roboto from Google Fonts. Memory contents are not sent there. Tapping Test on a provider sends that provider's saved key even when cloud processing is off.

## Tech stack

- React 19 and TypeScript, bundled with Vite 6 and Tailwind CSS 4
- Zustand for app state
- IndexedDB for memories, files, collections, chats, and settings
- Capacitor 7 for the Android app (`com.memoryai.app`)
- Gemini `generateContent` and NVIDIA `https://integrate.api.nvidia.com/v1/chat/completions`, called from the device with the key you save
- Node's built-in test runner for `src/lib/memory/logic.test.ts`
- GitHub Actions (`.github/workflows/android.yml`) to test, build, and publish a debug APK on every push to `main`

## Prerequisites

- Node.js 22 and npm. The workflow uses Node 22. `npm test` runs with `node --experimental-strip-types`.
- For an APK: JDK 21, and an Android SDK with `platforms;android-35`, `platforms;android-36`, `build-tools;35.0.0`, and `build-tools;36.0.0`, matching the workflow.

API keys are typed into the app. The project does not read them from environment variables.

## Install, build, and run

Web app, from a fresh clone:

```bash
npm ci
npm test
npm run dev
```

`npm run dev` starts Vite at <http://localhost:5173> (`--host 0.0.0.0 --port 5173`).

```bash
npm run build
```

`npm run build` typechecks with `tsc -p tsconfig.json --noEmit`, then writes the static app to `dist/`.

Android debug APK. `android/` is generated and is not committed. `npm run android` builds the web app, adds the Capacitor Android project, patches permissions and the share target, and syncs web assets:

```bash
npm ci
npm test
npm run android
cd android && ./gradlew assembleDebug
```

`npx cap add android` is only for a clone that does not already have `android/`. If that directory exists, skip `cap add` and run:

```bash
npm run build
node scripts/patch-android.mjs
npx cap sync android
cd android && ./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions builds the same file on every push to `main` and attaches it to a new Release.

## Usage

1. Open the app and use the plus button for a voice note, text, image, or camera photo.
2. Use Search on the home screen. A question, or a request to summarise, shows **Ask Memory**. That call uses your selected cloud provider and only the memories that matched.
3. Open **Memory settings** from the more menu. **AI provider** is where you save a Gemini or NVIDIA key, pick a model, turn cloud processing on, send or withhold image previews, and set a PIN.
4. **Add from another app** pastes text or attaches files and records a source name such as Chrome or WhatsApp. On the installed APK, sharing text to Memory AI saves it and opens the collection it was filed into.
5. **Backup and restore** downloads an encrypted `.mia` file. Restore skips a memory that is already stored. **Storage** can erase local data after you type `DELETE`.

A three-finger swipe down, when **Swipe to save** is on, opens a text draft. It does not capture the screen.

## Roadmap

1. Default the provider to on-device analysis when no cloud key is saved. Grok is selected by default, and `aiStatus()` always reports it unavailable.
2. Save images shared from other apps. The manifest accepts `image/*`, and the activity only reads shared text.
3. Implement the side and volume voice shortcut, or change the copy that describes it. The setting is stored and is not read anywhere else, and the Android activity does not handle those buttons.
4. Show the `package.json` version (`0.1.0`) on the About screen, which currently says "Version 1.0", and publish releases from that version instead of a new `v0.1.<run number>` tag on every push to `main`.
5. Extend tests beyond `src/lib/memory/logic.test.ts` to provider fallback, backup encryption, and shared-link titles. Named HTML entities in a fetched page title are not decoded.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security issues privately, as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright (c) 2026 Sabith Salim.
