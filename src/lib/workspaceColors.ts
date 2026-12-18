/** Default workspace theme color — matches the v0.0.1 accent blue. */
export const DEFAULT_WORKSPACE_COLOR = '#3574f0';

export interface WorkspaceColorPreset {
  name: string;
  value: string;
}

export const WORKSPACE_COLOR_PRESETS: WorkspaceColorPreset[] = [
  { name: '经典蓝', value: '#3574f0' },
  { name: '深海青', value: '#227b86' },
  { name: '松绿', value: '#2f7d4a' },
  { name: '琥珀', value: '#a66a1f' },
  { name: '朱红', value: '#b33a44' },
  { name: '紫罗兰', value: '#7656b0' },
  { name: '玫红', value: '#a83b6b' },
  { name: '岩灰', value: '#56616f' },
];

/** Normalizes arbitrary stored/imported values to `#rrggbb`, falling back to the default blue. */
export function normalizeWorkspaceColor(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_WORKSPACE_COLOR;
  const raw = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return DEFAULT_WORKSPACE_COLOR;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeWorkspaceColor(hex);
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

/** Picks a readable foreground (white or near-black) for the given background color. */
export function contrastTextColor(background: string): '#ffffff' | '#14171c' {
  const [r, g, b] = hexToRgb(background);
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.42 ? '#14171c' : '#ffffff';
}
