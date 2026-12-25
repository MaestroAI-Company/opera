---
version: alpha
name: Opera
description: Warm editorial privacy-first design system for Opera, a local on-device AI assistant. The app is Opera; the assistant persona is Maestro.
colors:
  primary: "#FF1A1A"
  primary-bright: "#FF4D4D"
  primary-glow: "#FF7676"
  background: "#FFFDFB"
  surface: "#FFFFFF"
  surface-muted: "#F9F9F9"
  surface-subtle: "#F5F5F5"
  surface-pressed: "#EAEAEA"
  surface-code: "#F0F0F0"
  border: "#00000017"
  border-on-primary: "#FFFFFF52"
  shadow-ink: "#00000013"
  text-primary: "#000000"
  text-secondary: "#444444"
  text-muted: "#888888"
  text-on-primary: "#FFFFFF"
  error: "#FF4444"
  success: "#178846"
  code-block-bg: "#1E1E1E"
  code-block-text: "#D4D4D4"
  code-inline-text: "#D63384"
  window-close: "#E81123"
  window-close-pressed: "#F1707A"
  snackbar-bg: "#444444"
  incognito: "#565A75"
  incognito-pressed: "#3E4157"
  incognito-bright: "#70748E"
  incognito-surface: "#2A2A35"
  voice-red: "#FF1A1A"
  voice-pink: "#EE8695"
  voice-amber: "#E49D22"
  voice-blue: "#1A6DD2"
typography:
  display-hero:
    fontFamily: Petrona
    fontSize: 48px
    lineHeight: 1.15
  display-lg:
    fontFamily: Petrona
    fontSize: 36px
    lineHeight: 1.15
  display-md:
    fontFamily: Petrona
    fontSize: 26px
    lineHeight: 1.2
  display-sm:
    fontFamily: Petrona
    fontSize: 22px
    lineHeight: 1.2
  title:
    fontFamily: FragmentMono
    fontSize: 18px
    fontWeight: 500
  label:
    fontFamily: FragmentMono
    fontSize: 12px
    fontWeight: 500
  label-sm:
    fontFamily: FragmentMono
    fontSize: 10px
    fontWeight: 500
  body:
    fontFamily: Figtree
    fontSize: 15px
    lineHeight: 21px
  body-md:
    fontFamily: Figtree
    fontSize: 14px
    lineHeight: 20px
  caption:
    fontFamily: Figtree
    fontSize: 13px
  micro:
    fontFamily: Figtree
    fontSize: 11px
  code:
    fontFamily: FragmentMono
    fontSize: 13px
    lineHeight: 18px
rounded:
  sm: 4px
  md: 5px
  lg: 6px
  xl: 8px
  xxl: 10px
  window: 15px
  huge: 16px
  pill: 20px
spacing:
  xs2: 2px
  xs: 4px
  sm: 6px
  md: 8px
  lg: 10px
  lg2: 12px
  xl: 14px
  xl2: 16px
  xxl: 20px
  xxl2: 24px
  xxxl: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text-on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.xxl}"
    padding: 12px
  button-primary-pressed:
    backgroundColor: "{colors.primary-bright}"
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.xxl}"
    padding: 12px
  button-ghost-pressed:
    backgroundColor: "{colors.surface-pressed}"
  input-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.xxl}"
    padding: 12px
    height: 44px
  chat-input:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text-on-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.window}"
    height: 56px
  user-bubble:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.text-on-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.window}"
  user-bubble-incognito:
    backgroundColor: "{colors.incognito}"
    textColor: "{colors.text-on-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.window}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xxl}"
    padding: 16px
  drawer:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xxl}"
  modal:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.window}"
    padding: 16px
  code-block:
    backgroundColor: "{colors.code-block-bg}"
    textColor: "{colors.code-block-text}"
    typography: "{typography.code}"
    rounded: "{rounded.lg}"
  toggle:
    backgroundColor: "{colors.surface-subtle}"
    rounded: "{rounded.pill}"
    height: 26px
    width: 44px
  snackbar:
    backgroundColor: "{colors.snackbar-bg}"
    textColor: "{colors.text-on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
---

## Overview

Opera is a local, on-device, privacy-respecting AI assistant. The app is **Opera**; the assistant persona inside it is **Maestro**. The UI reads as warm, editorial, and slightly technical: a soft off-white canvas, a single bold red accent, serif display headings, and monospace UI chrome that evokes a terminal. Everything runs locally (Ollama, Whisper, Gemini Nano) and the copy consistently reinforces privacy ("no trace", "disappears forever"). The tagline is "AI for all, privacy for freedom", and a butterfly is the visual mascot.

Emotionally the app should feel trustworthy and calm — like a premium broadsheet, not a loud consumer app. One accent is the only interaction color and must stay rare and intentional. It is Opera Red by default, and the user can hand it over to the color of their Maestro voice (see Maestro accent).

## Colors

The palette is rooted in a light neutral off-white foundation, a single red accent, and a full purple-gray recolor for incognito mode. Everywhere this document says "red", read "primary": it is Opera Red by default and the Maestro accent when that option is on.

- **Primary — Opera Red (#FF1A1A):** The sole interaction color. Drives primary actions, the chat composer, user chat bubbles, CTAs, and text selection. It also marks the active state of controls (checked Toggle and Checkbox, selected pill, selected IconSelector tile, granted permission badge) and the icon badges of top-level navigation (settings home, conversations quick actions). Use it for the single most important action per screen; never for decoration.
- **Primary bright (#FF4D4D):** The pressed color. Every pressed, hovered or lit red surface goes to this lighter red, never to a darker one. Incognito does the same with its own bright tone (#70748E). With a Maestro accent it is derived, never picked by hand (see Maestro accent).
- **Maestro accent (optional):** Each Maestro voice owns a color: F1 red `#FF1A1A`, F2 pink `#EE8695`, M1 amber `#E49D22`, M2 blue `#1A6DD2` (`VoiceColors` and `VoiceAccents` in `constants/theme.ts`, shown as `voice-*` above). Settings › Maestro › Preferences has a toggle, "Apply the Maestro color across the app" (`applyMaestroColor`, off by default). When it is on, the primary family takes the color of the selected voice on every screen, window, notification and overlay. The default voice is red, so it looks the same as off.
  - **What follows:** `primary`, `primaryBright` (the accent mixed 22% toward white, which gives exactly `#FF4D4D` for red), `primaryGlow` (40% toward white, `#FF7676` for red, the light circling the Sampler waves), `primarySelection` (40% alpha), `primaryHeader` (7%), `overlayHalo` (45%) and `overlayHaloClear` (0%). `withAccent` in `constants/theme.ts` builds them. The accent layer of every Maestro butterfly follows too (`useAccent()`), as it always did on the Maestro card.
  - **What stays:** every neutral, `error` (a failure is never pink or blue), `window-close`, and the incognito family, which wins over the accent. The native splash screen stays red, it is baked at build time.
  - **Launcher icon:** the same toggle swaps the home-screen icon on Android and iOS. The voice color becomes the icon background and the accent pixels of the butterfly take the same color; red keeps the default icon. `app.json` declares one alternate icon per non-red voice (Pink, Amber, Blue, through `expo-alternate-app-icons`) and `src/services/appIcon.ts` switches it once the setting settles. Never export the icons by hand: after changing a voice color or the butterfly art, run `node scripts/generate-app-icons.mjs`. A native rebuild is needed when an icon is added.
  - **In code:** `useTheme.ts` keeps one palette object per base palette and accent, so style caches still hit. Read `primary*` through `useColors()`, `useThemedStyles()` or `getColors()`, never from a static `Colors` import, and test dark with `useIsDark()` instead of comparing palettes. A screen pinned to the dark palette (Standby) uses `useDarkColors()` to keep the accent.
  - **Contrast:** white text on the accent is about 3.9:1 on red, 5.0:1 on blue, 2.5:1 on pink and 2.3:1 on amber. The rule for red holds, and harder for pink and amber: red-surface text stays large or bold chrome, never small body copy.
- **Background (#FFFDFB):** A warm, soft off-white canvas, softer than pure white, giving a clean editorial feel. Every screen sits on it.
- **Surfaces (#FFFFFF + muted/subtle/pressed):** White cards and fields on the off-white canvas; muted grays for pressed rows and subtle fills.
- **Text ramp (#000000 → #888888):** Three neutral steps — primary (#000000), secondary (#444444) and muted (#888888) — plus white on colored surfaces. Full-black text on the off-white canvas keeps maximum readability. Do not introduce intermediate greys outside these tokens.
- **Incognito (#565A75):** A purple-gray identity that swaps out every red element (or Maestro accent) when ephemeral mode is on. Base #565A75 acts like the red's role, with a dark surface #2A2A35 for the composer.
- **Links:** Opera Red with an underline, in markdown and onboarding. There is no separate link blue.
- **Code (host surface / #D63384 inline):** Code blocks share the background of their host (white widget card, drawer surface); pink inline code.

## Typography

Three fonts with strict roles — never swap them.

- **Petrona (serif):** Display only. Drawer titles ("Settings", "Discussions"), conversation headers, welcome and onboarding screens. Sizes 22–48px. It carries the editorial, literary identity.
- **Figtree:** Reading content. Chat bubbles, markdown body, captions, help text. Sizes 13–18px; chat text and widget captions use the 18px size.
- **Fragment Mono:** UI chrome. Buttons, labels, nav items, timestamps, dropdown options, setting names, section headers. Sizes 10–18px. Titles (modal, notification, navigation, item names) share one 18px size, `FontSizes.lg` in code. Its technical construction gives the terminal/engineer feel that matches a local AI tool.

## Layout

An 8px-based spacing scale with a 2px micro-step keeps rhythm consistent. Chat content is centered in a column capped at **840px**; messages and cards stay airy.

- Breakpoints are mobile <768px, large screen ≥768px, desktop ≥1024px (web, desktop apps, Android PCs and desktop windows). Drawer layouts per breakpoint are in Drawers.
- The chat composer is a full-width **56px** pill pinned at the bottom.
- Phones lock to portrait.
- Group related controls in section cards rather than dividers (see Page Structure).

## Elevation & Depth

Depth comes from **2px sticker outlines and hard-offset shadows**, not heavy blur.

- Signature **"sticker shadow"**: a hard offset with zero blur in a near-invisible ink, e.g. `-6px 6px 0px #00000013` for desktop drawers.
- **Chat composer glow**: a colored shadow matching the fill (red in normal mode, purple in incognito) so the composer reads as the focal action.
- Floating menus and modals use `0px 4px 12px rgba(0,0,0,0.15)` with elevation 8.
- Chat lists fade at top and bottom with soft off-white gradients rather than shadows.

## Shapes

The shape language is **sticker-like**: 2px outlines on nearly every interactive element, with a **10px default radius** for cards, inputs and buttons.

- `sm` 4px — inline code, the checkbox fill; `lg` 6px — code blocks; `xl` 8px — checkboxes, message images, dropdown options.
- `window` 15px — confirmation/info modal windows, the chat composer, sent message bubbles, markdown tables and widget cards (`WidgetWrapper`). Nested tiles inside widgets adapt to 10px (`Radius.xxl`) to match the 5px card padding. Buttons and inputs inside a modal stay at the 10px default.
- `huge` 16px — 32×32 icon buttons and audio bubbles; `pill` 20px — toggles, snackbars, avatars.
- Don't mix sharp and rounded corners in the same view.

## Icons

Icons in `assets/icons/` come from two distinct packs with a strict naming convention and hierarchy. Never treat them as interchangeable.

- **Maestro Icons (no `2` suffix, e.g. `add.svg`, `arrow.svg`, `tool.svg`):** Custom pixel-art SVGs (`126×126` grid). Reserved for **primary, everyday interface actions and top-level navigation** — the top bar, chat composer buttons, `DrawerBackButton`, `FloatingButton`, `LiveScreen` controls, and top-level navigation badges (settings home, desktop sidebar, new chat). Because users hit these controls every day and already know what they do, the icon does not need to explain the action literally; its stylized pixel look carries Opera's personality. Never place Maestro Icons inside submenus or dense forms. Brand and service marks (`operaicon.svg`, `github.svg`, `ollama.svg`, `nextcloud.svg`, `googledrive.svg`) also live without the `2` suffix.
- **Tabler Icons (`2` suffix, e.g. `add2.svg`, `arrow2.svg`, `tool2.svg`):** Standard `24×24` stroke icons (`stroke="currentColor"`, `stroke-width="2"`). Used everywhere below the top level — **submenus, `DrawerSheet` forms, settings rows, and secondary or contextual actions** (`ActionButton`, `TextInputField`, `Selector`, `Slider`, `SliderToggle`, capability rows, inline conversation and code-block actions), where quick legibility in dense UI matters.

When an icon exists in both packs (`add`/`add2`, `arrow`/`arrow2`, `cancel`/`cancel2`, `cloud`/`cloud2`, `info`/`info2`, `tool`/`tool2`), pick strictly by hierarchy: Maestro for everyday top-level chrome, Tabler (`*2.svg`) for submenus and secondary controls. Any new UI icon added for a submenu, sheet, or form control comes from Tabler Icons with the `2` suffix. Render icons through `AppIcon` (`src/components/ui/AppIcon.tsx`), which handles SVG tinting uniformly.

## Components

- **Buttons:** Primary is solid Opera Red with white mono text (pressed → lighter #FF4D4D). Ghost is white with a 2px ink outline and mono secondary text (pressed → surface-pressed). In drawers and sheets, buttons are `ActionButton` rows (see Component Placement). In a `NotificationModal`, `primary` and `danger` buttons are both solid red and come last; `secondary` is the white one.
- **Input fields:** A borderless 44px row, mono 14px text, placeholder `text-muted`, optional 18×18 leading icon. The outline and 10px radius come from the `Group` around it (see Component Placement).
- **Chat messages:** User messages are right-aligned red pills (15px radius, max-width 80%) with white Figtree text — purple #565A75 in incognito. Assistant messages are transparent and full-width, rendered as markdown with no bubble.
- **Chat composer:** A 56px colored pill with a 15px radius (red, or dark #2A2A35 incognito) with a glow shadow; white 16px text, 28×28 plus/mic/send icon buttons.
- **Code blocks:** Same background as the widget or drawer that holds them, 6px radius, mono 13px. Highlighting follows the surface: VS (light) on light, VS2015 on dark. The widget header has expand, download and copy icon buttons. Inline code is #F0F0F0 with pink #D63384 text.
- **Drawers & modals:** Drawers and sheets sit on the grouped background with a drawer scrim (rgba(0,0,0,0.25)), modals are white windows on a modal scrim (rgba(0,0,0,0.4)); desktop sheet cards use the sticker shadow (see Drawers). Confirmation/info modals (`NotificationModal`) use a 15px window radius, with their buttons and text input kept at the 10px default.
- **Top bar:** white 44px pills (`Radius.xxl`) with the offset sticker shadow, floating over the content. Discussions and new chat on the left (one shared pill on mobile, labeled pills on desktop), an optional centered middle pill, the settings button on the right.
- **Snackbar:** A dark pill (`snackbar-bg`: #444444 in light, #3A3A3A in dark) floating above the composer, white mono text.
- **Pressed state:** any element with a pressed or hover feedback lightens its main color, never darkens it. Red surfaces (buttons, checked checkbox, selected rows, banner, call-to-action) go to `primary-bright` (#FF4D4D), incognito surfaces go to `incognito-bright` (#70748E), and the chat composer and the Selector, Slider and model pills already do. An icon button on a red row lifts it with a white tint. Neutral surfaces keep their gray fill (`surface-pressed`), since white cannot get lighter. In code, use `pressStyle(base, "primary")` or `Colors.primaryBright` from the live palette; never hardcode a darker red, nor a red at all.

## Page Structure

Every page inside a drawer or a sheet uses the same nesting. Don't skip a level, and never put a control straight on the page background.

```
Drawer or sheet        SettingsDrawer, ConversationsDrawer, DrawerSheet
└─ Page                subPageContainer + header
   └─ Section          contentCard, white card on the grouped background
      └─ Row           settingRowVertical, one setting
         ├─ Label      settingLabel
         ├─ Help       helpText (optional)
         └─ Group      one shared outline
            └─ Controls    ActionButton, TextInputField, Selector, Slider...
```

The structure styles live in `makeStyles` of `src/components/features/SettingsDrawer.tsx`. Components built outside it (`VoiceEngineCard`, `NextcloudSetup`, `BugReportSheet`, `MessageDetailsSheet`, `SamplerScreen` and the `Hub*` sections and sheets) copy the same values and must stay identical.

| Between                         | Style                             | Value                                   |
| ------------------------------- | --------------------------------- | --------------------------------------- |
| Drawer edge and content         | panel `paddingHorizontal`         | `Spacing.lg2` (12)                      |
| Header and first section        | `header.marginBottom`             | `Spacing.xxxl` (32)                     |
| Section and section             | `contentCard.marginBottom`        | `Spacing.xxl2` (24)                     |
| Section edge and its rows       | `contentCard.padding`             | `Spacing.md` (8)                        |
| Row and row                     | `settingRowVertical.marginBottom` | `Spacing.xxl` (20), `0` on the last row |
| Last text and its Group         | inline `marginBottom`             | `Spacing.md` (8)                        |
| Two Groups in one row           | `groupSpacingTight`               | `Spacing.lg2` (12)                      |
| Page-level Group and next block | `groupSpacing`                    | `Spacing.xxl` (20)                      |

### Page

- One `<View style={styles.subPageContainer}>` per page, opened by `renderSubPageHeader(title)`.
- The header is a 40px spacer, the title, a 40px spacer. Title: Petrona `FontSizes.xxxl`, centered, line height 40. The left spacer keeps room for the floating back button.
- The drawer wraps each page in its own `KeyboardAwareScrollView` (top padding 60 on mobile, `Spacing.xxl2` on desktop, bottom 40). A page never adds its own scroll view.
- Order: optional notices (NotificationCard, NotificationBanner) first, then sections and page-level navigation Groups. A navigation Group usually closes the page. It opens the page when navigation is its main content (Services) or when it leads to the page's own settings (MCP server).

```tsx
const renderGeneralSubPage = () => (
  <View style={styles.subPageContainer}>
    {renderSubPageHeader(t("settings.nav.general.title"))}

    {/* language, appearance and modes card */}
    <View style={styles.contentCard}>{/* rows */}</View>
  </View>
);
```

### Section

- `<View style={styles.contentCard}>`: `Colors.surface`, no outline, radius `Radius.xxl + Spacing.md` (18), padding `Spacing.md`, `marginBottom: Spacing.xxl2`.
- The radius is the Group radius plus the card padding, so a Group inside keeps concentric corners.
- One section per topic. Start a new section instead of drawing a divider.

### Row

- `<View style={styles.settingRowVertical}>`: `marginBottom: Spacing.xxl`. The last row of a section overrides it with `{ marginBottom: 0 }`.
- Order: label, optional help, then the control (usually a Group).
- `settingLabel`: Fragment Mono `FontSizes.body`, `textPrimary`, inset `Spacing.md`.
- `helpText`: Figtree `FontSizes.bodyMd`, `textMuted`, line height 20, inset `Spacing.md`.
- The last text before a Group gets `{ marginBottom: Spacing.md }`.

```tsx
<View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
  <Text style={styles.settingLabel}>{t("settings.sharing.label")}</Text>
  <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
    {t("settings.sharing.help")}
  </Text>
  <Group>
    <TextInputField
      icon={serverIcon}
      placeholder="https://privatebin.net/"
      value={shareInstanceUrl}
      onChangeText={setShareInstanceUrl}
    />
  </Group>
</View>
```

On desktop, a row holding one Slider or Selector puts it at the right of its text: the row takes `toggleGroupRow`, the text `toggleGroupContent`, and the Group `sliderGroup` (320 wide). Mobile keeps the control under the text.

```tsx
<View style={[styles.settingRowVertical, isDesktop && styles.toggleGroupRow]}>
  <View style={isDesktop && styles.toggleGroupContent}>
    <Text style={styles.settingLabel}>{t("sampler.model.ctx")}</Text>
    <Text style={[styles.helpText, !isDesktop && { marginBottom: Spacing.md }]}>
      {t("sampler.model.ctxHelp")}
    </Text>
  </View>
  <Group style={isDesktop && styles.sliderGroup}>
    <Slider options={CTX_SIZE_OPTIONS} selectedValue={ctx} onSelect={setCtx} />
  </Group>
</View>
```

A toggle row puts label and help on the left and the Toggle on the right, with no Group:

```tsx
<View style={styles.settingRowVertical}>
  <View style={styles.toggleGroupRow}>
    <View style={styles.toggleGroupContent}>
      <Text style={styles.settingLabel}>
        {t("settings.general.advancedMode")}
      </Text>
      <Text style={styles.helpText}>
        {t("settings.general.advancedModeHelp")}
      </Text>
    </View>
    <Toggle checked={advancedMode} onToggle={setAdvancedMode} />
  </View>
</View>
```

### Group

`src/components/ui/Group.tsx` is the shared frame: 2px `Colors.border` outline, `Radius.xxl`, `Colors.surface`, `overflow: hidden`.

- Every borderless control sits in a Group, even when it is alone.
- Controls of the same row share one Group and stack edge to edge with no divider. The Group clips their pressed fill to its corners.
- Self-framed components (Toggle, Checkbox, IconSelector) never go directly in a Group.

| Style (`SettingsDrawer.tsx`) | Use                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| none                         | Group inside a row                                                                                                                      |
| `groupSpacing`               | Group standing in for a section at page level (navigation lists): section radius, no outline, `marginBottom: Spacing.xxl`               |
| `groupSpacingTight`          | first of two Groups stacked in one row                                                                                                  |
| `highlightGroup`             | the main action: `Colors.primary` fill, `borderOnPrimary` outline, one `ActionButton variant="highlight"` inside. One per page or sheet |
| `highlightGroupDisabled`     | opacity 0.5 on a highlight Group whose action is disabled                                                                               |
| `infoGroup`                  | static info rows on a white card: no outline, so they read as a plain list                                                              |

```tsx
<>
  {/* page-level navigation group */}
  <Group style={styles.groupSpacing}>
    {renderToolsNavRow(
      "widgets",
      t("settings.tools.widgets.title"),
      widgetsHelp,
    )}
    {renderToolsNavRow(
      "mcpservers",
      t("settings.tools.mcp.title"),
      t("settings.tools.mcp.help"),
    )}
  </Group>

  {/* main action */}
  <Group style={[styles.highlightGroup, busy && styles.highlightGroupDisabled]}>
    <ActionButton
      icon={addIcon}
      label={t("settings.server.add")}
      variant="highlight"
      disabled={busy}
      onPress={submit}
    />
  </Group>
</>
```

## Component Placement

Two families:

- **Borderless** components draw no outline. They always sit in a Group.
- **Self-framed** components carry their own 2px outline. They sit directly in a row, never directly in a Group.

| Component          | File (`src/components/`)    | Family              | Placed in             |
| ------------------ | --------------------------- | ------------------- | --------------------- |
| ActionButton       | `ui/ActionButton.tsx`       | borderless          | Group                 |
| TextInputField     | `ui/TextInputField.tsx`     | borderless          | Group                 |
| Selector           | `ui/Selector.tsx`           | borderless          | Group                 |
| Slider             | `ui/Slider.tsx`             | borderless          | Group                 |
| SliderToggle       | `ui/SliderToggle.tsx`       | borderless          | Group                 |
| ProgressBar        | `ui/ProgressBar.tsx`        | borderless          | Group                 |
| Navigation row     | pattern                     | borderless          | page-level Group      |
| Toggle             | `ui/Toggle.tsx`             | self-framed         | toggle row            |
| Checkbox           | `ui/Checkbox.tsx`           | self-framed         | row                   |
| IconSelector       | `ui/IconSelector.tsx`       | self-framed         | row                   |
| DownloadProgress   | `ui/DownloadProgress.tsx`   | self-framed         | row, under its Group  |
| NotificationCard   | `ui/NotificationCard.tsx`   | wraps its own Group | page, above sections  |
| NotificationBanner | `ui/NotificationBanner.tsx` | self-framed         | page, above sections  |
| IconButton         | `ui/IconButton.tsx`         | frameless           | toolbars, field icons |
| NotificationModal  | `ui/NotificationModal.tsx`  | own window          | drawer or screen root |
| InAppNotification  | `ui/InAppNotification.tsx`  | self-framed pill    | `InAppNotificationHost` (app root) |

### ActionButton

- Always in a Group. Several buttons of one row share the same Group.
- A row with 12px padding, an 18×18 icon and a one-line Fragment Mono `FontSizes.body` label.
- `variant="highlight"` only inside a `highlightGroup`.
- `iconBadge` puts the icon on a 36×36 red tile, for top-level actions (conversations drawer).
- Without `onPress` it is a static info row: put the value in `rightElement` with the `infoValue` style (Figtree `FontSizes.label`, `textMuted`, right aligned, max 60%). Info rows sit in a `<Group style={styles.infoGroup}>` (no outline) so they read as a plain list on the white card. Under a ProgressBar they share its outlined Group instead.
- Destructive actions (delete, remove, disconnect) are plain ActionButtons with a bin or cancel icon, never red. They always ask for confirmation in a NotificationModal.

```tsx
<>
  <Group>
    <ActionButton
      icon={operaIcon}
      label={t("settings.info.website")}
      onPress={openWebsite}
    />
    <ActionButton icon={githubIcon} label="Github" onPress={openGithub} />
  </Group>

  {/* info rows */}
  <Group style={styles.infoGroup}>
    <ActionButton
      label={t("messageDetails.model")}
      rightElement={
        <Text style={styles.infoValue} numberOfLines={1} ellipsizeMode="middle">
          {model}
        </Text>
      }
    />
  </Group>
</>
```

### TextInputField

- Always in a Group, never bare: the Group draws the outline, the field only paints its hover and focus fill (`surfacePressed`).
- Comes after the row label, with `marginBottom: Spacing.md` on the last text.
- 44px high, Fragment Mono `FontSizes.bodyMd`, placeholder `textMuted`, optional 18×18 leading `icon`.
- `rightIcon` with `onRightIconPress` adds a trailing clear button (red `Colors.error` tint by default).
- A sheet holding a field needs `avoidKeyboard`.

```tsx
<View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
  <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
    {t("settings.profile.instructions")}
  </Text>
  <Group>
    <TextInputField
      icon={penPlaceholderIcon}
      placeholder={t("settings.profile.instructionsPlaceholder")}
      value={instruction}
      onChangeText={setInstruction}
    />
  </Group>
</View>
```

### Selector

- Always in a Group, with `fullWidth` in a settings row.
- For a long or growing list of exclusive options (language, storage, engines, models).
- `title` is the muted header of the menu ("Select a language").
- Options are `{ id, label }`. `rightIcon` with `onRightIconPress` adds a trailing action (delete an installed engine), `isDownload` renders a dashed download row.
- The menu floats under the trigger (220px, or the trigger width with `fullWidth`) on a `Colors.overlay` scrim. The selected option is the red pill; long press then drag to pick.

```tsx
<Group>
  <Selector
    options={languageOptions}
    selectedValue={language}
    onSelect={setLanguage}
    title={t("settings.general.selectLanguage")}
    fullWidth
  />
</Group>
```

### Slider

- Always in a Group.
- For an ordered scale of discrete values (speech speed, context size). Ticks before the selected value fill red, the red pill shows its label.
- Optional 18×18 leading `icon`.

```tsx
<Group>
  <Slider
    icon={timeIcon}
    options={ttsSpeedOptions}
    selectedValue={ttsSpeed}
    onSelect={setTtsSpeed}
  />
</Group>
```

### SliderToggle

- Always in a Group.
- Segmented control for a few short exclusive options that fit on one line. Without `options` it renders the theme set (system, light, dark).

```tsx
<Group>
  <SliderToggle selectedValue={theme} onSelect={setTheme} />
</Group>
```

### ProgressBar

- In a Group, first, usually followed by ActionButton info rows (downloaded, speed, time left).
- `progress` from 0 to 1, percentage on the right, fill `Colors.primary` unless `fillColor` is set.

```tsx
<Group>
  <ProgressBar progress={progress} icon={downloadIcon} />
  <ActionButton
    label={t("settings.llama.speed")}
    rightElement={<Text style={styles.llamaRowMeta}>{speedStr}</Text>}
  />
</Group>
```

### Navigation rows

A pattern, not a component. Rows that open a subpage go in a page-level `<Group style={styles.groupSpacing}>`, never inside a section.

- Settings home: a `navItem` Pressable with a red badge icon (`menuIconWrap`), `navTitle` (mono `FontSizes.lg`) and `navSubtitle` (Figtree `FontSizes.bodyMd`, muted). The last row of a Group adds `navItemLast`.
- Subpages: `renderToolsNavRow(page, title, help)`, a label, its help and a muted right arrow.
- A trailing Toggle can switch on the feature the row opens, after a `toggleDivider` (service providers).

```tsx
<Group style={styles.groupSpacing}>
  <Pressable
    style={pressStyle(styles.toggleGroupRowItem, styles.toggleGroupCardPressed)}
    onPress={() => setActiveSubPage("ollama")}
  >
    <View style={styles.toggleGroupRow}>
      <View style={styles.toggleGroupContent}>
        <Text style={styles.settingLabel}>{t("settings.service.ollama")}</Text>
        <Text style={styles.helpText}>{t("settings.service.ollamaHelp")}</Text>
      </View>
      <View style={styles.toggleDivider} />
      <Toggle
        checked={ollamaEnabled}
        onToggle={(v) => setProviderEnabled("ollama", v)}
      />
    </View>
  </Pressable>
</Group>
```

### Toggle

- In a toggle row (`toggleGroupRow`, see Row), at the right of `toggleGroupContent`. Never alone in a Group.
- Only exception: the trailing element of a navigation row.
- For a setting that applies at once. To pick items in a list or in a form sent afterwards, use Checkbox.

### Toggle card

A section made of one toggle row that turns a feature, a provider or a model on or off. It is the only section that lights up: while the toggle is on, the whole card is filled red.

- A page uses `contentCard`, a sheet uses `sheetCard`, plus `contentCardLit` while on (`Colors.primary` fill). Never a hand-made red.
- One toggle row inside (`toggleGroupRow`, see Toggle): `settingLabel` and optional `helpText` in `toggleGroupContent`, the Toggle on the right. No Group, no other control in the card.
- Every text of the card takes `litText` (`textOnPrimary`) while on, and an icon is tinted with `Colors.textOnPrimary`. Off, the card is a plain white section.
- The checked Toggle keeps its own red track and `borderOnPrimary` outline, so it stays readable on the lit card.
- Contrast: red-surface text stays large or bold chrome (see Do's and Don'ts). Keep the help short, one line when possible.
- The card sits first on its page or sheet. What the toggle controls goes in the sections below it. On a feature page the content shows only while the toggle is on (Sampler pages).
- Used by `renderProviderToggle` (service providers), `renderFeatureToggle` (Sampler models and MCP) and `ProviderModelDetail`.

Model detail sheet (`ProviderModelDetail`, a DrawerSheet opened from a provider's model list): three `sheetCard` sections, spaced by the sheet content.

1. Toggle card: the model name as the `settingLabel` title, the server line under it (`llamaDetailMeta`, inset like the label, with the provider icon when there is one), the Toggle on the right.
2. Capabilities: a `settingLabel` title, then one row per capability, its icon and label on the left and a Checkbox on the right. It appears once the capabilities are loaded.
3. System prompt size: a `settingLabel` title with `marginBottom: Spacing.md`, then a Selector in a Group (`fullWidth`).

### Checkbox

- Never in a Group.
- A 24×24 box (`Radius.xl`) with a 2px `border` outline. Checked, it shows a `primary` square inset by `Spacing.xs2` from the outline, like the Toggle thumb (`Radius.sm`, own 2px `borderOnPrimary` outline), which goes to `primaryBright` while pressed.
- With `label` and `labelFirst`, in a `toggleRow` with the `checkboxRow` style: label on the left, box on the right.
- Without `label`, at the end of a list row that renders its own text (model lists).
- List rows look like the capability rows of the model detail sheet: an optional 14×14 icon tinted `textSecondary`, the name in Figtree `FontSizes.caption` `textSecondary` (line height 20), `Spacing.xs` of vertical padding. A model row also opens the model's sheet on press, and its `:tag` suffix stays `textMuted`.
- In a NotificationModal, pass `options` instead of placing Checkboxes.

```tsx
<View style={styles.toggleRow}>
  <Checkbox
    label={t("bugReport.attachLogs")}
    checked={report.logs !== null}
    onToggle={report.toggleLogs}
    labelFirst
    style={styles.checkboxRow}
  />
</View>
```

### IconSelector

- Never in a Group: each option is its own 56px framed tile, the selected one red.
- Directly in the row, after the label with `marginBottom: Spacing.md`.

```tsx
<View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
  <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
    {t("settings.maestro.voice")}
  </Text>
  <IconSelector
    options={ICON_SELECTOR_OPTIONS}
    selectedValue={voice}
    onSelect={setVoice}
  />
</View>
```

### DownloadProgress

- In the row, right under the Group whose control started the download (engine or model Selector). Not in a Group: it has its own muted card.

### NotificationCard and NotificationBanner

- Page level, above the first section, with `style={[styles.groupSpacing, styles.mainPageGroup]}`. Never inside a section or a Group (NotificationCard already wraps itself in one).
- NotificationCard: neutral notice with an image, a title, an optional description and a close ✕.
- NotificationBanner: red one-line notice that needs an action (update available).

### IconButton

- Bare icon for toolbars, the chat bar and trailing field icons. Not for settings rows, use ActionButton there.
- `containerSize` gives a fixed round touch target, `label` shows the hover tooltip.

### NotificationModal

- Confirmations and alerts: a centered white window, `Radius.window`, max 400 wide, on `scrimModal`.
- Mounted at the root of the drawer or screen, next to the content, driven by `visible`.
- Buttons take `style: "primary" | "secondary" | "danger"`. One optional input (`showInput`, wrapped in a Group inside) and one optional checkbox list (`options`).
- A destructive confirmation pairs a `secondary` cancel button with a `danger` button for the action, which the modal shows last, in red.
- A form with more than one field is a DrawerSheet, not a modal.

### InAppNotification

Transient floating pill for in-app events (such as completed downloads), rendered by `InAppNotificationHost` in `src/app/_layout.tsx` (in-app only, never in the desktop overlay or stage windows). Multiple notifications stack vertically, with new ones appearing below existing ones.

- **Placement:** top of the screen on mobile and tablet (below the safe area, centered, max 440 wide); bottom-right on desktop (380 wide, `Spacing.xl2` inset).
- **Surface & shadow:** `Colors.surface` fill, no border, `Radius.window` (15px) corners, and a `-4px 4px` hard-offset sticker shadow (`Colors.shadowInk`), matching the floating `TopBar` pills. Pressing an actionable notification uses `Colors.surfacePressed`.
- **Anatomy:**
  - **Left icon (`icon`):** a 20×20 **Maestro icon** (pixel-art SVG without the `2` suffix, e.g. `downloaded.svg`), tinted `Colors.textPrimary`, representing the event that happened.
  - **Text (`title` + optional `description`):** title in Fragment Mono `FontSizes.md` (`Colors.textPrimary`). When `title` is alone, it is **horizontally centered** (a matching right spacer keeps it balanced when there is no right icon). When `description` is provided (Figtree `FontSizes.bodyMd`, `Colors.textMuted`), both title and description are **left-aligned**.
  - **Right icon (`actionIcon`, optional):** a 16×16 **Tabler icon** (`*2.svg`, e.g. `arrow2.svg`), tinted `Colors.textMuted`, indicating the action triggered on tap (`onPress`). Omit both `actionIcon` and `onPress` when there is no logical action.
- **Dismissal:** closes automatically after 5 seconds (`durationMs` defaults to `5000`, paused while dragging), on horizontal swipe in either direction, or immediately after tapping an actionable notification.

To create a new in-app notification:

1. Add the translation key(s) to every locale file in `src/i18n/`.
2. Pick a Maestro icon (`assets/icons/<name>.svg`, no `2` suffix) for the left slot.
3. If tapping the notification should navigate or trigger an action (e.g. `DeviceEventEmitter.emit(AppEvents.openModelSelector)` or `DeviceEventEmitter.emit(AppEvents.openSettings, "maestro")`), pick a matching Tabler icon (`assets/icons/<name>2.svg`) for `actionIcon` and pass `onPress`. Otherwise leave both out.
4. Call `showInAppNotification` from `src/services/notifications/InAppNotifications.ts`:

```tsx
import { DeviceEventEmitter } from "react-native";
import { t } from "../../i18n";
import { AppEvents } from "../events";
import { showInAppNotification } from "../notifications/InAppNotifications";
import downloadedIcon from "../../../assets/icons/downloaded.svg";
import arrowIcon from "../../../assets/icons/arrow2.svg";

//title only (centered) with navigation action
showInAppNotification({
  icon: downloadedIcon,
  title: t("notifications.modelDownloaded", { name: modelName }),
  actionIcon: arrowIcon,
  onPress: () => DeviceEventEmitter.emit(AppEvents.openModelSelector),
});

//title + description (left-aligned), no action
showInAppNotification({
  icon: downloadedIcon,
  title: t("notifications.voiceDownloaded"),
  description: t("settings.tts.pack.help"),
});
```

### Other patterns

Layouts used across pages that are not components:

- **Card grid** (`ui/CardGrid.tsx`, never a hand-made grid): the items the user added or installed (servers, models, devices) as two-column framed tiles under the section's main action. A tile is a 2px outlined white card, `Radius.xxl`, an optional 32×32 icon, the name (Fragment Mono `FontSizes.body`) and a one-line status (Figtree `FontSizes.caption`, `textSecondary`, `Colors.error` when failed). A lone last tile takes the full row. A tile opens the item's page or sheet, never a modal of actions. On the wide Sampler pages `minCardWidth={150}` fits as many columns as tiles of at least 150px allow.
- **Profile tiles**: hub profiles show as `ProfileCard compact` tiles, 180 wide, wrapped with `Spacing.md` gaps.
- **Usage card**: live processor and memory of the Sampler or one of its features. A row with label and help, then a Group holding a `ProgressBar` (processor) followed by info rows (processor, memory, counts).
- **Empty state** (Sampler welcome, Sampler stopped): no nav, the content centered on the screen. A Petrona `FontSizes.displayLg` title like the chat greeting, a centered help line (Figtree `FontSizes.bodyMd`, muted, max 420 wide), then a 260 wide column of Groups (the highlight Group first).
- **Detail header** (`llamaDetailHeader`): the first block of an item page or sheet. A 120px logo tile, then the name (Fragment Mono `FontSizes.lg`), Figtree meta lines and capability icons. Related items follow as horizontal carousels of 96px tiles.
- **Search results** (model search in `HubModelsSheet` and `SettingsDrawer`): one section card with `padding: 0` and `overflow: "hidden"` (`llamaSearchResultsCard`, `resultsCard`) holding the rows edge to edge. A row is `Spacing.lg2` padding with a 48px logo tile (`LogoTile`, `logoTile` background with 2px `border` overlay, `Radius.xxl`), a two-line info block and a muted 18px arrow on the right. Loading, error and empty messages sit in their own section card.
- **Hero** (`MaestroCard`, `ProfileCard`, the cloud account avatar): an illustration that introduces a page, centered above its sections or at the top of its section.
- **Actions section**: the reconnect, delete and remove actions of an item page close it in their own section, as one Group with no label.
- **Conversation list**: rows sit straight on the grouped background under Fragment Mono uppercase titles (`sectionTitle`). The selected row turns into the red pill and shows its actions (share, pin, delete) as white IconButtons.

## Drawers

Three containers hold pages. All sit on `Colors.groupedBackground`, pad their content by `Spacing.lg2` and use the same floating `DrawerBackButton`.

| Container             | Mobile (<768)                            | Large screen (≥768)   | Desktop (≥1024, web, apps, Android PCs)                                                                                                                                                                                                                                |
| --------------------- | ---------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConversationsDrawer` | full width, slides from the left, scrim  | panel `min(90%, 360)` | docked flush left, resizable 240–480 (320 default), no scrim, no radius, no close button                                                                                                                                                                               |
| `SettingsDrawer`      | full width, slides from the right, scrim | panel `min(90%, 360)` | desktop app: its own OS window (`SettingsWindow`, `windowed`), sidebar on the left and the page on the right. Desktop browser and Android: centered window max 960, `Radius.window`, the main page as the 320px nav column, close button top left of the nav, no title |
| `DrawerSheet`         | bottom sheet                             | bottom sheet, 720 wide centered | centered card (720 default)                                                                                                                                                                                                                                            |

### Side drawers

`ConversationsDrawer.tsx` and `SettingsDrawer.tsx` in `src/components/features/`.

- Opened and closed with `settleDrawer` (spring, stiffness 500, damping 45). Their progress values (`conversationsProgress`, `settingsProgress` in `drawerAnimation.ts`) live at module scope so the chat screen's edge swipe drags them one to one.
- The scrim (`Colors.scrimDrawer`) fades with the progress; a tap on it closes the drawer.
- Content is a `PageStack` of pages.
- `DrawerBackButton` floats top left in `fixedBackWrapper` (top 60), above the scroll, never inside a page. `kind="close"` on the root page, `kind="back"` on a subpage. `scrolled` adds a surface and a sticker shadow once content passes under it, `pulseKey={activeSubPage}` pulses it on each page change. A page whose header does not scroll (conversation search) keeps the button in the header's left slot instead.
- Mobile only: 60px `LinearGradient` fades at the top and bottom (grouped background to clear). None on desktop.
- Sheets owned by a drawer are rendered after its panel, inside the drawer root, so they cover it.

### Desktop sidebar

The reference for any desktop screen with sections (settings window, Sampler).

- A 320px column on `Colors.surface` with a 2px `Colors.border` right edge, padded `Spacing.lg2`, top padding `Spacing.lg` (plus the 32px title bar in the desktop app).
- Items are `ActionButton` rows with `iconBadge` and `Radius.pill`, inside Groups with no outline and the section radius (`sidebarActions`), `Spacing.xxl` between Groups. One Group per family of pages, in the order of the mobile settings home.
- The open section keeps `surfacePressed` as its fill. Its subpages keep the parent item lit.
- The page column shows the pages with the usual Page structure in a `PageStack` keyed by section: switching section swaps pages, only nested pages push. The `DrawerBackButton` floats top left of the page column on nested pages only.

### Subpages (PageStack)

`src/components/features/PageStack.tsx`. Pages are string keys with a parent map. Opening a child pushes from the right, going back to an ancestor slides in from the left, and the Android back gesture drags the transition.

To add a settings subpage:

1. Add the key to `SubPage`.
2. Add its parent to `SUB_PAGE_PARENT`; the back arrow and Android back follow it.
3. Write `renderXxxSubPage()` with the page structure above.
4. Add its case to `getSubPageContent`.
5. Add a navigation row in the parent page calling `setActiveSubPage("xxx")`.

### Sheets (DrawerSheet)

`src/components/features/DrawerSheet.tsx`. Every secondary panel (add a server, edit the profile, message details, bug report, model selector, previews) is a DrawerSheet, never a custom `Modal`.

- `mode="overlay"`: above everything on a scrim, slides up its own measured height, closes on pull down or flick, on Android back and on Escape.
- `mode="lift"`: inside the layout, pushes the content above instead of covering it. The parent screen handles back.
- Tablet: the same bottom sheet as mobile, 720 wide (`TABLET_SHEET_WIDTH`, capped by the window) and centered.
- Desktop: a centered card (`Radius.huge2`, sticker shadow `-6px 6px 0px shadowInk`, default width `DESKTOP_SHEET_WIDTH` = 720). The card look lives only in DrawerSheet; consumers pass nothing but an override width through `desktopStyle`, plus `height: "100%"` when the sheet holds a PageStack, since stacked pages cannot size it. `anchored` hangs the card under its trigger with no header or close button.
- Header: `DrawerSheet` owns its header on both mobile and desktop (disabled only by `hideHeader` or `anchored`).
  - A floating `DrawerBackButton` sits top left (`kind="close"` by default, switching to `kind="back"` when `onBack` is passed). It pulses on `backPulseKey` changes after navigating into a subpage, and picks up its surface + shadow (`scrolled`) once content scrolls underneath.
  - `title` renders a centered 40px header row (`SheetTitleRow`: Fragment Mono `FontSizes.md`, `Colors.textPrimary`). String titles strip any namespace prefix before `/`; pass a `ReactNode` for custom headers (inline rename, incognito text color). When the sheet uses `SheetScrollView` or `SheetKeyboardAwareScrollView`, the title row renders inside the scroll view so it scrolls under the floating button; static sheets render it inset at the top. Never repeat the sheet `title` as the first row label inside the body.
- Back handling: `onBack` handles the top-left back button, Android hardware back and predictive back, keeping the sheet open instead of closing. `onBackPress` (returning `true` when handled) is only needed for custom back interception without changing the top-left button.
- Sheet stacking: overlay sheets can stack on top of one another (e.g. a detail sheet over a browse or server sheet). Covered sheets scale down (`0.94`, `0.89` deep), lift by `STACK_PEEK` (`Spacing.xl2`) so their top edge stays visible, and fade out when buried 2+ levels deep. `useSheetContext()` exposes `{ visible, width, covered }` so children (such as `PageStack`) ignore gestures while covered.
- `avoidKeyboard` when it holds a TextInputField; it then needs a `maxHeight` in `sheetStyle`. A sheet too tall to ride the keyboard scrolls in a `SheetKeyboardAwareScrollView` instead (MCP add server).
- Content: a `SheetScrollView` padded `Spacing.lg2` on the sides, then sections, rows and Groups like a page.
- Spacing is owned by containers, nothing is computed. The sheet content spaces its sections with `gap: Spacing.xxl2` and the section cards inside a sheet carry no `marginBottom` (`sheetCard`, not the page's `contentCard`), so the last card needs no override and a conditional card never leaves a hole. Rows inside a card keep `settingRowVertical`, with `0` on the last one.
- The bottom band belongs to `DrawerSheet`. It adds the safe area to a base band (20 on iOS, 10 elsewhere) and drops the safe area while the keyboard is open. A sheet never passes a `paddingBottom` or a bottom inset in `sheetStyle`, only `maxHeight` or `height`. Its scroll content never has a `paddingBottom` either (no `paddingBottom` in `content`): the scroll adds the band and the fade itself on mobile, and the desktop card pads its own bottom (`Spacing.lg`), so an extra one only widens the gap under the last card.
- Pull down: a drag down on a `SheetScrollView` (or `SheetKeyboardAwareScrollView`) that is already at the top hands the gesture to the sheet, which follows the finger and closes on release like a pull on the handle. Scrolled content scrolls first. Never a plain `ScrollView` in a sheet, it would swallow the pull.
- Edge scroll: on mobile the scroll runs to the bottom edge of the sheet under a `LinearGradient` fade (grouped background to clear, eased stops), same as the drawers. The top edge sits in a 12px band (`paddingTop: Spacing.lg2`, matching the side padding) with the handle floating centered in it (`sheetHandleContainer` is absolute) and the scroll sits in a wrapping view clipped by a rounded top (and bottom on desktop, `Radius.xxl + Spacing.md`, like the cards; android scrolls ignore the radius themselves), so `SheetScrollView` (or `SheetKeyboardAwareScrollView`) turns its content's side padding into margin. It reads the bottom band of the sheet plus `FADE_EXTRA` and moves them into its content padding, so rows sit clear of the fade at rest. Never a plain `ScrollView` as a sheet body. On desktop cards the band and the fade are 0 and the card carries the bottom padding; `lift` mode keeps its own padding.
- Multi-page sheets: put a `PageStack` inside a `SheetBody` (which bleeds into the bottom band and owns the fade, while each page's `SheetScrollView` pads and rounds its content). Pass `title={titleOf(page)}`, `onBack={page !== root ? handleBack : undefined}` and `backPulseKey={page}` on `DrawerSheet`, and pass `titleOf={titleOf}` on `PageStack` (which wraps each layer in `SheetPageTitle` so outgoing and incoming pages slide with their own title). Never mount a separate `DrawerBackButton` inside a sheet. A `SheetBody` also wraps a `SheetScrollView` that sits inside another view, so the scroll never reaches outside its parent's bounds.

```tsx
<DrawerSheet
  visible={visible}
  onClose={onClose}
  title={t("bugReport.title")}
  mode="overlay"
  isLargeScreen={isLargeScreen}
  isDesktop={isDesktop}
  handleContainerStyle={styles.sheetHandleContainer}
  avoidKeyboard
  sheetStyle={[
    styles.sheet,
    {
      maxHeight: windowHeight - insets.top - Spacing.xl2,
    },
  ]}
  desktopStyle={styles.desktopCard}
>
  <SheetScrollView
    contentContainerStyle={styles.content}
    keyboardShouldPersistTaps="handled"
  >
    <View style={styles.sheetCard}>
      {/* rows */}
      <Group style={styles.highlightGroup}>
        <ActionButton
          icon={arrowIcon}
          label={t("bugReport.send")}
          variant="highlight"
          onPress={send}
        />
      </Group>
    </View>
  </SheetScrollView>
</DrawerSheet>
```

```ts
sheet: {
  position: "absolute",
  bottom: 0,
  left: 0,
  right: 0,
  backgroundColor: Colors.groupedBackground,
  borderTopLeftRadius: Radius.huge2,
  borderTopRightRadius: Radius.huge2,
  paddingTop: Spacing.lg2,
},
sheetHandleContainer: {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  height: Spacing.lg2,
  alignItems: "center",
  justifyContent: "center",
},
desktopCard: {
  width: DESKTOP_CARD_WIDTH,
},
content: {
  paddingHorizontal: Spacing.lg2,
  gap: Spacing.xxl2,
},
sheetCard: {
  backgroundColor: Colors.surface,
  borderRadius: Radius.xxl + Spacing.md,
  padding: Spacing.md,
},
```

## Sampler screen

`src/components/features/SamplerScreen.tsx`. The admin screen of the Sampler (the Opera hub), desktop only: always in the desktop app, for admin profiles in a desktop browser. It follows the settings window structure.

- Reached from the chat and Sampler switch: a `SliderToggle` in a 220 wide top bar pill, centered between the bar sides. In the Sampler the bar keeps only this switch and the settings button (`middleOnly`).
- Left: the desktop sidebar (see Drawers). Right: the pages, centered in the chat column (840 minus 16 on each side), below the floating top bar.
- Pages use the Page, Section, Row and Group structure, with the same `makeStyles` values as `SettingsDrawer.tsx`. Each feature page (models, MCP) opens with a toggle card that turns the feature off for every profile. The feature's content shows inline below it, only while the feature is on.
- Item pages (a profile, an MCP server) pushed from a tile: info rows in an `infoGroup`, then the actions section.
- Home gathers the cards of the other pages without their main action (the red Group stays on its own page). From 760px of page width it splits in two columns that fill independently.
- Home is editable: the pencil `IconButton` in the page header (a check while editing) shrinks the sections to 70% in place (`HomeSections`), each with a grip on its left and a bin on its right, in the margins the shrink leaves. The grip drags a section to reorder it: it grows by 8% around its middle, the others slide aside, a pull past the first or last slot resists like a rubber band, and on release it springs into its slot. While editing, an add `IconButton` sits beside the check and opens `HomeAddSheet`, a DrawerSheet with the hidden sections as a `CardGrid` (24px icons), one tap adds one at the end. The layout is an ordered list of section ids kept on the device (`Settings.setLocal`), so it never syncs. A section the role or the hub cannot show stays saved but hidden.
- No hub yet, no profile, hub stopped or out of reach: an empty state instead of the sidebar and pages (see Other patterns).

## Widgets

Structured results (weather, contact lookup, calendar events, timers, math) share one primitive set from `src/components/toolwidgets/ToolWidgetBlocks.tsx`, rather than each widget inventing its own layout. The widget card (`WidgetWrapper`) uses the 15px `Radius.window`, like the chat composer and sent bubbles, while tiles inside use an adapted 10px radius (`Radius.xxl`) to match the 5px padding.

- **`Caption`:** a muted single line above the blocks (Figtree, 18px, `text-muted`), describing what's below — the searched expression, the resolved contact's label, the event title.
- **`BlockRow` / `BlockContainer`:** lay out one or more blocks in a row, stacked in a vertical container with no extra padding — blocks run edge to edge inside the widget's own 5px card padding.
- **`Block`:** a rounded tile (10px radius, 2px border). `outlined` (default) is a white tile with an ink border for secondary values (a date, a phone number, a temperature). `filled` is a solid Opera Red tile with a translucent white border for the single headline value (a contact's name, an event's day, a timer's duration, a math result).
- **`BlockSymbol`:** a bare glyph between two blocks (`=`, `→`) — no border, no fill, tight horizontal padding. Use this instead of an outlined `Block` for connectors/operators.

**Rule:** any text inside a `filled` (Opera Red) block MUST use the Petrona serif font (`serif` prop on `Block`), never Fragment Mono or Figtree — regardless of whether the value is a name, a day, a duration, or a number. This is what makes the single most important value in a widget read as a headline rather than UI chrome.

## Do's and Don'ts

- Do keep Opera Red for the main action of a screen, the active state of controls and top-level navigation badges; never for decoration. It stands for the primary family, so it may be the Maestro accent.
- Do read `primary`, `primaryBright`, `primarySelection`, `primaryHeader` and `overlayHalo` from the live palette (`useColors`, `useThemedStyles`, `getColors`) so the Maestro accent reaches them.
- Do always pull values from the design tokens in `constants/theme.ts` (Colors, Fonts, FontSizes, Spacing, Radius) — never hardcode colors, fonts, or radii.
- Do use Petrona for display headings, Figtree for reading, and Fragment Mono for UI chrome.
- Do keep the incognito recolor coherent: swap every red element to the purple-gray #565A75 family.
- Do lighten the main color on press and hover (`primary-bright`, `incognito-bright` in incognito), the same way on every element.

- Don't darken the main color for a pressed state.
- Don't hardcode `#FF1A1A`, `#FF4D4D` or `rgba(255,26,26,…)`, and don't compute a pressed color by hand: it would stay red when the user picked another Maestro color.
- Don't use the primary family to show an error state: use `error`, which never follows the Maestro accent. A `danger` modal button is only a solid primary button, so it follows the accent like any other.
- Don't add heavy drop shadows; prefer sticker shadows and 2px outlines.
- Don't mix serif display and monospace in the same heading.
- Don't exceed the 10px default radius on data-dense cards, except widget cards, markdown tables and modal windows (15px).
- Do keep body text at WCAG AA contrast. Note: white text on Opera Red is ~3.9:1, so use red surfaces for large or bold text and chrome, not small body copy. A pressed red surface drops to ~3.3:1, which is acceptable for the brief feedback of chrome and bold labels.
