![](https://raw.githubusercontent.com/MaestroAI-Company/opera/v1.1.1/distribution/updatebanner.png)

## Lock screen on Android

- Maestro's overlay can now wake the screen and open over the lock screen.
- When your phone is locked, Maestro asks before using your contacts, calendar, clipboard or messages, and asks you to unlock it first. You can turn this off under **Ask on the lock screen** in privacy settings.
- Screen selection, screen capture and opening a conversation from the overlay stay behind your unlock screen while the phone is locked.

## Servers

- **Open WebUI and other OpenAI-compatible servers**: Opera no longer mistakes them for an Ollama server, which left them connected with an empty model list. They now load their models, using the API link (for Open WebUI, `https://your-host/api`) and your API key.
- When a server can't list its models, Opera now tells you why instead of showing an empty list.

## Maestro

- Maestro now knows which model it runs on and what is on your screen.
- Each tool has its own page in the settings with its options, and a tool can hide its widget.
- Long web pages are read in parts, and focus and summary are now opt-in.
- Web content is treated as untrusted, so a page can't give Maestro orders.

## Models from Hugging Face

- Opera now asks before opening the model catalog, on your device and on the Sampler, because the catalog and the searches reach Hugging Face.
- The Sampler catalog grows with popular models once you agree. It refreshes on its own when update checks are on, otherwise when you open the models page. Update your Sampler Hub to 0.17.0 to get it.
- The Sampler refuses a download when its disk lacks room, and warns when a model is bigger than half of its memory.
- Models split in several files show up as one model on the Sampler.

## Sampler Hub

- The **Profiles** page in Sampler is now **Devices**, and the actions to invite someone or link your device moved to the **+** button at the top right.
- The hub built into Opera on desktop no longer opens a separate installer to update, it updates with Opera.
- Opera offers to install llama.cpp, and warns that the first model installs it.
- The llama.cpp update check waits for the channel switch and the button is greyed out while busy.
- You can view and export the logs of Opera and Sampler Hub from the settings, and the hub warnings are attached to the bug report.

## Tablet and desktop

- The sidebar can be docked and collapsed.
- Models and active states show in the card grids of the settings.
- Settings open in two panes on tablets and the sidebar swipes open.
- Unfolded foldables and smaller tablets now use the tablet layout, with wider sheets and two-column rows in settings.
- Desktop settings pages now match the width of the Sampler pages.
- The desktop app shows a progress bar with the time left while it downloads an update.
- Fixed Linux AppImages failing to start on newer distributions.

## Fixes

- On iPhone and iPad, a sound cue no longer cuts the voice recognition.