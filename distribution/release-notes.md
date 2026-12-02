![](https://raw.githubusercontent.com/MaestroAI-Company/opera/v1.1.1-beta.1/distribution/updatebanner.png)

## Servers

- **Open WebUI and other OpenAI-compatible servers**: Opera no longer mistakes them for an Ollama server, which left them connected with an empty model list. They now load their models, using the API link (for Open WebUI, `https://your-host/api`) and your API key.
- When a server can't list its models, Opera now tells you why instead of showing an empty list.

## Updates and voice

- The desktop app shows a progress bar with the time left while it downloads an update.
- On iPhone and iPad, a sound cue no longer cuts the voice recognition.
