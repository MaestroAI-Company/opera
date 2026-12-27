# AGENTS.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

# Code commenting format

Simple lowercase english fragment, no sentence.
- no space after //, no capital letters, no punctuation (no em-dash, no !), no banner (// ---)
- short (max ~6 words), describes only the next line
- not too complicated, not too long, no excessive punctuation
- only when the code is non-obvious, never for trivial code
- comment the why, not the how
- always english, even in french code
exemple : //load model and detect objects

# Use updated code
You can get updated docs with the context7 mcp

# Releasing a version

When asked to deploy, release or publish a version (production or beta), read `distribution/README.md` first and follow its steps.

# Updating Sampler-Hub

Opera depends on Sampler-Hub (`../Sampler-Hub`). Every platform ships the release pinned in `sampler-hub-client.json`: the desktop release build checks out Sampler-Hub at that tag, Android and the web download its prebuilt clients. The local `../Sampler-Hub` path in `src-tauri/Cargo.toml` is only for testing hub changes on desktop before they are released. When a change in Opera needs something new from the hub (a request, a client method), update the whole chain:

1. Make and commit the hub change in Sampler-Hub (client in `crates/sampler-hub-client`, bindings in `src/web.rs`, server and proto if needed).
2. Release the hub: follow `Sampler-Hub/distribution/README.md` (bump the three crates, write `release-notes.md`, push `main`, tag `vX.Y.Z`) and wait for `release.yml` to publish.
3. Pin it in Opera: `node scripts/pin-hub-client.mjs vX.Y.Z` (or `vX.Y.Z-beta.N` for an Opera beta; pinning a beta logs a warning and must be replaced by a stable release before tagging a stable Opera production release), then commit `sampler-hub-client.json` with the Opera change.
4. Wire the new method in Opera: `src-tauri/src/hub.rs` and `lib.rs`, `native/android/src/SamplerHubModule.kt`, `src/services/hub/SamplerHubService.ts`.

Without the pin, Android and the web keep the old client and the new method is missing at runtime.

# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.


## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

## 5. Respect the UI design

- Do not change the UI design. 
- Do not add new components or modify existing ones unless explicitly asked.
- Keep the UI design as close as possible to the original design.
- When you need to add a new component, make sure it matches the existing design.
- Read `DESIGN.md` before any UI work and follow the design system it defines.
- Always use the design tokens from `constants/theme.ts` (`Colors`, `Fonts`, `FontSizes`, `Spacing`, `Radius`). Never hardcode colors, fonts, sizes, or radii.
- New components must follow the existing conventions: 2px sticker outlines, 10px default radius (`Radius.xxl`), token-driven styling.
- Branding: the app is **Opera**, the AI assistant is **Maestro**. Do not swap or confuse the two names.
---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.