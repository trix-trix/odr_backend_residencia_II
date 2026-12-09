// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetCsrfToken } from '@/lib/api/client';

import { CompanyEntry } from './company-entry';
import { CompanySignup } from './company-signup';

const VALID_CNPJ = '11.222.333/0001-81';
const VALID_CPF = '529.982.247-25';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function csrf(token = 'csrf-token-1'): Response {
  return json({ headerName: 'X-CSRF-TOKEN', token });
}

function fillValidSignup(overrides: Partial<Record<string, string>> = {}) {
  const values = {
    slug: 'nova-empresa',
    tradeName: 'Nova Empresa',
    legalName: 'Nova Empresa Comércio Ltda',
    cpfCnpj: VALID_CNPJ,
    adminName: 'Ana Silva',
    adminCpf: VALID_CPF,
    adminPassword: 'uma-senha-longa',
    adminPasswordConfirmation: 'uma-senha-longa',
    ...overrides,
  };
  fireEvent.change(screen.getByLabelText('Endereço da empresa'), {
    target: { value: values.slug },
  });
  fireEvent.change(screen.getByLabelText('Nome fantasia'), {
    target: { value: values.tradeName },
  });
  fireEvent.change(screen.getByLabelText('Razão social'), {
    target: { value: values.legalName },
  });
  fireEvent.change(screen.getByLabelText('CPF ou CNPJ'), {
    target: { value: values.cpfCnpj },
  });
  fireEvent.change(screen.getByLabelText('Nome do administrador'), {
    target: { value: values.adminName },
  });
  fireEvent.change(screen.getByLabelText('CPF do administrador'), {
    target: { value: values.adminCpf },
  });
  fireEvent.change(screen.getByLabelText('Senha do administrador'), {
    target: { value: values.adminPassword },
  });
  fireEvent.change(screen.getByLabelText('Confirme a senha'), {
    target: { value: values.adminPasswordConfirmation },
  });
}

afterEach(() => {
  cleanup();
  resetCsrfToken();
  vi.unstubAllGlobals();
});

describe('CompanySignup', () => {
  it('asks for an administrator password long enough and typed twice the same', () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    render(<CompanySignup onBack={vi.fn()} />);

    fillValidSignup({ adminPassword: 'curta', adminPasswordConfirmation: 'outra' });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    expect(screen.getByText('Use pelo menos 12 caracteres.')).toBeTruthy();
    expect(screen.getByText('As senhas não conferem.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('validates all fields in Portuguese without calling the API', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<CompanySignup onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    expect(screen.getByText('Informe o endereço da empresa.')).toBeTruthy();
    expect(screen.getByText('Informe o nome fantasia.')).toBeTruthy();
    expect(screen.getByText('Informe a razão social.')).toBeTruthy();
    expect(screen.getByText('Informe o CPF ou CNPJ.')).toBeTruthy();
    expect(screen.getByText('Informe o nome do administrador.')).toBeTruthy();
    expect(screen.getByText('Informe o CPF do administrador.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects reserved slugs and invalid CPF/CNPJ documents before submitting', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<CompanySignup onBack={vi.fn()} />);

    fillValidSignup({
      slug: 'admin',
      cpfCnpj: '111.111.111-11',
      adminCpf: '123.456.789-00',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    expect(screen.getByText('Este endereço é reservado. Escolha outro.')).toBeTruthy();
    expect(screen.getByText('Informe um CPF ou CNPJ válido.')).toBeTruthy();
    expect(screen.getByText('Informe um CPF válido.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches CSRF, posts without X-Company even under a company URL, and redirects on 201', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(csrf('tok-signup'))
      .mockResolvedValueOnce(
        json(
          {
            id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
            slug: 'nova-empresa',
            legalName: 'Nova Empresa Comércio Ltda',
            tradeName: 'Nova Empresa',
            cpfCnpj: '11222333000181',
            enabled: true,
            createdAt: '2026-11-25T12:00:00.000Z',
          },
          201,
        ),
      );
    const assign = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('location', { ...window.location, pathname: '/e/ghost/', assign });

    render(<CompanySignup onBack={vi.fn()} />);
    fillValidSignup();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/e/nova-empresa/funcionarios'));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [csrfUrl, csrfInit] = fetchMock.mock.calls[0]!;
    expect(csrfUrl).toBe('/api/auth/csrf');
    expect(new Headers(csrfInit?.headers).has('X-Company')).toBe(false);

    const [postUrl, postInit] = fetchMock.mock.calls[1]!;
    expect(postUrl).toBe('/api/companies');
    expect(postInit?.method).toBe('POST');
    const postHeaders = new Headers(postInit?.headers);
    expect(postHeaders.get('X-CSRF-TOKEN')).toBe('tok-signup');
    expect(postHeaders.has('X-Company')).toBe(false);
    expect(JSON.parse(String(postInit?.body))).toEqual({
      slug: 'nova-empresa',
      legalName: 'Nova Empresa Comércio Ltda',
      tradeName: 'Nova Empresa',
      cpfCnpj: '11222333000181',
      admin: {
        name: 'Ana Silva',
        cpf: '52998224725',
        password: 'uma-senha-longa',
      },
    });
  });

  it('handles 409 slug conflicts cleanly without redirecting', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(
        json({ message: 'A company with this address already exists', fieldErrors: {} }, 409),
      );
    const assign = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('location', { ...window.location, assign });

    render(<CompanySignup onBack={vi.fn()} />);
    fillValidSignup();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    await waitFor(() =>
      expect(
        screen.getAllByText('Já existe uma empresa com este endereço. Escolha outro.').length,
      ).toBeGreaterThanOrEqual(1),
    );
    expect(screen.getByLabelText('Endereço da empresa').getAttribute('aria-invalid')).toBe('true');
    expect(assign).not.toHaveBeenCalled();
  });

  it('displays server 400 fieldErrors on matching fields in Portuguese', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(
        json(
          {
            message: 'Validation failed',
            fieldErrors: {
              slug: 'This address is reserved',
              'admin.cpf': 'Not a valid CPF',
            },
          },
          400,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<CompanySignup onBack={vi.fn()} />);
    fillValidSignup();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar empresa' }));

    await waitFor(() =>
      expect(screen.getByText('Este endereço é reservado. Escolha outro.')).toBeTruthy(),
    );
    expect(screen.getByText('Informe um CPF válido.')).toBeTruthy();
    expect(screen.getByText('Confira os campos destacados e tente novamente.')).toBeTruthy();
  });

  it('links to company signup and offers a return to company access', () => {
    const { rerender } = render(<CompanyEntry />);
    expect(screen.getByRole('link', { name: 'Cadastrar nova empresa' }).getAttribute('href')).toBe(
      '/cadastro-empresa',
    );

    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    rerender(<CompanyEntry signup />);
    expect(screen.getByRole('heading', { name: 'Cadastrar nova empresa' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para acessar empresa' }));
    expect(assign).toHaveBeenCalledWith('/');
  });
});
