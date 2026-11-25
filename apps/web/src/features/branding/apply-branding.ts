import { HEX_COLOR_PATTERN, type CompanyBranding } from '@residencia/contracts';

const LIGHT_FOREGROUND = '#ffffff';
const DARK_FOREGROUND = '#111827';
const HTTP_URL_PREFIX = /^https?:\/\//i;

const PRIMARY_CSS_VARS = [
  '--primary',
  '--sidebar-primary',
  '--ring',
  '--primary-foreground',
  '--sidebar-primary-foreground',
] as const;

const SECONDARY_CSS_VARS = [
  '--secondary',
  '--accent',
  '--secondary-foreground',
  '--accent-foreground',
] as const;

const BACKGROUND_CSS_VARS = ['--background', '--foreground'] as const;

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

const WHITE_LUMINANCE = 1;
const DARK_LUMINANCE = relativeLuminance(DARK_FOREGROUND);

function contrastRatio(lighter: number, darker: number): number {
  return (lighter + 0.05) / (darker + 0.05);
}

/** Picks #ffffff or #111827 based on whichever gives higher WCAG contrast against `hex`. */
export function contrastForegroundFor(
  hex: string,
): typeof LIGHT_FOREGROUND | typeof DARK_FOREGROUND {
  const luminance = relativeLuminance(hex);
  const contrastWithWhite = contrastRatio(WHITE_LUMINANCE, luminance);
  const contrastWithDark = contrastRatio(luminance, DARK_LUMINANCE);
  return contrastWithWhite >= contrastWithDark ? LIGHT_FOREGROUND : DARK_FOREGROUND;
}

function removeProperties(root: HTMLElement, names: readonly string[]): void {
  for (const name of names) {
    root.style.removeProperty(name);
  }
}

export function clearBrandingTheme(root: HTMLElement = document.documentElement): void {
  removeProperties(root, BRANDING_CSS_VARS);
}

export function applyBrandingTheme(
  branding: Pick<CompanyBranding, 'primaryColor' | 'secondaryColor' | 'backgroundColor'> | null,
  root: HTMLElement = document.documentElement,
): () => void {
  if (branding && isValidHexColor(branding.primaryColor)) {
    const fg = contrastForegroundFor(branding.primaryColor);
    root.style.setProperty('--primary', branding.primaryColor);
    root.style.setProperty('--sidebar-primary', branding.primaryColor);
    root.style.setProperty('--ring', branding.primaryColor);
    root.style.setProperty('--primary-foreground', fg);
    root.style.setProperty('--sidebar-primary-foreground', fg);
  } else {
    removeProperties(root, PRIMARY_CSS_VARS);
  }

  if (branding && isValidHexColor(branding.secondaryColor)) {
    const fg = contrastForegroundFor(branding.secondaryColor);
    root.style.setProperty('--secondary', branding.secondaryColor);
    root.style.setProperty('--accent', branding.secondaryColor);
    root.style.setProperty('--secondary-foreground', fg);
    root.style.setProperty('--accent-foreground', fg);
  } else {
    removeProperties(root, SECONDARY_CSS_VARS);
  }

  if (branding && isValidHexColor(branding.backgroundColor)) {
    const fg = contrastForegroundFor(branding.backgroundColor);
    root.style.setProperty('--background', branding.backgroundColor);
    root.style.setProperty('--foreground', fg);
  } else {
    removeProperties(root, BACKGROUND_CSS_VARS);
  }

  return () => {
    clearBrandingTheme(root);
  };
}
