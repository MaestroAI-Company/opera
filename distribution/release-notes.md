![](https://raw.githubusercontent.com/MaestroAI-Company/opera/v1.2.0-beta.2/distribution/updatebanner.png)

Everything from the previous beta still applies, see [v1.2.0-beta.1](https://github.com/MaestroAI-Company/opera/releases/tag/v1.2.0-beta.1).

## On-Device AI (GGUF)

- Switched on-device models to **llama.cpp (GGUF)** with support for larger dense and **MoE** models (including **MXFP4**) using memory-mapped weights to avoid out-of-memory kills on mobile.
- Faster follow-up replies thanks to **KV cache reuse**, compacted tool definitions, and multi-thread tuning on Android.
- Added guided migration prompts to replace legacy `.litertlm` models with GGUF downloads.
- Fixed crashes during large multi-gigabyte model downloads on Android.

## Interface & Updates

- Added a **model loading pill** in chat showing load progress and prompt preparation until the first token arrives.
- Added an **Updates** page with Sampler release notes, and refined the **Smart Flow** selector and settings sheets.

## Platform Fixes

- Updated Android **ML Kit GenAI** and text recognition libraries.
- Fixed Linux **AppImage** Wayland compatibility and file permissions.
