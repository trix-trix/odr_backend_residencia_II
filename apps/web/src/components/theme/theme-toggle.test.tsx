// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { THEME_STORAGE_KEY } from './theme-context';
import { ThemeProvider } from './theme-provider';
import { ThemeToggle } from './theme-toggle';

function renderToggle() {
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Alternar tema' }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = '';
});

describe('ThemeToggle', () => {
  it('renders a menu button labelled for assistive technology', () => {
    renderToggle();

    const trigger = screen.getByRole('button', { name: 'Alternar tema' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('offers the three themes and marks the active one', async () => {
    renderToggle();
    await openMenu();

    const options = await screen.findAllByRole('menuitemradio');
    expect(options.map((option) => option.textContent)).toEqual(['Claro', 'Escuro', 'Sistema']);
    expect(
      screen.getByRole('menuitemradio', { name: 'Sistema' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByRole('menuitemradio', { name: 'Claro' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('switches to the chosen theme and remembers it', async () => {
    renderToggle();
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Escuro' }));

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await openMenu();
    expect(
      (await screen.findByRole('menuitemradio', { name: 'Escuro' })).getAttribute('aria-checked'),
    ).toBe('true');
  });
});
