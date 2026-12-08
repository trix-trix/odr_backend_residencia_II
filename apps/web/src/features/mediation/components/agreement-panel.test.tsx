// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  AcceptAgreementResponse,
  AccountResponse,
  AgreementResponse,
  AgreementSignatureEvidence,
  NoAgreementResponse,
} from '@residencia/contracts';

import {
  answerAgreement,
  createAgreement,
  createExternalEnvelope,
  getSignatureProviderStatus,
  listTicketAgreements,
  recordNoAgreement,
  uploadSignedAgreementDocument,
} from '@/features/mediation/api';

import { AgreementPanel } from './agreement-panel';

vi.mock('@/features/mediation/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/mediation/api')>()),
  listTicketAgreements: vi.fn(),
  createAgreement: vi.fn(),
  answerAgreement: vi.fn(),
  recordNoAgreement: vi.fn(),
  getSignatureProviderStatus: vi.fn(),
  createExternalEnvelope: vi.fn(),
  uploadSignedAgreementDocument: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const AGREEMENT_ID = 'b2c3d4e5-0000-4000-8000-000000000002';
const TERMS_HASH = 'a'.repeat(64);
const SIG_HASH = 'b'.repeat(64);

const consumidor: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

const equipe: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'SECTOR',
  role: {
    id: '0d6e2f1a-3b4c-4d5e-8f70-1a2b3c4d5e6f',
    code: 'MEDIATOR',
    name: 'Mediadora',
    scope: 'SECTOR',
    permissions: ['MEDIATION_FORMALIZE'],
  },
  permissions: ['MEDIATION_FORMALIZE'],
};

const companySignature: AgreementSignatureEvidence = {
  method: 'INTERNAL',
  signerName: 'Marina Lopes',
  signerIdentifier: '***.456.789-**',
  ipAddress: '127.0.0.1',
  userAgent: 'TestBrowser',
  signatureHash: SIG_HASH,
  provider: 'INTERNAL',
  externalSignatureId: null,
  signedAt: new Date(2026, 9, 6, 10, 0).toISOString(),
  signedDocument: null,
};

const exemplo: AgreementResponse = {
  id: AGREEMENT_ID,
  ticketId: TICKET_ID,
  mediationId: null,
  terms: 'A empresa devolve o valor em 5 dias.',
  termsHash: TERMS_HASH,
  status: 'PENDING',
  acceptanceDeadlineAt: new Date(2026, 9, 20, 23, 59).toISOString(),
  acceptances: [
    {
      party: 'COMPANY',
      accepted: true,
      acceptedAt: new Date(2026, 9, 6, 10, 0).toISOString(),
      signature: companySignature,
    },
    { party: 'CONSUMER', accepted: null, acceptedAt: null, signature: null },
  ],
  createdAt: new Date(2026, 9, 6, 9, 0).toISOString(),
  effectiveAt: null,
  signatureProvider: 'INTERNAL',
  externalEnvelopeId: null,
  externalSigningUrl: null,
  externalStatus: 'NONE',
};

function acordo(overrides: Partial<AgreementResponse> = {}): AgreementResponse {
  return { ...exemplo, ...overrides };
}

const resposta: AcceptAgreementResponse = {
  agreementId: AGREEMENT_ID,
  party: 'CONSUMER',
  accepted: true,
  acceptedAt: new Date(2026, 9, 7, 8, 0).toISOString(),
  agreementStatus: 'EFFECTIVE',
  pendingParties: [],
  signature: {
    method: 'INTERNAL',
    signerName: 'Ana Souza',
    signerIdentifier: '***.111.222-**',
    ipAddress: '127.0.0.1',
    userAgent: 'TestBrowser',
    signatureHash: SIG_HASH,
    provider: 'INTERNAL',
    externalSignatureId: null,
    signedAt: new Date(2026, 9, 7, 8, 0).toISOString(),
    signedDocument: null,
  },
};

const listar = vi.mocked(listTicketAgreements);
const criar = vi.mocked(createAgreement);
const responder = vi.mocked(answerAgreement);
const registrarSemAcordo = vi.mocked(recordNoAgreement);
const statusProvedor = vi.mocked(getSignatureProviderStatus);
const criarEnvelope = vi.mocked(createExternalEnvelope);
const enviarPdfAssinado = vi.mocked(uploadSignedAgreementDocument);

/** Today or later, as `AAAA-MM-DD` in local time: what `<input type="date">` holds. */
function diaLocal(date: Date): string {
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mes}-${dia}`;
}

function emDias(dias: number): Date {
  const data = new Date();
  data.setDate(data.getDate() + dias);
  return data;
}

function renderPanel(account: AccountResponse) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AgreementPanel ticketId={TICKET_ID} account={account} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  listar.mockResolvedValue([]);
  statusProvedor.mockResolvedValue({ provider: 'INTERNAL', externalEnabled: false });
});

afterEach(() => {
  cleanup();
});

describe('AgreementPanel', () => {
  it('renders nothing for a consumer when the ticket has no agreements', async () => {
    const { container } = renderPanel(consumidor);

    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
    expect(container.innerHTML).toBe('');
  });

  it('shows the situation, deadline, terms, PDF link, and signature audit trail', async () => {
    listar.mockResolvedValue([acordo()]);
    renderPanel(consumidor);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Acordo e Assinaturas' }),
    ).toBeTruthy();
    expect(screen.getByText('Aguardando assinaturas')).toBeTruthy();
    expect(screen.getByText(/^Prazo para assinatura: 20\/10\/2026 23:59/)).toBeTruthy();
    expect(screen.getByText('A empresa devolve o valor em 5 dias.')).toBeTruthy();
    expect(screen.getByText('Consumidor: Aguardando assinatura')).toBeTruthy();
    expect(screen.getByText('Empresa: Assinou')).toBeTruthy();
    expect(screen.getByText(/Signatário: Marina Lopes/)).toBeTruthy();
    const pdfLink = screen.getByRole('link', { name: /Baixar Termo em PDF/ });
    expect(pdfLink.getAttribute('href')).toContain(`/api/agreements/${AGREEMENT_ID}/pdf`);
  });

  it('signs the agreement via the electronic signature modal with name, document, and consent', async () => {
    listar.mockResolvedValue([acordo()]);
    responder.mockResolvedValue(resposta);
    const user = userEvent.setup();
    renderPanel(consumidor);

    await user.click(await screen.findByRole('button', { name: 'Assinar acordo' }));
    await user.type(screen.getByLabelText('CPF ou CNPJ (opcional)'), '123.456.789-00');
    await user.click(
      screen.getByRole('checkbox', {
        name: /Declaro que li e concordo integralmente com os termos/,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar assinatura' }));

    await waitFor(() => expect(responder).toHaveBeenCalledTimes(1));
    expect(responder.mock.calls[0]).toEqual([
      AGREEMENT_ID,
      {
        accepted: true,
        termsHash: TERMS_HASH,
        signerName: 'Ana Souza',
        signerDocument: '123.456.789-00',
        consentConfirmed: true,
      },
    ]);
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Sua resposta foi registrada.');
  });

  it('lets staff explicitly sign on behalf of the company when COMPANY acceptance is pending', async () => {
    listar.mockResolvedValue([
      acordo({
        acceptances: [
          { party: 'COMPANY', accepted: null, acceptedAt: null, signature: null },
          { party: 'CONSUMER', accepted: null, acceptedAt: null, signature: null },
        ],
      }),
    ]);
    responder.mockResolvedValue({
      ...resposta,
      party: 'COMPANY',
      agreementStatus: 'PENDING',
      pendingParties: ['CONSUMER'],
    });
    const user = userEvent.setup();
    renderPanel(equipe);

    await user.click(await screen.findByRole('button', { name: 'Assinar acordo' }));
    await user.click(
      screen.getByRole('checkbox', {
        name: /Declaro que li e concordo integralmente com os termos/,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar assinatura' }));

    await waitFor(() => expect(responder).toHaveBeenCalledTimes(1));
    expect(responder.mock.calls[0]?.[1]).toMatchObject({
      accepted: true,
      termsHash: TERMS_HASH,
      signerName: 'Marina Lopes',
      consentConfirmed: true,
    });
  });

  it('allows staff to dispatch an external signature envelope when an external provider is enabled', async () => {
    statusProvedor.mockResolvedValue({ provider: 'CLICKSIGN', externalEnabled: true });
    listar.mockResolvedValue([acordo({ signatureProvider: 'CLICKSIGN' })]);
    criarEnvelope.mockResolvedValue({
      agreementId: AGREEMENT_ID,
      provider: 'CLICKSIGN',
      externalEnvelopeId: 'clicksign-123',
      externalSigningUrl: 'https://app.clicksign.com/sign/clicksign-123',
      externalStatus: 'PENDING',
    });
    const user = userEvent.setup();
    renderPanel(equipe);

    await user.click(
      await screen.findByRole('button', { name: /Enviar para assinatura externa/ }),
    );

    await waitFor(() => expect(criarEnvelope).toHaveBeenCalledWith(AGREEMENT_ID));
  });

  it('sends a refusal when the consumer confirms it', async () => {
    listar.mockResolvedValue([acordo()]);
    responder.mockResolvedValue({ ...resposta, accepted: false, signature: null });
    const user = userEvent.setup();
    renderPanel(consumidor);

    await user.click(await screen.findByRole('button', { name: 'Recusar acordo' }));
    await user.click(screen.getByRole('button', { name: 'Sim' }));

    await waitFor(() => expect(responder).toHaveBeenCalledTimes(1));
    expect(responder.mock.calls[0]).toEqual([
      AGREEMENT_ID,
      { accepted: false, termsHash: TERMS_HASH },
    ]);
  });

  it('sends nothing when the consumer cancels the signature modal', async () => {
    listar.mockResolvedValue([acordo()]);
    const user = userEvent.setup();
    renderPanel(consumidor);

    await user.click(await screen.findByRole('button', { name: 'Assinar acordo' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByRole('button', { name: 'Assinar acordo' })).toBeTruthy();
    expect(responder).not.toHaveBeenCalled();
  });

  it('hides the answer buttons once the consumer has already answered', async () => {
    listar.mockResolvedValue([
      acordo({
        acceptances: [
          {
            party: 'COMPANY',
            accepted: true,
            acceptedAt: new Date(2026, 9, 6).toISOString(),
            signature: companySignature,
          },
          {
            party: 'CONSUMER',
            accepted: true,
            acceptedAt: new Date(2026, 9, 7).toISOString(),
            signature: resposta.signature,
          },
        ],
      }),
    ]);
    renderPanel(consumidor);

    expect(await screen.findByText('Consumidor: Assinou')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Assinar acordo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recusar acordo' })).toBeNull();
  });

  it('hides the answer buttons on an effective agreement', async () => {
    listar.mockResolvedValue([
      acordo({
        status: 'EFFECTIVE',
        effectiveAt: new Date(2026, 9, 7, 9, 0).toISOString(),
        acceptances: [
          {
            party: 'COMPANY',
            accepted: true,
            acceptedAt: new Date(2026, 9, 6).toISOString(),
            signature: companySignature,
          },
          { party: 'CONSUMER', accepted: null, acceptedAt: null, signature: null },
        ],
      }),
    ]);
    renderPanel(consumidor);

    expect(await screen.findByText('Em vigor')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Assinar acordo' })).toBeNull();
  });

  it('shows the consumer the error when the answer fails', async () => {
    listar.mockResolvedValue([acordo()]);
    responder.mockRejectedValue(new Error('rede'));
    const user = userEvent.setup();
    renderPanel(consumidor);

    await user.click(await screen.findByRole('button', { name: 'Recusar acordo' }));
    await user.click(screen.getByRole('button', { name: 'Sim' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não foi possível registrar sua resposta ao acordo. Tente de novo.',
    );
  });

  it('shows terms containing markup as literal text', async () => {
    listar.mockResolvedValue([acordo({ terms: '<b>x</b>' })]);
    renderPanel(consumidor);

    expect(await screen.findByText('<b>x</b>')).toBeTruthy();
    expect(document.querySelector('b')).toBeNull();
  });

  it('gives staff with MEDIATION_FORMALIZE both forms even when there are no agreements', async () => {
    renderPanel(equipe);

    expect(await screen.findByLabelText('Termos do acordo')).toBeTruthy();
    expect(screen.getByLabelText('Aceitar até')).toBeTruthy();
    expect(screen.getByLabelText('Motivo')).toBeTruthy();
  });

  it('does not send an agreement without terms and says what is missing', async () => {
    const user = userEvent.setup();
    renderPanel(equipe);

    fireEvent.change(await screen.findByLabelText('Aceitar até'), {
      target: { value: diaLocal(emDias(10)) },
    });
    await user.click(screen.getByRole('button', { name: 'Registrar acordo' }));

    const terms = screen.getByLabelText('Termos do acordo');
    expect(terms.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Preencha este campo.');
    expect(criar).not.toHaveBeenCalled();
  });

  it('refuses a deadline before today', async () => {
    const user = userEvent.setup();
    renderPanel(equipe);

    await user.type(await screen.findByLabelText('Termos do acordo'), 'Devolução integral.');
    fireEvent.change(screen.getByLabelText('Aceitar até'), { target: { value: '2020-01-01' } });
    await user.click(screen.getByRole('button', { name: 'Registrar acordo' }));

    expect(screen.getByText('Escolha uma data de hoje em diante.')).toBeTruthy();
    expect(screen.getByLabelText('Aceitar até').getAttribute('aria-invalid')).toBe('true');
    expect(criar).not.toHaveBeenCalled();
  });

  it('registers an agreement whose deadline is the end of the chosen local day', async () => {
    criar.mockResolvedValue(acordo({ acceptances: [] }));
    const user = userEvent.setup();
    renderPanel(equipe);

    const escolhido = emDias(10);
    await user.type(await screen.findByLabelText('Termos do acordo'), '  Devolução em 5 dias.  ');
    fireEvent.change(screen.getByLabelText('Aceitar até'), {
      target: { value: diaLocal(escolhido) },
    });
    await user.click(screen.getByRole('button', { name: 'Registrar acordo' }));

    await waitFor(() => expect(criar).toHaveBeenCalledTimes(1));
    const [ticketId, corpo] = criar.mock.calls[0] ?? [];
    expect(ticketId).toBe(TICKET_ID);
    expect(corpo?.terms).toBe('Devolução em 5 dias.');
    const fim = new Date(corpo?.acceptanceDeadlineAt ?? '');
    expect(fim.getHours()).toBe(23);
    expect(fim.getMinutes()).toBe(59);
    expect(fim.getSeconds()).toBe(59);

    expect(await screen.findByText(/Acordo registrado\./)).toBeTruthy();
    expect((screen.getByLabelText('Termos do acordo') as HTMLTextAreaElement).value).toBe('');
  });

  it('records the reason for having no agreement after confirmation', async () => {
    const registro: NoAgreementResponse = {
      ticketId: TICKET_ID,
      reason: 'DEADLINE_EXPIRED',
      isAutomatic: false,
      registeredAt: new Date(2026, 9, 21, 9, 0).toISOString(),
    };
    registrarSemAcordo.mockResolvedValue(registro);
    const user = userEvent.setup();
    renderPanel(equipe);

    const botao = (await screen.findByRole('button', {
      name: 'Registrar ausência de acordo',
    })) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);

    await user.selectOptions(screen.getByLabelText('Motivo'), 'DEADLINE_EXPIRED');
    await user.click(screen.getByRole('button', { name: 'Registrar ausência de acordo' }));
    await user.click(screen.getByRole('button', { name: 'Sim' }));

    await waitFor(() => expect(registrarSemAcordo).toHaveBeenCalledTimes(1));
    expect(registrarSemAcordo.mock.calls[0]).toEqual([TICKET_ID, { reason: 'DEADLINE_EXPIRED' }]);
    expect(await screen.findByText('Ausência de acordo registrada.')).toBeTruthy();
  });

  it('shows the error when registering an agreement fails', async () => {
    criar.mockRejectedValue(new Error('rede'));
    const user = userEvent.setup();
    renderPanel(equipe);

    await user.type(await screen.findByLabelText('Termos do acordo'), 'Devolução integral.');
    fireEvent.change(screen.getByLabelText('Aceitar até'), {
      target: { value: diaLocal(emDias(10)) },
    });
    await user.click(screen.getByRole('button', { name: 'Registrar acordo' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não foi possível propor o acordo. Os dados continuam aqui; tente de novo.',
    );
  });

  it('allows signing via Gov.br / PAdES signed PDF upload and displays signed document evidence', async () => {
    const docId = 'c3d4e5f6-0000-4000-8000-000000000099';
    const pdfHash = 'c'.repeat(64);
    listar.mockResolvedValue([acordo()]);
    enviarPdfAssinado.mockResolvedValue({
      ...resposta,
      signature: {
        ...resposta.signature!,
        method: 'EXTERNAL_PDF',
        provider: 'GOVBR',
        signedDocument: {
          id: docId,
          filename: 'acordo-assinado.pdf',
          sizeBytes: 2048,
          sha256: pdfHash,
          signerCommonName: 'Ana Souza',
          issuerCommonName: 'AC Gov.br',
          certificateSerial: '01AB',
          certificateSigningTime: new Date(2026, 9, 7, 7, 55).toISOString(),
          digestAlgorithm: 'SHA-256',
          verifiedAt: new Date(2026, 9, 7, 8, 0).toISOString(),
        },
      },
    });
    const user = userEvent.setup();
    renderPanel(consumidor);

    await user.click(await screen.findByRole('button', { name: 'Assinar acordo' }));
    await user.click(screen.getByRole('button', { name: /Gov\.br \/ Certificado/ }));

    expect(screen.getByRole('link', { name: /Abrir Assinador Gov\.br/ }).getAttribute('href')).toBe(
      'https://assinador.iti.br',
    );

    const file = new File(['%PDF-1.4 signed'], 'acordo-assinado.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText(/Envie o PDF assinado digitalmente/), file);
    await user.click(
      screen.getByRole('checkbox', {
        name: /Declaro que li e concordo integralmente com os termos/,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Enviar PDF assinado' }));

    await waitFor(() => expect(enviarPdfAssinado).toHaveBeenCalledTimes(1));
    expect(enviarPdfAssinado.mock.calls[0]?.[0]).toBe(AGREEMENT_ID);
    expect(enviarPdfAssinado.mock.calls[0]?.[1]).toBe(file);
    expect(enviarPdfAssinado.mock.calls[0]?.[2]).toMatchObject({
      termsHash: TERMS_HASH,
      consentConfirmed: true,
    });
  });

  it('renders PAdES certificate metadata and download/ITI links for signed PDF acceptances', async () => {
    const docId = 'c3d4e5f6-0000-4000-8000-000000000099';
    const pdfHash = 'd'.repeat(64);
    listar.mockResolvedValue([
      acordo({
        status: 'EFFECTIVE',
        effectiveAt: new Date(2026, 9, 7, 8, 0).toISOString(),
        acceptances: [
          {
            party: 'COMPANY',
            accepted: true,
            acceptedAt: new Date(2026, 9, 6, 10, 0).toISOString(),
            signature: companySignature,
          },
          {
            party: 'CONSUMER',
            accepted: true,
            acceptedAt: new Date(2026, 9, 7, 8, 0).toISOString(),
            signature: {
              ...resposta.signature!,
              method: 'EXTERNAL_PDF',
              provider: 'GOVBR',
              signedDocument: {
                id: docId,
                filename: 'acordo-govbr.pdf',
                sizeBytes: 4096,
                sha256: pdfHash,
                signerCommonName: 'Ana Souza',
                issuerCommonName: 'AC Gov.br',
                certificateSerial: '99FF',
                certificateSigningTime: new Date(2026, 9, 7, 7, 55).toISOString(),
                digestAlgorithm: 'SHA-256',
                verifiedAt: new Date(2026, 9, 7, 8, 0).toISOString(),
              },
            },
          },
        ],
      }),
    ]);
    renderPanel(consumidor);

    expect(await screen.findByText('PDF Assinado (PAdES / SHA-256)')).toBeTruthy();
    expect(screen.getByText('Emissor: AC Gov.br')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Baixar PDF assinado/ }).getAttribute('href')).toContain(
      `/api/agreements/${AGREEMENT_ID}/signed-documents/${docId}/content`,
    );
    expect(screen.getByRole('link', { name: /Validar no ITI/ }).getAttribute('href')).toBe(
      'https://validar.iti.gov.br',
    );
  });
});
