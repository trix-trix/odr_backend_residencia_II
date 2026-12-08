import { HEX_COLOR_PATTERN, type CompanyBranding } from '@residencia/contracts';

const LIGHT_FOREGROUND = '#ffffff';
const DARK_FOREGROUND = '#111827';
const BLACK = '#000000';
const HTTP_URL_PREFIX = /^https?:\/\//i;

/** WCAG 2.1 AA for body text. */
const MIN_TEXT_CONTRAST = 4.5;
/** Mirror `.dark` in index.css: `--surface-elevated` (the canvas is darker) and `--ink-primary`. */
const DARK_SURFACE = '#1c222d';
const DARK_MODE_INK = '#f2f1ec';
/** Light `:root` surfaces the brand ink sits on: elevated, canvas and subtle (sidebar). */
const LIGHT_SURFACES = ['#ffffff', '#f5f4f0', '#eeece6'] as const;
/** Darkest brand tints under brand ink: light `bg-primary/10`; dark `--accent` (16%, also covers /10). */
const LIGHT_TINT_AMOUNT = 0.1;
const DARK_ACCENT_AMOUNT = 0.16;
/** Headroom over 4.5:1: Tailwind mixes `bg-primary/10` in oklab, these sums use sRGB. */
const INK_CONTRAST = 4.6;
/** Share of the company's secondary color in the tinted surface dark mode uses instead of it. */
const DARK_TINT_AMOUNT = 0.18;

const PRIMARY_CSS_VARS = [
  '--primary',
  '--sidebar-primary',
  '--ring',
  '--brand-accent-ink',
  '--primary-foreground',
  '--sidebar-primary-foreground',
] as const;

const SECONDARY_CSS_VARS = [
  '--secondary',
  '--accent',
  '--secondary-foreground',
  '--accent-foreground',
] as const;

const BACKGROUND_CSS_VARS = ['--background', '--foreground', '--brand-light-bg'] as const;

export const BRANDING_CSS_VARS = [
  ...PRIMARY_CSS_VARS,
  ...SECONDARY_CSS_VARS,
  ...BACKGROUND_CSS_VARS,
] as const;

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

/** Rejects non-http(s) schemes (such as javascript: or data:) before rendering as an image source. */
export function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!HTTP_URL_PREFIX.test(trimmed)) return false;
  try {
    const { protocol } = new URL(trimmed);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const r = linearizeChannel(Number.parseInt(hex.slice(1, 3), 16));
  const g = linearizeChannel(Number.parseInt(hex.slice(3, 5), 16));
  const b = linearizeChannel(Number.parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/**
 * Picks #ffffff or #111827, whichever gives higher WCAG contrast against `hex`. Mid-tones such as
 * #8b5cf6 reach 4.5:1 with neither, so those get #000000, which always does.
 */
export function contrastForegroundFor(
  hex: string,
): typeof LIGHT_FOREGROUND | typeof DARK_FOREGROUND | typeof BLACK {
  const contrastWithWhite = contrastRatio(LIGHT_FOREGROUND, hex);
  const contrastWithDark = contrastRatio(DARK_FOREGROUND, hex);
  if (Math.max(contrastWithWhite, contrastWithDark) < MIN_TEXT_CONTRAST) return BLACK;
  return contrastWithWhite >= contrastWithDark ? LIGHT_FOREGROUND : DARK_FOREGROUND;
}

/**
 * The company background, when light mode can use it. Cards stay white with dark ink, so a dark
 * page background would leave the text placed straight on it (header, tabs, footer) unreadable.
 */
export function lightModeBackground(color: string | null | undefined): string | null {
  return isValidHexColor(color) && contrastForegroundFor(color) !== LIGHT_FOREGROUND ? color : null;
}

/** Mixes channel by channel in gamma-encoded sRGB, like `color-mix(in srgb, …)`. */
export function mixHex(from: string, to: string, amount: number): string {
  let mixed = '#';
  for (const start of [1, 3, 5]) {
    const a = Number.parseInt(from.slice(start, start + 2), 16);
    const b = Number.parseInt(to.slice(start, start + 2), 16);
    mixed += Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, '0');
  }
  return mixed;
}

/**
 * Mixes `hex` toward black (darker) or white (lighter) just enough to reach 4.5:1 against
 * `surface`. Scaling toward black or white keeps the hue; the binary search finds the smallest mix,
 * and the pure target always passes against the surfaces used here.
 */
function withTextContrast(
  hex: string,
  surfaces: readonly string[],
  toward: typeof BLACK | typeof LIGHT_FOREGROUND,
  minimum = MIN_TEXT_CONTRAST,
) {
  const reads = (color: string) =>
    surfaces.every((surface) => contrastRatio(color, surface) >= minimum);
  if (reads(hex)) return hex;
  let failing = 0;
  let passing = 1;
  for (let step = 0; step < 12; step += 1) {
    const middle = (failing + passing) / 2;
    if (reads(mixHex(hex, toward, middle))) passing = middle;
    else failing = middle;
  }
  return mixHex(hex, toward, passing);
}

function removeProperties(root: HTMLElement, names: readonly string[]): void {
  for (const name of names) {
    root.style.removeProperty(name);
  }
}

export function clearBrandingTheme(root: HTMLElement = document.documentElement): void {
  removeProperties(root, BRANDING_CSS_VARS);
}

/**
 * Writes the company's colors over the index.css tokens, adapted to the color mode so text and the
 * focus ring keep WCAG AA. Without `options.mode`, the mode is read from the `dark` class on `root`.
 */
export function applyBrandingTheme(
  branding: Pick<CompanyBranding, 'primaryColor' | 'secondaryColor' | 'backgroundColor'> | null,
  root: HTMLElement = document.documentElement,
  options?: { mode?: 'light' | 'dark' },
): () => void {
  const dark = (options?.mode ?? (root.classList.contains('dark') ? 'dark' : 'light')) === 'dark';

  if (branding && isValidHexColor(branding.primaryColor)) {
    // Light mode keeps the brand color and darkens only the ring; dark surfaces need it lighter.
    const primary = dark
      ? withTextContrast(branding.primaryColor, [DARK_SURFACE], LIGHT_FOREGROUND)
      : branding.primaryColor;
    // Brand ink (text, icons, focus ring) must also read on the tints made from the brand colors.
    const secondary = isValidHexColor(branding.secondaryColor) ? branding.secondaryColor : null;
    const inkSurfaces = dark
      ? [
          DARK_SURFACE,
          mixHex(DARK_SURFACE, primary, DARK_ACCENT_AMOUNT),
          ...(secondary ? [mixHex(DARK_SURFACE, secondary, DARK_TINT_AMOUNT)] : []),
        ]
      : [
          ...LIGHT_SURFACES,
          mixHex(LIGHT_SURFACES[2], primary, LIGHT_TINT_AMOUNT),
          // A dark secondary in light mode carries its own foreground, never brand ink.
          ...(secondary && contrastForegroundFor(secondary) !== LIGHT_FOREGROUND
            ? [secondary]
            : []),
          ...[lightModeBackground(branding.backgroundColor)].filter((color) => color !== null),
        ];
    const ring = withTextContrast(
      primary,
      inkSurfaces,
      dark ? LIGHT_FOREGROUND : BLACK,
      INK_CONTRAST,
    );
    const fg = contrastForegroundFor(primary);
    root.style.setProperty('--primary', primary);
    root.style.setProperty('--sidebar-primary', primary);
    root.style.setProperty('--ring', ring);
    root.style.setProperty('--brand-accent-ink', ring);
    root.style.setProperty('--primary-foreground', fg);
    root.style.setProperty('--sidebar-primary-foreground', fg);
  } else {
    removeProperties(root, PRIMARY_CSS_VARS);
  }

  if (branding && isValidHexColor(branding.secondaryColor)) {
    // A light secondary such as #e2e8f0 would glare in dark mode: tint the dark surface with it.
    const secondary = dark
      ? mixHex(DARK_SURFACE, branding.secondaryColor, DARK_TINT_AMOUNT)
      : branding.secondaryColor;
    const fg = dark ? DARK_MODE_INK : contrastForegroundFor(secondary);
    root.style.setProperty('--secondary', secondary);
    root.style.setProperty('--accent', secondary);
    root.style.setProperty('--secondary-foreground', fg);
    root.style.setProperty('--accent-foreground', fg);
  } else {
    removeProperties(root, SECONDARY_CSS_VARS);
  }

  // The company background is a light-mode choice; in dark mode `.dark` keeps the dark canvas.
  const background = dark ? null : lightModeBackground(branding?.backgroundColor);
  if (background) {
    root.style.setProperty('--background', background);
    root.style.setProperty('--foreground', contrastForegroundFor(background));
    root.style.setProperty('--brand-light-bg', background);
  } else {
    removeProperties(root, BACKGROUND_CSS_VARS);
  }

  return () => {
    clearBrandingTheme(root);
  };
}
