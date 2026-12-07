// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  applyBrandingTheme,
  BRANDING_CSS_VARS,
  clearBrandingTheme,
  contrastForegroundFor,
  isSafeHttpUrl,
  isValidHexColor,
  lightModeBackground,
} from './apply-branding';

describe('isValidHexColor', () => {
  it('accepts six-digit hex colors regardless of case', () => {
    expect(isValidHexColor('#1a2b3c')).toBe(true);
    expect(isValidHexColor('#ABCDEF')).toBe(true);
  });

  it('rejects short, malformed, or missing colors', () => {
    expect(isValidHexColor('#fff')).toBe(false);
    expect(isValidHexColor('1a2b3c')).toBe(false);
    expect(isValidHexColor('#zzzzzz')).toBe(false);
    expect(isValidHexColor(null)).toBe(false);
    expect(isValidHexColor(undefined)).toBe(false);
  });
});

describe('isSafeHttpUrl', () => {
  it('accepts http and https URLs', () => {
    expect(isSafeHttpUrl('https://cdn.exemplo.com.br/logo.png')).toBe(true);
    expect(isSafeHttpUrl('HTTP://exemplo.com/logo.svg')).toBe(true);
  });

  it('rejects javascript, data, file, and invalid URLs', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('not a url')).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
  });
});

describe('contrastForegroundFor', () => {
  it('picks white text for dark colors and dark text for light colors', () => {
    expect(contrastForegroundFor('#1d4ed8')).toBe('#ffffff');
    expect(contrastForegroundFor('#000000')).toBe('#ffffff');
    expect(contrastForegroundFor('#ffffff')).toBe('#111827');
    expect(contrastForegroundFor('#fde047')).toBe('#111827');
  });
});

describe('lightModeBackground', () => {
  it('keeps light backgrounds and drops dark or invalid ones', () => {
    expect(lightModeBackground('#fef9c3')).toBe('#fef9c3');
    expect(lightModeBackground('#0f172a')).toBeNull();
    expect(lightModeBackground('#1e3a8a')).toBeNull();
    expect(lightModeBackground('blue')).toBeNull();
    expect(lightModeBackground(null)).toBeNull();
  });
});

describe('applyBrandingTheme', () => {
  it('applies valid hex colors and accessible contrast foregrounds', () => {
    const root = document.createElement('div');
    const cleanup = applyBrandingTheme(
      {
        primaryColor: '#1d4ed8',
        secondaryColor: '#fde047',
        backgroundColor: '#0f172a',
      },
      root,
    );

    expect(root.style.getPropertyValue('--primary')).toBe('#1d4ed8');
    expect(root.style.getPropertyValue('--sidebar-primary')).toBe('#1d4ed8');
    expect(root.style.getPropertyValue('--ring')).toBe('#1d4ed8');
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('#ffffff');
    expect(root.style.getPropertyValue('--sidebar-primary-foreground')).toBe('#ffffff');

    expect(root.style.getPropertyValue('--secondary')).toBe('#fde047');
    expect(root.style.getPropertyValue('--accent')).toBe('#fde047');
    expect(root.style.getPropertyValue('--secondary-foreground')).toBe('#111827');
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#111827');

    // A dark company background stays out of light mode too (Etapa 11): text on it failed 1.00:1.
    expect(root.style.getPropertyValue('--background')).toBe('');
    expect(root.style.getPropertyValue('--foreground')).toBe('');

    cleanup();
    for (const cssVar of BRANDING_CSS_VARS) {
      expect(root.style.getPropertyValue(cssVar)).toBe('');
    }
  });

  it('ignores invalid or null colors and restores previous overrides to defaults', () => {
    const root = document.createElement('div');
    applyBrandingTheme(
      {
        primaryColor: '#1d4ed8',
        secondaryColor: '#e2e8f0',
        backgroundColor: '#f8fafc',
      },
      root,
    );

    applyBrandingTheme(
      {
        primaryColor: 'red',
        secondaryColor: null,
        backgroundColor: '#ffffff',
      },
      root,
    );

    expect(root.style.getPropertyValue('--primary')).toBe('');
    expect(root.style.getPropertyValue('--sidebar-primary')).toBe('');
    expect(root.style.getPropertyValue('--ring')).toBe('');
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('');
    expect(root.style.getPropertyValue('--sidebar-primary-foreground')).toBe('');

    expect(root.style.getPropertyValue('--secondary')).toBe('');
    expect(root.style.getPropertyValue('--accent')).toBe('');
    expect(root.style.getPropertyValue('--secondary-foreground')).toBe('');
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('');

    expect(root.style.getPropertyValue('--background')).toBe('#ffffff');
    expect(root.style.getPropertyValue('--foreground')).toBe('#111827');

    clearBrandingTheme(root);
    expect(root.style.getPropertyValue('--background')).toBe('');
    expect(root.style.getPropertyValue('--foreground')).toBe('');
  });

  it('clears all overrides when called with null branding', () => {
    const root = document.createElement('div');
    applyBrandingTheme(
      { primaryColor: '#112233', secondaryColor: '#445566', backgroundColor: '#fafafa' },
      root,
    );

    applyBrandingTheme(null, root);
    for (const cssVar of BRANDING_CSS_VARS) {
      expect(root.style.getPropertyValue(cssVar)).toBe('');
    }
  });
});

/** WCAG 2.1 contrast, written apart from the module so the suite does not grade it with its own math. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index], 0);
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** HSV hue in degrees. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const sector =
    max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (sector * 60 + 360) % 360;
}

describe('applyBrandingTheme in light and dark mode', () => {
  const WHITE = '#ffffff';
  const DARK_SURFACE = '#1c222d'; // --surface-elevated in .dark
  const DARK_CANVAS = '#12151c'; // --surface-canvas in .dark
  const LIGHT_BACKGROUND_VARS = ['--background', '--foreground', '--brand-light-bg'];
  const navy = { primaryColor: '#1e3a8a', secondaryColor: '#e2e8f0', backgroundColor: '#f8fafc' };
  const amber = { primaryColor: '#f59e0b', secondaryColor: '#0f172a', backgroundColor: null };

  type Branding = Parameters<typeof applyBrandingTheme>[0];
  type Mode = 'light' | 'dark';

  function applied(branding: Branding, mode: Mode) {
    const root = document.createElement('div');
    applyBrandingTheme(branding, root, { mode });
    return (cssVar: string) => root.style.getPropertyValue(cssVar);
  }

  /** Every text pair reaches 4.5:1, and dark mode never takes the company background. */
  function expectReadable(css: (cssVar: string) => string, mode: Mode) {
    expect(contrast(css('--primary-foreground'), css('--primary'))).toBeGreaterThanOrEqual(4.5);
    expect(css('--sidebar-primary')).toBe(css('--primary'));
    expect(css('--sidebar-primary-foreground')).toBe(css('--primary-foreground'));
    expect(contrast(css('--secondary-foreground'), css('--secondary'))).toBeGreaterThanOrEqual(4.5);
    expect(css('--accent')).toBe(css('--secondary'));
    expect(css('--accent-foreground')).toBe(css('--secondary-foreground'));
    if (mode === 'light') {
      expect(contrast(css('--ring'), WHITE)).toBeGreaterThanOrEqual(4.5);
      if (css('--background')) {
        expect(contrast(css('--foreground'), css('--background'))).toBeGreaterThanOrEqual(4.5);
      }
    } else {
      expect(contrast(css('--primary'), DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(css('--primary'), DARK_CANVAS)).toBeGreaterThanOrEqual(4.5);
      expect(css('--ring')).toBe(css('--brand-accent-ink'));
      expect(contrast(css('--ring'), DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
      for (const cssVar of LIGHT_BACKGROUND_VARS) expect(css(cssVar)).toBe('');
    }
  }

  it('measures the reference pairs the spec quotes', () => {
    expect(contrast(WHITE, '#000000')).toBe(21);
    expect(contrast('#1e3a8a', DARK_SURFACE)).toBeCloseTo(1.54, 2);
  });

  it.each(['light', 'dark'] as const)(
    'leaves every token to index.css without branding (%s)',
    (mode) => {
      const css = applied(null, mode);
      for (const cssVar of BRANDING_CSS_VARS) expect(css(cssVar)).toBe('');
    },
  );

  it('light: keeps a navy brand and its light background', () => {
    const css = applied(navy, 'light');
    expectReadable(css, 'light');
    expect(css('--primary')).toBe('#1e3a8a');
    expect(css('--ring')).toBe('#1e3a8a');
    expect(css('--secondary')).toBe('#e2e8f0');
    expect(css('--background')).toBe('#f8fafc');
    expect(css('--brand-light-bg')).toBe('#f8fafc');
  });

  it('light: darkens the focus ring and accent ink of an amber brand, keeping its hue', () => {
    const css = applied(amber, 'light');
    expectReadable(css, 'light');
    expect(css('--primary')).toBe('#f59e0b');
    expect(css('--ring')).not.toBe('#f59e0b');
    expect(css('--brand-accent-ink')).toBe(css('--ring'));
    expect(contrast(css('--brand-accent-ink'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(hue(css('--ring')) - hue('#f59e0b'))).toBeLessThan(2);
    expect(css('--secondary')).toBe('#0f172a');
    expect(css('--background')).toBe('');
  });

  it('dark: lightens a navy brand to 4.5:1 and tints a dark surface with the light secondary', () => {
    const css = applied(navy, 'dark');
    expectReadable(css, 'dark');
    expect(css('--primary')).not.toBe('#1e3a8a');
    expect(Math.abs(hue(css('--primary')) - hue('#1e3a8a'))).toBeLessThan(2);
    expect(css('--secondary')).not.toBe('#e2e8f0');
    expect(css('--secondary-foreground')).toBe('#f2f1ec');
  });

  it('dark: keeps an amber brand that already reads on dark surfaces', () => {
    const css = applied(amber, 'dark');
    expectReadable(css, 'dark');
    expect(css('--primary')).toBe('#f59e0b');
    expect(css('--secondary-foreground')).toBe('#f2f1ec');
  });

  it('dark: drops a background applied in light mode, reading the mode from the root class', () => {
    const root = document.createElement('div');
    applyBrandingTheme(navy, root);
    expect(root.style.getPropertyValue('--background')).toBe('#f8fafc');

    root.classList.add('dark');
    applyBrandingTheme(navy, root);
    for (const cssVar of LIGHT_BACKGROUND_VARS) {
      expect(root.style.getPropertyValue(cssVar)).toBe('');
    }
    expect(contrast(root.style.getPropertyValue('--primary'), DARK_SURFACE)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('gives mid-tones that neither white nor #111827 can carry a black foreground', () => {
    expect(contrastForegroundFor('#8b5cf6')).toBe('#000000');
    expect(contrast('#000000', '#8b5cf6')).toBeGreaterThanOrEqual(4.5);
  });

  it('holds every pair at 4.5:1 across a 6×6×6 grid of brand colors, in both modes', () => {
    const steps = ['00', '33', '66', '99', 'cc', 'ff'];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const color = `#${r}${g}${b}`;
          const branding = { primaryColor: color, secondaryColor: color, backgroundColor: color };
          expectReadable(applied(branding, 'light'), 'light');
          expectReadable(applied(branding, 'dark'), 'dark');
        }
      }
    }
  });
});
