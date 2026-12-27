//design tokens for the opera design system
export const LightColors = {
  //brand
  primary: "#FF1A1A",
  //pressed state goes lighter
  primaryBright: "#FF4D4D",
  //glow light, 40% toward white
  primaryGlow: "#FF7676",

  //canvas & surfaces
  background: "#FFFDFB",
  surface: "#FFFFFF",
  surfaceMuted: "#F9F9F9",
  surfaceSubtle: "#F5F5F5",
  surfacePressed: "#EAEAEA",
  surfaceCode: "#F0F0F0",

  //borders & outlines
  border: "#00000008",
  borderOnPrimary: "#FFFFFF52",
  shadowInk: "#00000013",
  sheetHandle: "rgba(0,0,0,0.18)",

  //text ramp
  textPrimary: "#000000",
  textSecondary: "#444444",
  textMuted: "#888888",
  textOnPrimary: "#FFFFFF",

  //errors & status
  error: "#FF4444",
  success: "#178846",

  //code
  codeBlockBg: "#1E1E1E",
  codeBlockText: "#D4D4D4",
  codeInlineText: "#D63384",

  //incognito
  incognito: "#565A75",
  incognitoPressed: "#3E4157",
  //pressed state goes lighter
  incognitoBright: "#70748E",
  incognitoSurface: "#2A2A35",

  //window chrome
  windowClose: "#E81123",
  windowClosePressed: "#F1707A",

  //overlays, scrims & tints
  overlayFaint: "rgba(0,0,0,0.03)",
  overlaySubtle: "rgba(0,0,0,0.05)",
  overlay: "rgba(0,0,0,0.15)",
  scrimDrawer: "rgba(0,0,0,0.25)",
  overlayStrong: "rgba(0,0,0,0.3)",
  scrimModal: "rgba(0,0,0,0.4)",
  //same rgb as background
  backgroundFade: "rgba(255,253,251,0.9)",
  backgroundClear: "rgba(255,253,251,0)",
  groupedBackground: "#F9F9F7",
  groupedBackgroundFade: "rgba(249,249,247,0.9)",
  groupedBackgroundClear: "rgba(249,249,247,0)",
  whiteFaint: "rgba(255,255,255,0.2)",
  whiteDim: "rgba(255,255,255,0.4)",
  whiteSoft: "rgba(255,255,255,0.6)",
  primarySelection: "rgba(255,26,26,0.4)",
  primaryHeader: "rgba(255,26,26,0.07)",
  incognitoSelection: "rgba(86,90,117,0.4)",
  incognitoStripe: "rgba(86,90,117,0.1)",

  //selection overlay
  selectionDim: "rgba(0,0,0,0.35)",
  selectionFill: "rgba(255,255,255,0.04)",
  selectionOutline: "#FFFFFF",
  selectionGlow: "rgba(255,26,26,0.8)",
  overlayHalo: "rgba(255,26,26,0.45)",
  overlayHaloClear: "rgba(255,26,26,0)",

  //response overlay dark surface
  responseSurface: "#101014",
  responseText: "#F4F4F5",
  responseTextStrong: "#FFFFFF",
  responseTextMuted: "rgba(255,255,255,0.62)",

  //desktop overlay frosted shell
  overlayShell: "rgba(255,255,255,0.7)",

  //white tint lifts a red row to primaryBright
  overlayHover: "rgba(255,255,255,0.22)",
  //snackbar stays a dark pill in both themes
  snackbarBg: "#444444",
  //logo tiles stay white in both themes
  logoTile: "#FFFFFF",
  //35% surface wash over blurred card artwork
  surfaceBlurTint: "rgba(255,255,255,0.35)",
  //screensaver stays pure black for oled
  screensaverBackground: "#000000",
  //skeleton shimmer base and wave
  skeletonBase: "#ECECEA",
  skeletonWave: "rgba(255,255,255,0.92)",
} as const;

//every palette carries the same keys, values stay free-form color strings
export type ThemeColors = { readonly [K in keyof typeof LightColors]: string };

//dark palette: red untouched, off-white canvas and white surfaces go dark, ramps invert
export const DarkColors: ThemeColors = {
  ...LightColors,

  //canvas & surfaces
  background: "#0A0A09",
  surface: "#141414",
  surfaceMuted: "#181818",
  surfaceSubtle: "#1D1D1D",
  surfacePressed: "#252525",
  surfaceCode: "#1D1D1D",

  //outlines stay invisible, surface contrast carries the separation
  border: "rgba(255,255,255,0.04)",
  shadowInk: "#00000080",
  sheetHandle: "rgba(255,255,255,0.2)",

  //text ramp
  textPrimary: "#FFFFFF",
  textSecondary: "#C9C9C9",
  textMuted: "#8A8A8A",
  success: "#26B35E",

  //code blocks must stay recessed against the dark canvas
  codeBlockBg: "#050505",
  codeInlineText: "#FF7AB6",

  //tints flip to white, scrims stay black
  overlayFaint: "rgba(255,255,255,0.03)",
  overlaySubtle: "rgba(255,255,255,0.06)",
  snackbarBg: "#2E2E2E",
  scrimDrawer: "rgba(0,0,0,0.5)",
  scrimModal: "rgba(0,0,0,0.6)",
  backgroundFade: "rgba(10,10,9,0.9)",
  backgroundClear: "rgba(10,10,9,0)",
  groupedBackground: "#060605",
  groupedBackgroundFade: "rgba(6,6,5,0.9)",
  groupedBackgroundClear: "rgba(6,6,5,0)",
  screensaverBackground: "#000000",
  surfaceBlurTint: "rgba(20,20,20,0.35)",
  overlayShell: "rgba(20,20,20,0.72)",
  skeletonBase: "#1F1F1F",
  skeletonWave: "rgba(255,255,255,0.14)",
};

//light stays the module default so non-react code keeps working
export const Colors = LightColors;

//pastel gradient stops per capability card
export const CapabilityGradients = {
  tools: ["#E6F0FF", "#C8DEFF"],
  vision: ["#F0E8FF", "#D8C6FF"],
  audio: ["#FFEAE6", "#FFC9BE"],
  thinking: ["#E4F7EE", "#BCE8D2"],
} as const;

//one accent per maestro voice, same in both themes
export const VoiceColors = {
  red: "#FF1A1A",
  pink: "#EE8695",
  amber: "#E49D22",
  blue: "#1A6DD2",
} as const;

//supertonic voice id to its accent
export const VoiceAccents: Record<string, string> = {
  F1: VoiceColors.red,
  F2: VoiceColors.pink,
  M1: VoiceColors.amber,
  M2: VoiceColors.blue,
};

function toRgb(hex: string): number[] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

//pressed state goes lighter, 22% toward white turns #FF1A1A into primaryBright
function lighten(hex: string, amount = 0.223): string {
  const mixed = toRgb(hex).map((c) => Math.round(c + (255 - c) * amount));
  return `#${mixed
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

//the primary family follows the accent, red returns the palette untouched
export function withAccent(base: ThemeColors, accent: string): ThemeColors {
  if (accent === base.primary) return base;

  const rgb = toRgb(accent).join(",");
  return {
    ...base,
    primary: accent,
    primaryBright: lighten(accent),
    primaryGlow: lighten(accent, 0.4),
    primarySelection: `rgba(${rgb},0.4)`,
    primaryHeader: `rgba(${rgb},0.07)`,
    selectionGlow: `rgba(${rgb},0.8)`,
    overlayHalo: `rgba(${rgb},0.45)`,
    overlayHaloClear: `rgba(${rgb},0)`,
  };
}

export const Fonts = {
  display: "Petrona",
  body: "Figtree",
  mono: "FragmentMono",
} as const;

export const FontSizes = {
  //display serif
  displayHero: 48,
  displayClock: 120,
  displayLg: 36,
  displayMd: 26,
  displaySm: 22,
  //ui chrome (mono)
  label: 12,
  labelSm: 10,
  //reading (figtree)
  body: 15,
  bodyMd: 14,
  caption: 13,
  micro: 11,
  code: 13,
  //additional sizes in use
  xxs: 8,
  md: 16,
  lg: 18,
  xl: 19,
  xxxl: 32,
} as const;

export const Spacing = {
  xs2: 2,
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  lg2: 12,
  xl: 14,
  xl2: 16,
  xxl: 20,
  xxl2: 24,
  xxxl: 32,
} as const;

export const Radius = {
  xs: 2,
  xxs: 3,
  sm: 4,
  md: 5,
  lg: 6,
  xl: 8,
  xxl: 10,
  lg2: 12,
  window: 15,
  huge: 16,
  pill: 20,
  huge2: 24,
} as const;

export const theme = { Colors, Fonts, FontSizes, Spacing, Radius } as const;
export default theme;
