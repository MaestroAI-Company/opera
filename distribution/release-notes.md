![](https://raw.githubusercontent.com/MaestroAI-Company/opera/v1.2.0-beta.4/distribution/updatebanner.png)

Everything from the previous betas still applies, see [v1.2.0-beta.3](https://github.com/MaestroAI-Company/opera/releases/tag/v1.2.0-beta.3).

## Desktop On-Device (`llama.cpp`)

- Added **On-Device (`llama.cpp`)** as an integrated local provider on Opera Desktop, matching mobile on-device capabilities: browse and download Hugging Face GGUF models, stream responses, toggle thinking, run tools, attach images/audio on multimodal (`mmproj`) models, and configure context length.
- **Shared models and runner with Sampler-Hub**: when the embedded Sampler-Hub is enabled, Opera Desktop and Sampler-Hub share the same installed GGUF models and a single `llama-server` process without duplicating files. Turning off or stopping the embedded hub keeps desktop on-device chat running.
- **Multi-window sync**: model installations, deletions, and `llama.cpp` settings stay synchronized across the main window, Settings window, Desktop Overlay, and Sampler screen.
