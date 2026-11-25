// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  applyBrandingTheme,
  BRANDING_CSS_VARS,
  clearBrandingTheme,
  contrastForegroundFor,
  isSafeHttpUrl,
  isValidHexColor,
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

    expect(root.style.getPropertyValue('--background')).toBe('#0f172a');
    expect(root.style.getPropertyValue('--foreground')).toBe('#ffffff');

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
