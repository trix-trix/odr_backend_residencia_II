// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { CompanyEntry } from './company-entry';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function enter(value: string) {
  fireEvent.change(screen.getByLabelText('Endereço da empresa'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Acessar portal' }));
}

it('shows an error and stays when the server does not know the company', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
  const assign = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('location', { ...window.location, assign });
  render(<CompanyEntry />);
  enter('unknown-company');
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe('Empresa não encontrada.'),
  );
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/session', {
    credentials: 'include',
    headers: { 'X-Company': 'unknown-company' },
  });
  expect(assign).not.toHaveBeenCalled();
});

it('goes to the company address with a full page load once the server knows it', async () => {
  const body = JSON.stringify({
    authenticated: false,
    account: null,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  render(<CompanyEntry />);
  enter(' acme ');
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/e/acme/'));
});

it('does not request a company with an invalid slug', () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  render(<CompanyEntry />);
  enter('../invalid');
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('offers the way back to the company the visitor came from', () => {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/e/acme/entrar`);
  render(<CompanyEntry />);
  expect(screen.getByRole('link', { name: 'Voltar para acme' }).getAttribute('href')).toBe(
    '/e/acme/',
  );
});

it('has no way back without a company referrer', () => {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://example.com/e/acme/');
  render(<CompanyEntry />);
  expect(screen.queryByRole('link', { name: /^Voltar para/ })).toBeNull();
});

it('names the unknown company and keeps the form', () => {
  render(<CompanyEntry unknownSlug="ghost" />);
  expect(screen.getByRole('heading', { name: 'Empresa não encontrada' })).toBeTruthy();
  expect(screen.getByText('ghost')).toBeTruthy();
  expect(screen.getByLabelText('Endereço da empresa')).toBeTruthy();
});
