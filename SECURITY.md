# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| `0.1.0` in `package.json`, installed from the latest debug APK on [Releases](https://github.com/Sunny10-coder/memory-ai/releases) (currently `v0.1.4`) | Yes |
| Older debug tags `v0.1.2` and `v0.1.3` | No |

Release tags are the GitHub Actions run number (`v0.1.<run>`), not a separate app version. The About screen text "Version 1.0" is not a release.

These builds are debug APKs. They are not a Play Store listing.

## Reporting a vulnerability

Report a vulnerability privately. Do not open a public GitHub issue, and do not include an API key, backup file, or memory contents in the report.

Use GitHub private vulnerability reporting:

1. Open [Security advisories](https://github.com/Sunny10-coder/memory-ai/security/advisories) for this repository.
2. Choose **Report a vulnerability** and submit a draft advisory.

Private vulnerability reporting is not enabled on this repository yet. Until it is, the report button is hidden. The maintainer turns it on under **Settings → Advanced Security → Private vulnerability reporting**. After that, the advisory form above is the private channel. There is no security email address.

Please describe the affected version or release tag, the steps to trigger the issue, and the impact (for example a key leaving the device, a backup that decrypts without the passphrase, or script execution from a shared string).

We will acknowledge a private report on the advisory and use that thread for the fix.
