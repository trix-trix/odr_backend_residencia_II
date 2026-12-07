// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { THEME_STORAGE_KEY, useTheme } from './theme-context';
import { ThemeProvider } from './theme-provider';

const root = document.documentElement;

/** jsdom has no matchMedia: this one reports `dark` and lets the test flip the OS scheme. */
function stubSystemScheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return {
    listeners,
    change(next: boolean) {
      query.matches = next;
      for (const listener of listeners) listener();
    },
  };
}

function renderTheme() {
  return renderHook(() => useTheme(), { wrapper: ThemeProvider });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  root.classList.remove('dark');
  root.style.colorScheme = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ThemeProvider', () => {
  it('applies a saved light theme even when the system is dark', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    stubSystemScheme(true);
    const { result } = renderTheme();

    expect(result.current.theme).toBe('light');
    expect(result.current.resolvedTheme).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
  });

  it('holds transitions off only while the theme is painting', async () => {
    renderTheme();
    expect(root.classList.contains('theme-switching')).toBe(true);
    await vi.waitFor(() => expect(root.classList.contains('theme-switching')).toBe(false));
  });

  it('applies a saved dark theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const { result } = renderTheme();

    expect(result.current.resolvedTheme).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
  });

  it('follows the system scheme, and its changes, when nothing valid is saved', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    const system = stubSystemScheme(true);
    const { result } = renderTheme();

    expect(result.current.theme).toBe('system');
    expect(result.current.resolvedTheme).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);

    act(() => system.change(false));
    expect(result.current.resolvedTheme).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
  });

  it('stops listening to the system once a theme is chosen', () => {
    const system = stubSystemScheme(false);
    const { result } = renderTheme();
    expect(system.listeners.size).toBe(1);

    act(() => result.current.setTheme('light'));
    expect(system.listeners.size).toBe(0);
    act(() => system.change(true));
    expect(result.current.resolvedTheme).toBe('light');
  });

  it('persists the chosen theme in localStorage', () => {
    const { result } = renderTheme();

    act(() => result.current.setTheme('dark'));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);

    act(() => result.current.setTheme('system'));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('picks up a theme saved by another tab', () => {
    const { result } = renderTheme();

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }),
      );
    });
    expect(result.current.theme).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('keeps working when storage is blocked', () => {
    stubSystemScheme(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { result } = renderTheme();
    expect(result.current.resolvedTheme).toBe('dark');

    act(() => result.current.setTheme('light'));
    expect(result.current.resolvedTheme).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
  });
});

describe('useTheme outside ThemeProvider', () => {
  it('reads the class on <html> without throwing', () => {
    root.classList.add('dark');
    const { result } = renderHook(() => useTheme());

    expect(result.current.resolvedTheme).toBe('dark');
    expect(() => result.current.setTheme('light')).not.toThrow();

    root.classList.remove('dark');
    expect(renderHook(() => useTheme()).result.current.resolvedTheme).toBe('light');
  });
});
