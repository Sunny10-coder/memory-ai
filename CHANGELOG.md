# Changelog

## 0.1.0 - 2026-11-15

First published version of Memory AI (`package.json` version `0.1.0`). Debug APKs built from this line are tagged `v0.1.<GitHub Actions run number>` and attached to Releases as `MemoryAI.apk`.

- Save text, voice notes, images, camera photos, files, and shared text on the device in IndexedDB.
- Suggest a collection from the text, and let the user create, rename, merge, and delete collections.
- Title and summarise on the device. Optionally call Gemini or NVIDIA after cloud consent, with a fallback chain and retry. This build has no built-in Grok key.
- Fetch a shared http(s) page and name the memory from that page.
- Search locally, including a hash-embedding fallback, and ask a cloud model about the matches.
- Recycle bin with a 30-day retention, reminders, related notes, PIN lock, dark and light themes, and an encrypted `.mia` backup.
- Android share target for text, built in GitHub Actions, which also runs `npm test` and `npm run build`.
