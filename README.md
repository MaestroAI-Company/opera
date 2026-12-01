<div align="center">
  <img src="./public/og-image.png" alt="Opera" width="420" />

  # Maestro Opera

  **AI for all, privacy for freedom.**

  *The app is Maestro Opera. The assistant living inside it is called* **Maestro**.

  [maestroai.company](https://maestroai.company)

  <p>
    <img alt="platform" src="https://img.shields.io/badge/platform-Android%20%7C%20iOS%20%7C%20iPadOS%20%7C%20Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Web-FF1A1A?style=flat-square">
    <img alt="Expo" src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=flat-square&logo=expo&logoColor=white">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white">
    <img alt="License" src="https://img.shields.io/badge/license-AGPLv3-333333?style=flat-square">
  </p>
</div>

Maestro Opera is a privacy-first AI assistant. Run a model on the device itself, on your own Ollama server, on Ollama Cloud, or on any OpenAI-compatible endpoint. No account, and nothing leaves your device unless you pick an online model, a cloud sync or a web search.

With [Sampler](https://github.com/MaestroAI-Company/sampler-hub), models run on your own computer or server and are available on your phone, tablet or any other paired device, at home or away.

## One assistant, every device

Pair your phone, tablet and computer with your own [Sampler Hub](https://github.com/MaestroAI-Company/sampler-hub) in a few seconds: scan a QR code, or let Opera find the hub when it is on your local network. Share your models, and pick up any conversation anywhere.

<div align="center">
  <img src="./docs/readme/sampler-pairing.webp" alt="Pairing devices with Sampler Hub" width="800" />
</div>

## See it in action

<table>
  <tr>
    <th width="40%">Preview</th>
    <th width="60%">What it does</th>
  </tr>
  <tr>
    <td><img src="./docs/readme/mobile.png" alt="Opera on Android" width="300" /></td>
    <td valign="middle"><b>Chat anywhere</b><br /><br />A clean, fast chat on Android with your history, your models and your tools one tap away.</td>
  </tr>
  <tr>
    <td><img src="./docs/readme/assistant.png" alt="Maestro assistant overlay" width="300" /></td>
    <td valign="middle"><b>Maestro, over any app</b><br /><br />Set Opera as your default assistant and ask Maestro from the bottom of any screen, by voice or text.</td>
  </tr>
  <tr>
    <td><img src="./docs/readme/standby.png" alt="Opera standby mode" width="300" /></td>
    <td valign="middle"><b>Standby mode</b><br /><br />Turn your phone into a bedside assistant with a clock and a push-to-talk button always ready.</td>
  </tr>
  <tr>
    <td><img src="./docs/readme/desktop.png" alt="Opera on desktop" width="300" /></td>
    <td valign="middle"><b>Desktop and Sampler Hub</b><br /><br />Native on Windows, macOS and Linux, with every paired device visible at a glance, found automatically when it is on your local network.</td>
  </tr>
</table>

## Features

| | |
|---|---|
| Model providers | **Built-in** (Gemini Nano via Android AICore, Apple Foundation Models on iOS and macOS, or the browser's built-in model on web), **On-Device** (Hugging Face `.litertlm` models run with LiteRT-LM), **Ollama** (local or Ollama Cloud), **OpenAI-compatible** (Mistral, LM Studio…), **Sampler Hub** (models running on your own computer or server) |
| Tools | web search (DuckDuckGo), page fetching, math, clipboard, opening apps, sending messages, contacts, calendar, alarms, Android settings panels - each can be toggled on or off; native tool calling by default, with a prompt-based fallback you can force on models that lack it |
| MCP support | any OAuth-aware [Model Context Protocol](https://modelcontextprotocol.io) server plugs in and its tools show up in chat; tools can be `@mentioned`, and Opera asks before each MCP tool runs |
| Attachments | camera, photos, and documents (PDF, DOCX, plain text) |
| Voice | dictation through the system speech recognizer, or raw audio sent to models that accept it; Whisper runs in the browser on web; replies read aloud by the system voice or an on-device neural voice (Supertonic); "Maestro" wake word on Android and web |
| Live call | talk to Maestro in real time with OpenAI Realtime, Gemini Live or llama.cpp, camera included; the call runs inside the chat bar, which reacts while you speak and Maestro replies |
| Android integration | default assistant role, overlay over any app, screen capture with on-screen text selection and object detection, screen saver, home-screen quick actions |
| Widgets | home-screen widgets on Android and iOS, Live Activities on iOS |
| Desktop | Windows, macOS and Linux; the Mac App Store build bundles llama.cpp so models downloaded for Sampler Hub run locally; docked layout on Chromebooks, Android laptops and tablets |
| Rich replies | Markdown with KaTeX math and code highlighting, citations, reply suggestions; weather, maps, HTML and Mermaid widgets, isolated from the app |
| Sync & backup |Nextcloud/Google Drive sync encrypted with a PIN, local JSON export / import |
| Sampler Hub | run models on your own computer or server and use them from your phone, tablet or any other device, on your local network or from anywhere; pair with your own [Sampler Hub](https://github.com/MaestroAI-Company/sampler-hub) by QR code or one-time code, or let Opera find it on your local network; share its models and live voice across your devices, hub profiles and a customizable Sampler home that follow you on every device |
| Sharing | conversations shared as encrypted [PrivateBin](https://privatebin.info) links, key kept in the URL fragment, instance configurable |
| Settings search | find any setting, with shortcuts to pages and recent cards |
| Incognito mode | conversations that are never written to history |
| Bug reports | crash screen and in-app bug reports sent as GitHub issues, logs cleaned and masked |
| Languages | English, French, German, Spanish, Italian, Portuguese |

## Stack

| Layer | Technology |
|---|---|
| Mobile / Web UI | Expo (SDK 58), React Native 0.88, `expo-router`, React 19.3 |
| Desktop | Tauri 2.11 (Rust) |
| Hub client | `sampler-hub-client` (Rust, prebuilt for Android, iOS and web, version pinned in `sampler-hub-client.json`) |
| Local database | SQLite (`expo-sqlite`) |
| On-device AI | LiteRT-LM (`react-native-litert-lm`), Android AICore (Gemini Nano), Apple Foundation Models, ExecuTorch (on-screen object detection), ONNX Runtime (Supertonic voice, wake word), Whisper via `@huggingface/transformers` (web) |
| Native Android | Kotlin / Java (voice interaction service, overlay, screen capture, text selection, AICore bridge) |
| Native iOS | Swift (Apple Foundation Models, Sampler Hub bridge) |
| Crypto | `react-native-quick-crypto` / WebCrypto |
| Language | TypeScript 6, strict |

<details>
<summary><strong>Project structure</strong></summary>

```
src/
  app/                 expo-router screens (chat, onboarding, standby, oauth redirects)
  components/
    features/          feature UI (chat, drawers, overlay, settings sheets…)
    ui/                design-system primitives (buttons, inputs, cards…)
    toolwidgets/       shared blocks used by tool-result widgets
    widgets/           weather / maps / html / mermaid widgets
  services/
    ai/                providers, tools, generation pipeline, mentions, quick flow
    mcp/               MCP client, OAuth, server storage
    cloud/, crypto/    cloud sync providers and encrypted backup
    db/                SQLite-backed conversation storage
    speech/            STT / TTS, neural voices, wake word
    live/              live call (OpenAI Realtime, Gemini Live, llama.cpp)
    overlay/           screen capture, text selection, object detection
    documents/         PDF / DOCX extraction
    share/             PrivateBin share links
    hub/               Sampler Hub client, pairing and sync
    desktop/           Tauri desktop bridges
    github/            bug reports as GitHub issues
    search/, widgets/  web search and widget data
    settings/, notifications/, updates/, ...
  widgets/             home-screen widgets and Live Activities
  hooks/               shared hooks
  i18n/                en / fr / de / es / it / pt catalogs

constants/             design tokens (theme.ts) and system prompts
native/android/        native Kotlin/Java modules (assistant service, overlay, screen capture)
native/ios/            native Swift modules (Apple Foundation Models, Sampler Hub)
plugins/               custom Expo config plugins
src-tauri/             desktop shell
DESIGN.md              design system rules
assets/                icons, images, fonts, animations, on-device models
```

</details>

## Download

Android ([Play Store](https://play.google.com/store/apps/details?id=ai.maestro.opera) or APK), Windows, macOS (`.dmg`) and Linux builds are on the [releases page](https://github.com/MaestroAI-Company/opera/releases/latest).

iPhone and iPad are on the [App Store](https://apps.apple.com/app/id6838481351), and Mac also has a [Mac App Store](https://apps.apple.com/app/id6838481351) version without the assistant overlay. Until the French encryption declaration is approved, the iOS and Mac App Store apps are not offered in France: join the [public TestFlight beta](https://testflight.apple.com/join/dUG3QU2F) instead, it has the iPhone, iPad and Mac builds. The iOS and Mac App Store builds are not attached to the GitHub releases.

## Getting started

**Prerequisites** - Node.js & npm, [Expo CLI](https://docs.expo.dev/more/expo-cli/) (via `npx`), and for native builds: Android Studio/SDK (Android) or a Mac with Xcode (iOS and iPadOS). The desktop build also needs a Rust toolchain.

```bash
npm install

npm start          # Expo dev server - scan the QR, or press a/w for android/web
npm run android    # run on a connected device/emulator
npm run web        # run in the browser
npm run desktop    # run Opera Desktop against the dev server
```


**Dev builds on Android** - debug builds install as **Opera Dev** (`ai.maestro.opera.dev`, blue icon), so they sit next to the Play Store version instead of clashing with its signature. Expo CLI doesn't see the suffix, so launch with `--app-id` (the npm scripts already pass it):

```bash
npm run android           # debug build, JS served by Metro
npm run android:preview   # release build (R8, bundled JS, no Metro) for testing real performance, e.g. on-device AI
```

Both share the same app slot and data, so downloaded models survive switching between them. Once installed, JS-only changes just need `npm start` and opening Opera Dev; rebuild only after native changes (plugins, `app.json`, Kotlin modules, native deps).

**Dev builds on iOS and iPadOS** - needs a Mac with Xcode. iOS and iPadOS 17 or newer are required.

```bash
npx expo prebuild --platform ios --clean
npm run ios
```

Opera asks for the `extended-virtual-addressing` entitlement so larger on-device models can load, and its share extension needs an App Group. Free Apple accounts (Personal Team) can't sign either, so set `IOS_PERSONAL_TEAM=1` when you prebuild and `app.config.js` drops both:

```bash
IOS_PERSONAL_TEAM=1 npx expo prebuild --platform ios --clean
npm run ios
```

The app runs without them, but the largest on-device models may run out of memory and sharing to Opera from other apps is off. A paid Apple developer account keeps the entitlement and avoids the 7-day expiry of free signing.

**Sampler Hub client** - builds use the hub client release pinned in `sampler-hub-client.json` (and the same tag in `src-tauri/Cargo.toml`). To test changes to the hub, build it from the `sampler-hub` repo next to this one (or `SAMPLER_HUB_DIR`) instead. Android needs Rust with `cargo-ndk` and the `aarch64-linux-android` target:

```bash
npm run android:hub   # Android with the hub client built from source
npm run desktop:hub   # Opera Desktop on the local hub crates
```

A throwaway hub to pair with is described in the Sampler Hub README.

Then, only if you need it:

```bash
cp .env.example .env   # Google Drive OAuth vars — irrelevant for plain local dev
```

**Building for real:**

```bash
npm run build:android   # Expo prebuild + Gradle release APK
npm run build:desktop   # web export + Tauri installer for the current machine
npm run lint            # ESLint
```

Coding conventions for this repo are in [AGENTS.md](./AGENTS.md); the visual language - colors, type, spacing, component specs - is documented separately in [DESIGN.md](./DESIGN.md).

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

Windows installers are built from this repository by GitHub Actions and signed only after manual approval of each release.

- **Committers and reviewers**: [MaestroAI-Company members](https://github.com/orgs/MaestroAI-Company/people). Ethan Caillat, Charly Charteux
- **Approvers**: Ethan Caillat, Charly Charteux

## Privacy policy

Opera sends nothing off your device unless you choose an online model, a cloud sync, a web search or a model download, and update checks have their own switch in the settings. See the full [privacy policy](https://maestroai.company/privacy).

## License

[AGPLv3](./LICENSE) - if you run a modified version of Opera as a network service, you must make your source available too.

Third-party software, models, fonts and data are credited in [NOTICE](./NOTICE).
