/**
 * Theme palette + runtime application for Egret API Studio.
 *
 * Three built-in themes (dark / white / pale yellow) and a custom theme with
 * four user-picked colors. Every palette is mapped to CSS custom properties on
 * the document root so the entire UI (including CodeMirror and Markdown
 * preview) can switch instantly without reloading.
 */

export type ThemeMode = 'dark' | 'light' | 'sepia' | 'custom';

export interface CustomThemeColors {
  background: string;
  surface: string;
  text: string;
  accent: string;
}

export type CustomThemeColorKey = keyof CustomThemeColors;

export interface ThemeSettings {
  mode: ThemeMode;
  custom: CustomThemeColors;
}

export const DEFAULT_CUSTOM_THEME: CustomThemeColors = {
  background: '#101820',
  surface: '#18232e',
  text: '#e6edf5',
  accent: '#3ddc97',
};

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  mode: 'dark',
  custom: DEFAULT_CUSTOM_THEME,
};

export interface ThemePresetMeta {
  id: Exclude<ThemeMode, 'custom'>;
  label: string;
  hint: string;
  swatches: string[];
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  { id: 'dark', label: '深色', hint: '经典暗色 IDE', swatches: ['#141517', '#1e1f22', '#3574f0'] },
  { id: 'light', label: '白色', hint: '明亮清爽', swatches: ['#ffffff', '#eef1f5', '#2563eb'] },
  { id: 'sepia', label: '淡黄色', hint: '柔和护眼', swatches: ['#f8f1df', '#ece2c8', '#a35a00'] },
];

export interface ThemePalette {
  scheme: 'dark' | 'light';

  bg0: string;
  bg1: string;
  bg2: string;
  bg3: string;
  bg4: string;
  bgHover: string;
  bgActive: string;

  border: string;
  borderSoft: string;
  borderStrong: string;

  text1: string;
  text2: string;
  text3: string;
  text4: string;

  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  accentInk: string;

  green: string;
  greenBright: string;
  greenSoft: string;
  yellow: string;
  yellowSoft: string;
  orange: string;
  red: string;
  redBright: string;
  redSoft: string;
  purple: string;
  cyan: string;
  blue: string;

  methodGet: string;
  methodPost: string;
  methodPut: string;
  methodPatch: string;
  methodDelete: string;
  methodHead: string;
  methodOptions: string;

  toneSuccess: string;
  toneRedirect: string;
  toneClient: string;
  toneServer: string;

  bgPopover: string;
  bgModal: string;
  bgModalHeader: string;
  bgInset: string;
  bgStatusbar: string;
  bgCodeblock: string;
  titlebarBorder: string;
  statusbarBorder: string;

  overlayFaint: string;
  overlaySoft: string;
  overlayMid: string;
  overlayStrong: string;
  overlayHeavier: string;
  /** RGB triplet used for translucent light/dark overlay tints (rgba(var(--overlay-rgb), a)). */
  overlayRgb: string;
  /** RGB triplet used for drop shadows (rgba(var(--shadow-rgb), a)). */
  shadowRgb: string;

  scrollThumb: string;
  scrollThumbHover: string;

  brandBg: string;
  brandBorder: string;
  brandInk: string;

  keyColor: string;
  codeText: string;

  shadowSoft: string;
  shadowStrong: string;
  backdropBg: string;
  inputFocusBg: string;

  imageCheckerA: string;
  imageCheckerB: string;

  docText: string;
  docHeading: string;
  docHeading2: string;
  docHeading3: string;
  docHeading4: string;
  docLink: string;
  docStrong: string;
  docCode: string;

  syntaxKeyword: string;
  syntaxString: string;
  syntaxNumber: string;
  syntaxComment: string;
  syntaxProperty: string;
  syntaxFunction: string;
  syntaxType: string;
  syntaxTag: string;
  syntaxMeta: string;
  syntaxRegexp: string;
  syntaxInvalid: string;
  syntaxLink: string;
  syntaxPlain: string;
}

type SyntaxTokens = Pick<
  ThemePalette,
  | 'syntaxKeyword'
  | 'syntaxString'
  | 'syntaxNumber'
  | 'syntaxComment'
  | 'syntaxProperty'
  | 'syntaxFunction'
  | 'syntaxType'
  | 'syntaxTag'
  | 'syntaxMeta'
  | 'syntaxRegexp'
  | 'syntaxInvalid'
  | 'syntaxLink'
  | 'syntaxPlain'
>;

const DARK_SYNTAX: SyntaxTokens = {
  syntaxKeyword: '#569cd6',
  syntaxString: '#ce9178',
  syntaxNumber: '#b5cea8',
  syntaxComment: '#6a9955',
  syntaxProperty: '#9cdcfe',
  syntaxFunction: '#dcdcaa',
  syntaxType: '#4ec9b0',
  syntaxTag: '#569cd6',
  syntaxMeta: '#c586c0',
  syntaxRegexp: '#d16969',
  syntaxInvalid: '#f07178',
  syntaxLink: '#3794ff',
  syntaxPlain: '#d4d4d4',
};

const LIGHT_SYNTAX: SyntaxTokens = {
  syntaxKeyword: '#0000ff',
  syntaxString: '#a31515',
  syntaxNumber: '#098658',
  syntaxComment: '#008000',
  syntaxProperty: '#0451a5',
  syntaxFunction: '#795e26',
  syntaxType: '#267f99',
  syntaxTag: '#800000',
  syntaxMeta: '#af00db',
  syntaxRegexp: '#811f3f',
  syntaxInvalid: '#cd3131',
  syntaxLink: '#0451a5',
  syntaxPlain: '#1f2630',
};

const SEPIA_SYNTAX: SyntaxTokens = {
  syntaxKeyword: '#8a4b00',
  syntaxString: '#2f6b3c',
  syntaxNumber: '#9a4f00',
  syntaxComment: '#8a7a5f',
  syntaxProperty: '#1f5f8b',
  syntaxFunction: '#7a4a8f',
  syntaxType: '#1f6f60',
  syntaxTag: '#a33f2a',
  syntaxMeta: '#8a3d6b',
  syntaxRegexp: '#a33f2a',
  syntaxInvalid: '#b3382f',
  syntaxLink: '#1e56a0',
  syntaxPlain: '#3a3222',
};

const DARK_PALETTE: ThemePalette = {
  scheme: 'dark',
  bg0: '#141517',
  bg1: '#17181b',
  bg2: '#1e1f22',
  bg3: '#26282c',
  bg4: '#2e3035',
  bgHover: '#2a2c31',
  bgActive: '#31343a',
  border: '#35373c',
  borderSoft: '#2a2c30',
  borderStrong: '#45484e',
  text1: '#d7dae0',
  text2: '#b3b7c0',
  text3: '#868b96',
  text4: '#666b76',
  accent: '#3574f0',
  accentHover: '#4a85f5',
  accentSoft: 'rgba(53, 116, 240, 0.16)',
  accentBorder: 'rgba(53, 116, 240, 0.55)',
  accentInk: '#8ab4ff',
  green: '#57ab5a',
  greenBright: '#6bc46d',
  greenSoft: 'rgba(87, 171, 90, 0.15)',
  yellow: '#d6b25e',
  yellowSoft: 'rgba(214, 178, 94, 0.14)',
  orange: '#d19a66',
  red: '#e05f65',
  redBright: '#f07178',
  redSoft: 'rgba(224, 95, 101, 0.14)',
  purple: '#b48ead',
  cyan: '#56b6c2',
  blue: '#4d9bff',
  methodGet: '#4ec9b0',
  methodPost: '#e2b96f',
  methodPut: '#6ea8ff',
  methodPatch: '#c792ea',
  methodDelete: '#f07178',
  methodHead: '#56b6c2',
  methodOptions: '#a9b7c6',
  toneSuccess: '#7bd47d',
  toneRedirect: '#8fd3ff',
  toneClient: '#ecc47a',
  toneServer: '#f58a90',
  bgPopover: '#222428',
  bgModal: '#202226',
  bgModalHeader: '#1a1c1f',
  bgInset: '#1b1d20',
  bgStatusbar: '#101113',
  bgCodeblock: '#131416',
  titlebarBorder: '#0d0e10',
  statusbarBorder: '#0a0b0c',
  overlayFaint: 'rgba(255, 255, 255, 0.02)',
  overlaySoft: 'rgba(255, 255, 255, 0.035)',
  overlayMid: 'rgba(255, 255, 255, 0.06)',
  overlayStrong: 'rgba(255, 255, 255, 0.08)',
  overlayHeavier: 'rgba(255, 255, 255, 0.14)',
  overlayRgb: '255, 255, 255',
  shadowRgb: '0, 0, 0',
  scrollThumb: '#3a3d43',
  scrollThumbHover: '#4c5059',
  brandBg: '#232c3d',
  brandBorder: '#34435c',
  brandInk: '#8ab4ff',
  keyColor: '#9cdcfe',
  codeText: '#d4d4d4',
  shadowSoft: 'rgba(0, 0, 0, 0.5)',
  shadowStrong: 'rgba(0, 0, 0, 0.6)',
  backdropBg: 'rgba(6, 7, 9, 0.68)',
  inputFocusBg: '#121315',
  imageCheckerA: '#222428',
  imageCheckerB: '#1c1d20',
  docText: '#cdd3dd',
  docHeading: '#f0f3f8',
  docHeading2: '#a8c7ff',
  docHeading3: '#d5e2f7',
  docHeading4: '#c3ccda',
  docLink: '#6ea8ff',
  docStrong: '#eef1f6',
  docCode: '#e2c08d',
  ...DARK_SYNTAX,
};

const LIGHT_PALETTE: ThemePalette = {
  scheme: 'light',
  bg0: '#e9edf2',
  bg1: '#ffffff',
  bg2: '#f5f7fa',
  bg3: '#eceff4',
  bg4: '#e3e8ef',
  bgHover: '#edf2f7',
  bgActive: '#e2e9f2',
  border: '#cbd3df',
  borderSoft: '#e2e7ef',
  borderStrong: '#aeb9c9',
  text1: '#1f2630',
  text2: '#3f4a5a',
  text3: '#687386',
  text4: '#8b95a5',
  accent: '#2563eb',
  accentHover: '#1d4ed8',
  accentSoft: 'rgba(37, 99, 235, 0.12)',
  accentBorder: 'rgba(37, 99, 235, 0.45)',
  accentInk: '#1d4ed8',
  green: '#2f7d3a',
  greenBright: '#2e8b46',
  greenSoft: 'rgba(46, 139, 70, 0.12)',
  yellow: '#9a6700',
  yellowSoft: 'rgba(154, 103, 0, 0.12)',
  orange: '#b45309',
  red: '#c53030',
  redBright: '#c53030',
  redSoft: 'rgba(197, 48, 48, 0.1)',
  purple: '#7c3aed',
  cyan: '#0e7490',
  blue: '#1d4ed8',
  methodGet: '#0f766e',
  methodPost: '#b45309',
  methodPut: '#1d4ed8',
  methodPatch: '#7e22ce',
  methodDelete: '#be123c',
  methodHead: '#0e7490',
  methodOptions: '#475569',
  toneSuccess: '#2e8b46',
  toneRedirect: '#0e7490',
  toneClient: '#b45309',
  toneServer: '#c53030',
  bgPopover: '#ffffff',
  bgModal: '#ffffff',
  bgModalHeader: '#f4f6f9',
  bgInset: '#f7f9fc',
  bgStatusbar: '#e8edf4',
  bgCodeblock: '#f6f8fa',
  titlebarBorder: '#cfd7e3',
  statusbarBorder: '#c3ccda',
  overlayFaint: 'rgba(15, 23, 42, 0.03)',
  overlaySoft: 'rgba(15, 23, 42, 0.05)',
  overlayMid: 'rgba(15, 23, 42, 0.08)',
  overlayStrong: 'rgba(15, 23, 42, 0.11)',
  overlayHeavier: 'rgba(15, 23, 42, 0.16)',
  overlayRgb: '15, 23, 42',
  shadowRgb: '15, 23, 42',
  scrollThumb: '#c0c8d4',
  scrollThumbHover: '#a6b1c2',
  brandBg: '#e0ebff',
  brandBorder: '#b9cffb',
  brandInk: '#1d4ed8',
  keyColor: '#0b5cad',
  codeText: '#1f2630',
  shadowSoft: 'rgba(15, 23, 42, 0.18)',
  shadowStrong: 'rgba(15, 23, 42, 0.28)',
  backdropBg: 'rgba(15, 23, 42, 0.35)',
  inputFocusBg: '#ffffff',
  imageCheckerA: '#eef1f5',
  imageCheckerB: '#e2e6ec',
  docText: '#2b3442',
  docHeading: '#111827',
  docHeading2: '#1d4ed8',
  docHeading3: '#1e3a8a',
  docHeading4: '#334155',
  docLink: '#1d4ed8',
  docStrong: '#0f172a',
  docCode: '#9a3412',
  ...LIGHT_SYNTAX,
};

const SEPIA_PALETTE: ThemePalette = {
  scheme: 'light',
  bg0: '#ece2c8',
  bg1: '#f8f1df',
  bg2: '#f3ead3',
  bg3: '#eadfbe',
  bg4: '#e1d4af',
  bgHover: '#eee3c8',
  bgActive: '#e5d7b5',
  border: '#cdbf9c',
  borderSoft: '#dfd2b2',
  borderStrong: '#b7a57b',
  text1: '#3a3222',
  text2: '#524733',
  text3: '#786a52',
  text4: '#94856b',
  accent: '#a35a00',
  accentHover: '#8a4b00',
  accentSoft: 'rgba(163, 90, 0, 0.14)',
  accentBorder: 'rgba(163, 90, 0, 0.5)',
  accentInk: '#8a4b00',
  green: '#41753b',
  greenBright: '#3d7a38',
  greenSoft: 'rgba(65, 117, 59, 0.13)',
  yellow: '#946600',
  yellowSoft: 'rgba(148, 102, 0, 0.15)',
  orange: '#a65b12',
  red: '#b03a32',
  redBright: '#b3382f',
  redSoft: 'rgba(176, 58, 50, 0.12)',
  purple: '#75529c',
  cyan: '#16707a',
  blue: '#1e56a0',
  methodGet: '#1f6f60',
  methodPost: '#9a5300',
  methodPut: '#1f4f9c',
  methodPatch: '#6f469c',
  methodDelete: '#a83232',
  methodHead: '#166b74',
  methodOptions: '#5d5546',
  toneSuccess: '#3d7a38',
  toneRedirect: '#166b74',
  toneClient: '#946600',
  toneServer: '#b03a32',
  bgPopover: '#fbf5e6',
  bgModal: '#fbf5e6',
  bgModalHeader: '#f1e7cc',
  bgInset: '#f2e8d0',
  bgStatusbar: '#e8dec4',
  bgCodeblock: '#efe4c9',
  titlebarBorder: '#c9ba95',
  statusbarBorder: '#bcae88',
  overlayFaint: 'rgba(58, 50, 34, 0.03)',
  overlaySoft: 'rgba(58, 50, 34, 0.05)',
  overlayMid: 'rgba(58, 50, 34, 0.08)',
  overlayStrong: 'rgba(58, 50, 34, 0.11)',
  overlayHeavier: 'rgba(58, 50, 34, 0.16)',
  overlayRgb: '58, 50, 34',
  shadowRgb: '48, 40, 25',
  scrollThumb: '#c4b590',
  scrollThumbHover: '#ad9c74',
  brandBg: '#f2e2c1',
  brandBorder: '#d6c09a',
  brandInk: '#8a4b00',
  keyColor: '#6d4b12',
  codeText: '#3a3222',
  shadowSoft: 'rgba(58, 50, 34, 0.18)',
  shadowStrong: 'rgba(58, 50, 34, 0.28)',
  backdropBg: 'rgba(48, 40, 25, 0.38)',
  inputFocusBg: '#fffaf0',
  imageCheckerA: '#efe5cf',
  imageCheckerB: '#e6dabf',
  docText: '#463c2a',
  docHeading: '#2e271b',
  docHeading2: '#8a4b00',
  docHeading3: '#5c4520',
  docHeading4: '#5c4520',
  docLink: '#8a4b00',
  docStrong: '#2e271b',
  docCode: '#8a4b00',
  ...SEPIA_SYNTAX,
};

type RGB = [number, number, number];

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const raw = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return fallback;
}

export function normalizeCustomTheme(colors: Partial<CustomThemeColors> | null | undefined): CustomThemeColors {
  return {
    background: normalizeHexColor(colors?.background, DEFAULT_CUSTOM_THEME.background),
    surface: normalizeHexColor(colors?.surface, DEFAULT_CUSTOM_THEME.surface),
    text: normalizeHexColor(colors?.text, DEFAULT_CUSTOM_THEME.text),
    accent: normalizeHexColor(colors?.accent, DEFAULT_CUSTOM_THEME.accent),
  };
}

export function normalizeThemeSettings(settings: unknown): ThemeSettings {
  const raw = (settings ?? {}) as Partial<ThemeSettings>;
  const mode: ThemeMode =
    raw.mode === 'dark' || raw.mode === 'light' || raw.mode === 'sepia' || raw.mode === 'custom'
      ? raw.mode
      : DEFAULT_THEME_SETTINGS.mode;
  return { mode, custom: normalizeCustomTheme(raw.custom) };
}

function parseHex(hex: string): RGB {
  const normalized = normalizeHexColor(hex, '#000000');
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

function toHex(rgb: RGB): string {
  return `#${rgb.map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, '0')).join('')}`;
}

/** Mixes two hex colors; weight is the share of `b` (0..1). */
export function mixHex(a: string, b: string, weight: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const w = Math.max(0, Math.min(1, weight));
  return toHex([ar + (br - ar) * w, ag + (bg - ag) * w, ab + (bb - ab) * w]);
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function hexToRgbTriplet(hex: string): string {
  const [r, g, b] = parseHex(hex);
  return `${r}, ${g}, ${b}`;
}

function customPalette(colors: CustomThemeColors): ThemePalette {
  const background = normalizeHexColor(colors.background, DEFAULT_CUSTOM_THEME.background);
  const surface = normalizeHexColor(colors.surface, DEFAULT_CUSTOM_THEME.surface);
  const text = normalizeHexColor(colors.text, DEFAULT_CUSTOM_THEME.text);
  const accent = normalizeHexColor(colors.accent, DEFAULT_CUSTOM_THEME.accent);
  const dark = relativeLuminance(background) < 0.42;
  const base = dark ? DARK_PALETTE : LIGHT_PALETTE;
  const mixTarget = dark ? '#000000' : '#64748b';
  const bg0 = mixHex(background, mixTarget, dark ? 0.18 : 0.08);
  const bg3 = mixHex(surface, text, dark ? 0.08 : 0.07);
  const bg4 = mixHex(surface, text, dark ? 0.14 : 0.13);
  const border = mixHex(surface, text, 0.2);
  const accentHover = dark ? mixHex(accent, '#ffffff', 0.15) : mixHex(accent, '#000000', 0.12);
  const accentInk = dark ? mixHex(accent, '#ffffff', 0.28) : mixHex(accent, '#000000', 0.12);
  const overlay = (alpha: number) => (dark ? `rgba(255, 255, 255, ${alpha})` : hexToRgba(text, Math.max(0.04, alpha + 0.01)));
  const syntax = dark ? DARK_SYNTAX : LIGHT_SYNTAX;

  return {
    ...base,
    scheme: dark ? 'dark' : 'light',
    bg0,
    bg1: background,
    bg2: surface,
    bg3,
    bg4,
    bgHover: mixHex(surface, text, 0.06),
    bgActive: mixHex(surface, text, 0.11),
    border,
    borderSoft: mixHex(surface, text, 0.11),
    borderStrong: mixHex(surface, text, 0.32),
    text1: text,
    text2: mixHex(text, surface, 0.18),
    text3: mixHex(text, surface, 0.38),
    text4: mixHex(text, surface, 0.54),
    accent,
    accentHover,
    accentSoft: hexToRgba(accent, 0.14),
    accentBorder: hexToRgba(accent, 0.55),
    accentInk,
    bgPopover: surface,
    bgModal: surface,
    bgModalHeader: dark ? mixHex(surface, '#000000', 0.14) : mixHex(surface, text, 0.05),
    bgInset: mixHex(background, surface, 0.6),
    bgStatusbar: dark ? mixHex(bg0, '#000000', 0.25) : mixHex(bg0, text, 0.06),
    bgCodeblock: dark ? mixHex(background, '#000000', 0.12) : mixHex(surface, text, 0.03),
    titlebarBorder: dark ? mixHex(bg0, '#000000', 0.4) : mixHex(border, text, 0.08),
    statusbarBorder: dark ? mixHex(bg0, '#000000', 0.45) : mixHex(border, text, 0.12),
    overlayFaint: overlay(0.02),
    overlaySoft: overlay(0.035),
    overlayMid: overlay(0.06),
    overlayStrong: overlay(0.08),
    overlayHeavier: overlay(0.14),
    overlayRgb: dark ? '255, 255, 255' : hexToRgbTriplet(text),
    shadowRgb: dark ? '0, 0, 0' : hexToRgbTriplet(text),
    scrollThumb: mixHex(surface, text, 0.2),
    scrollThumbHover: mixHex(surface, text, 0.32),
    brandBg: hexToRgba(accent, 0.14),
    brandBorder: hexToRgba(accent, 0.35),
    brandInk: accentInk,
    keyColor: syntax.syntaxProperty,
    codeText: text,
    shadowSoft: dark ? 'rgba(0, 0, 0, 0.5)' : hexToRgba(text, 0.18),
    shadowStrong: dark ? 'rgba(0, 0, 0, 0.6)' : hexToRgba(text, 0.28),
    backdropBg: dark ? 'rgba(0, 0, 0, 0.65)' : hexToRgba(text, 0.36),
    inputFocusBg: dark ? mixHex(background, '#000000', 0.3) : mixHex(background, '#ffffff', 0.6),
    imageCheckerA: mixHex(surface, text, 0.04),
    imageCheckerB: mixHex(surface, text, 0.09),
    docText: mixHex(text, surface, 0.16),
    docHeading: text,
    docHeading2: accentInk,
    docHeading3: mixHex(accentInk, text, 0.35),
    docHeading4: mixHex(text, surface, 0.18),
    docLink: accentInk,
    docStrong: text,
    docCode: syntax.syntaxString,
    ...syntax,
  };
}

export function resolveThemePalette(settings: ThemeSettings): ThemePalette {
  switch (settings.mode) {
    case 'light':
      return LIGHT_PALETTE;
    case 'sepia':
      return SEPIA_PALETTE;
    case 'custom':
      return customPalette(settings.custom);
    case 'dark':
    default:
      return DARK_PALETTE;
  }
}

function cssVariableName(key: Exclude<keyof ThemePalette, 'scheme'>): string {
  return `--${key.replace(/[A-Z0-9]/g, (char) => `-${char.toLowerCase()}`)}`;
}

export function paletteToCssVariables(palette: ThemePalette): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(palette)) {
    if (key === 'scheme') continue;
    vars[cssVariableName(key as Exclude<keyof ThemePalette, 'scheme'>)] = value;
  }
  return vars;
}

/** Applies the resolved palette as inline CSS variables on `<html>`. */
export function applyThemeToDocument(settings: ThemeSettings): ThemePalette {
  const palette = resolveThemePalette(settings);
  if (typeof document === 'undefined') return palette;
  const root = document.documentElement;
  root.dataset.theme = settings.mode;
  root.style.colorScheme = palette.scheme;
  for (const [name, value] of Object.entries(paletteToCssVariables(palette))) {
    root.style.setProperty(name, value);
  }
  return palette;
}
