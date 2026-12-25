![](https://raw.githubusercontent.com/MaestroAI-Company/opera/v1.2.0-beta.5/distribution/updatebanner.png)

Everything from the previous betas still applies, see [v1.2.0-beta.4](https://github.com/MaestroAI-Company/opera/releases/tag/v1.2.0-beta.4).

## Third-party apps & scoped authorization

- **Browser `/authorize` consent screen**: authorize third-party CLI and web apps directly from Opera Web (supporting both localhost callbacks and popup `postMessage`), with admin-only checks, isolated `app_key` derivation for `app`-only clients, and toggleable scope checkboxes.
- **`pair/2` scope approval in `HubQrSheet`**: review and narrow requested permissions right after a client pairs, with a 5-second grace window and safe handling when no scopes are selected.
- **Validated inline app icons & anti-spoofing warnings**: third-party app icons (inline PNG/WebP up to 16 KiB) render in neutral frames across `/authorize`, `HubQrSheet`, `HubDeviceSheet`, and `HubOrbit`, with origin-mismatch and duplicate `app_id` warnings.

## Beta web channel & self-hosting

- **Opera Web beta channel (`beta.chat.maestroai.company`)**: added a beta toggle on official web hosts backed by a shared `.chat.maestroai.company` cookie and automatic redirects across all routes (including `/authorize` and `/passkey`).
- **Shared passkeys & custom instance URL**: `chat.maestroai.company` and `beta.chat.maestroai.company` now share the same passkey `rpId`, beta builds default to the beta instance URL, and desktop/Android honor the configured Opera instance URL for passkeys and share links.
- **Docker & runtime config**: added an `opera-web` Docker image, runtime `config.json` loading, and a unified `build-web.yml` workflow deploying stable and beta releases automatically.
- **Hardware security key icon**: passkeys using physical security keys now display a USB icon.
