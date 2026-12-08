// @vitest-environment jsdom
/// <reference types="node" />
/**
 * Etapa 10: light/dark × branding contrast matrix. Resolves the tokens the way the browser does —
 * index.css declarations under the inline overrides `applyBrandingTheme` writes — and checks every
 * text pair at 4.5:1 and every focus ring at 3:1 (WCAG 1.4.3 and 1.4.11).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { applyBrandingTheme, contrastRatio, mixHex } from './apply-branding';

type Mode = 'light' | 'dark';

// Vitest does not serve CSS, not even with `?raw`: read the stylesheet itself.
const indexCss = readFileSync(`${import.meta.dirname}/../../index.css`, 'utf8');

function declarations(selector: string): Map<string, string> {
  const start = indexCss.indexOf(`\n${selector} {`);
  const block = indexCss.slice(start, indexCss.indexOf('\n}', start));
  const tokens = new Map<string, string>();
  for (const [, name, value] of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    if (name && value) tokens.set(name, value.trim());
  }
  return tokens;
}

const ROOT = declarations(':root');
const DARK = new Map([...ROOT, ...declarations('.dark')]);
const MIX =
  /^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, (?:var\((--[\w-]+)\)|(#[0-9a-f]{6}))\)$/;

/** Resolves a token to #rrggbb: inline override first, then `var()` and sRGB `color-mix()`. */
function resolver(mode: Mode, inline: CSSStyleDeclaration) {
  const sheet = mode === 'dark' ? DARK : ROOT;
  const token = (name: string): string => {
    const value = inline.getPropertyValue(name) || sheet.get(name);
    if (!value) throw new Error(`token ${name} not declared`);
    if (/^#[0-9a-f]{6}$/i.test(value)) return value;
    const alias = /^var\((--[\w-]+)\)$/.exec(value);
    if (alias?.[1]) return token(alias[1]);
    const mix = MIX.exec(value);
    if (mix?.[1] && mix[2])
      return mixHex(mix[4] ?? token(mix[3] ?? ''), token(mix[1]), Number(mix[2]) / 100);
    throw new Error(`token ${name} has an unsupported value: ${value}`);
  };
  return token;
}

const VERY_LIGHT = '#fef9c3';
const NAVY = '#1e3a8a';
const BRANDS = ['#f59e0b', '#8b5cf6', '#ff0000', NAVY, VERY_LIGHT];
const MATRIX = [
  { name: 'marca padrão', branding: null },
  ...BRANDS.flatMap((primaryColor) => [
    {
      name: `${primaryColor} só`,
      branding: { primaryColor, secondaryColor: null, backgroundColor: null },
    },
    {
      name: `${primaryColor} + secundária e fundo muito claros`,
      branding: { primaryColor, secondaryColor: VERY_LIGHT, backgroundColor: VERY_LIGHT },
    },
    {
      // Etapa 11: a dark company background in light mode must not reach the page.
      name: `${primaryColor} + fundo azul-marinho`,
      branding: { primaryColor, secondaryColor: null, backgroundColor: NAVY },
    },
    {
      name: `${primaryColor} + secundária azul-marinho`,
      branding: { primaryColor, secondaryColor: NAVY, backgroundColor: null },
    },
  ]),
];

/** [foreground, background] pairs as the screens paint them (public, consumer, staff/admin). */
function textPairs(token: (name: string) => string, mode: Mode): [string, string, string][] {
  const ink = token('--brand-accent-ink');
  const tint = (surface: string, amount: number) =>
    mixHex(token(surface), token('--primary'), amount);
  const pairs: [string, string, string][] = [
    ['botão primário', token('--primary-foreground'), token('--primary')],
    ['texto', token('--foreground'), token('--background')],
    ['texto no cartão', token('--card-foreground'), token('--card')],
    // Text placed straight on the page background (header, tabs, footer), which cards do not cover.
    ['texto secundário na página', token('--ink-secondary'), token('--background')],
    ['marca na página', ink, token('--background')],
    ['texto secundário', token('--muted-foreground'), token('--muted')],
    ['secundária', token('--secondary-foreground'), token('--secondary')],
    ['hover/accent', token('--accent-foreground'), token('--accent')],
    ['marca no cartão', ink, token('--surface-elevated')],
    ['marca no canvas', ink, token('--surface-canvas')],
    ['texto na sidebar', token('--sidebar-foreground'), token('--sidebar')],
    ['texto secundário na sidebar', token('--muted-foreground'), token('--sidebar')],
    ['item ativo da sidebar', token('--sidebar-primary-foreground'), token('--sidebar-primary')],
    ['marca em bg-primary/10 (cartão)', ink, tint('--surface-elevated', 0.1)],
    ['marca em --consumer-tint', ink, tint('--surface-elevated', 0.07)],
    ['marca em --portal-tint', ink, tint('--surface-elevated', 0.08)],
  ];
  // The nav item keeps brand ink on hover, over --accent; dark mode always tints --accent.
  if (mode === 'dark' || token('--accent-foreground') !== '#ffffff') {
    pairs.push(['marca em --accent', ink, token('--accent')]);
  }
  for (const tone of [
    'info',
    'routed',
    'active',
    'mediation',
    'warn',
    'success',
    'danger',
    'neutral',
  ]) {
    pairs.push([`status ${tone}`, token(`--status-${tone}-ink`), token(`--status-${tone}-bg`)]);
  }
  return pairs;
}

describe.each(['light', 'dark'] as const)('contraste %s × branding', (mode) => {
  it.each(MATRIX)('$name', ({ branding }) => {
    const root = document.createElement('div');
    applyBrandingTheme(branding, root, { mode });
    const token = resolver(mode, root.style);

    const failures = textPairs(token, mode)
      .map(([label, fg, bg]) => ({ label, fg, bg, ratio: contrastRatio(fg, bg) }))
      .filter(({ ratio }) => ratio < 4.5);
    for (const surface of ['--surface-elevated', '--surface-canvas', '--background']) {
      const ratio = contrastRatio(token('--ring'), token(surface));
      if (ratio < 3)
        failures.push({
          label: `foco em ${surface}`,
          fg: token('--ring'),
          bg: token(surface),
          ratio,
        });
    }
    const input = contrastRatio(token('--border-input'), token('--surface-elevated'));
    if (input < 3)
      failures.push({ label: 'borda do campo', fg: token('--border-input'), bg: '', ratio: input });

    expect(failures).toEqual([]);
  });
});
