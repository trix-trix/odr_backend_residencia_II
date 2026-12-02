// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { AttachmentResponse, TicketResponse } from '@residencia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAiStatus, requestComplaintAssist } from '@/features/ai/api';
import { listCategories } from '@/features/catalog/api';
import { uploadTicketAttachment } from '@/features/attachments/api';
import { createTicket } from '@/features/tickets/api';
import { ApiRequestError } from '@/lib/api/client';

import { RegistrationWizard } from './registration-wizard';

vi.mock('@/features/tickets/api', () => ({
  createTicket: vi.fn(),
  listTickets: vi.fn(),
  getTicket: vi.fn(),
  getTicketByTrackingCode: vi.fn(),
  listTicketEvents: vi.fn(),
  getDraft: vi.fn(),
  saveDraft: vi.fn(),
  discardDraft: vi.fn(),
}));

vi.mock('@/features/catalog/api', () => ({
  listCategories: vi.fn(),
  listAllCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  listSectors: vi.fn(),
  createSector: vi.fn(),
  updateSector: vi.fn(),
}));

vi.mock('@/features/ai/api', () => ({
  getAiStatus: vi.fn(),
  requestComplaintAssist: vi.fn(),
  requestTicketSummary: vi.fn(),
  requestReplyDraft: vi.fn(),
}));

vi.mock('@/features/attachments/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/api')>()),
  uploadTicketAttachment: vi.fn(),
}));

const CATEGORY_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';
const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const TRACKING_CODE = 'K7QM-4TXP-92HD';
const PROBLEM = 'Fui cobrado duas vezes pela mesma compra.';
const NOTICE = 'Guarde este código para identificar o caso.';

const TICKET: TicketResponse = {
  id: TICKET_ID,
  trackingCode: TRACKING_CODE,
  type: 'RECLAMACAO',
  status: 'SUBMITTED',
  priority: null,
  problem: PROBLEM,
  categoryId: CATEGORY_ID,
  categoryName: 'Cobrança indevida',
  sectorId: null,
  assigneeId: null,
  createdAt: '2026-10-05T14:30:00.000Z',
  updatedAt: '2026-10-05T14:30:00.000Z',
  firstResponseDueAt: '2026-10-15T14:30:00.000Z',
  firstRespondedAt: null,
  consumerReplyDueAt: null,
  slaStatus: 'ON_TRACK',
  details: null,
  incidentDate: null,
  involved: null,
  proposedSolution: null,
  resolutionPath: null,
  resolution: null,
  resolvedAt: null,
  closedAt: null,
  sectorName: null,
  assignee: null,
};

const CATEGORIES = [
  {
    id: CATEGORY_ID,
    name: 'Cobrança indevida',
    description: null,
    defaultSectorId: null,
    defaultPriority: null,
    enabled: true,
    version: 0,
  },
];

const photo = new File(['x'], 'foto.png', { type: 'image/png' });

const createTicketMock = vi.mocked(createTicket);
const listCategoriesMock = vi.mocked(listCategories);
const uploadMock = vi.mocked(uploadTicketAttachment);

beforeEach(() => {
  vi.resetAllMocks();
  listCategoriesMock.mockResolvedValue(CATEGORIES);
  createTicketMock.mockResolvedValue({
    ticket: TICKET,
    trackingCode: TRACKING_CODE,
    trackingCodeNotice: NOTICE,
  });
  uploadMock.mockResolvedValue({} as AttachmentResponse);
  vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
});

afterEach(cleanup);

function renderWizard(overrides: { anonymous?: boolean } = {}) {
  const props = {
    anonymous: false,
    onCancel: vi.fn(),
    onViewTicket: vi.fn(),
    ...overrides,
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RegistrationWizard {...props} />
    </QueryClientProvider>,
  );
  return props;
}

const continueButton = () => screen.getByRole('button', { name: 'Continuar' });
const submitButton = () => screen.getByRole('button', { name: 'Enviar reclamação' });

/** Types the problem, moves on, and picks the category: the wizard sits on the details step. */
async function fillProblemAndCategory(user: UserEvent) {
  await user.type(screen.getByLabelText('Descreva o problema'), PROBLEM);
  await user.click(continueButton());
  await user.click(await screen.findByRole('radio', { name: /Cobrança indevida/ }));
}

async function fillUntilReview(user: UserEvent) {
  await fillProblemAndCategory(user);
  for (let i = 0; i < 3; i++) {
    await user.click(continueButton());
  }
  await screen.findByRole('button', { name: 'Enviar reclamação' });
}

function currentStepText(): string | null | undefined {
  return document.querySelector('[aria-current="step"]')?.textContent;
}

describe('RegistrationWizard', () => {
  it('starts on the problem step, marked as the current one', () => {
    renderWizard();

    expect(screen.getByRole('heading', { level: 1, name: 'Nova reclamação' })).toBeTruthy();
    expect(currentStepText()).toBe('1. Informar problema');
    expect(screen.getByText('Etapa 1 de 5')).toBeTruthy();
    expect(screen.getByLabelText('Descreva o problema')).toBeTruthy();
  });

  it('moves focus to the first invalid field when "Continuar" is refused', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.click(continueButton());

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText('Descreva o problema')),
    );
  });

  it('moves focus to the first category option when none is chosen', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.type(screen.getByLabelText('Descreva o problema'), PROBLEM);
    await user.click(continueButton());
    await screen.findByRole('radio', { name: /Cobrança indevida/ });
    expect(screen.getByText('Etapa 2 de 5')).toBeTruthy();

    await user.click(continueButton());

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Cobrança indevida/ })),
    );
  });

  it('does not advance past an empty problem and says why', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.click(continueButton());

    expect(await screen.findByText('Preencha este campo.')).toBeTruthy();
    expect(screen.getByLabelText('Descreva o problema')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Cobrança indevida/ })).toBeNull();
    expect(currentStepText()).toBe('1. Informar problema');
  });

  it('disables "Voltar" on the first step and goes back a step without losing the answers', async () => {
    const user = userEvent.setup();
    renderWizard();
    const back = screen.getByRole('button', { name: 'Voltar' }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);

    await fillProblemAndCategory(user);
    await user.click(continueButton());
    expect(currentStepText()).toBe('3. Adicionar detalhes');

    const backAgain = screen.getByRole('button', { name: 'Voltar' }) as HTMLButtonElement;
    expect(backAgain.disabled).toBe(false);
    await user.click(backAgain);

    expect(currentStepText()).toBe('2. Selecionar categoria');
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(currentStepText()).toBe('1. Informar problema');
    expect(screen.getByLabelText('Descreva o problema')).toHaveProperty('value', PROBLEM);
  });

  it('submits the answers, then shows the tracking code', async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillUntilReview(user);

    await user.click(submitButton());

    expect(await screen.findByRole('heading', { name: 'Reclamação registrada' })).toBeTruthy();
    expect(createTicketMock).toHaveBeenCalledTimes(1);
    // The mutation also receives its context as a second argument, so only the first is compared.
    expect(createTicketMock.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ type: 'RECLAMACAO', categoryId: CATEGORY_ID, problem: PROBLEM }),
    );
    expect(screen.getByTestId('tracking-code').textContent).toBe(TRACKING_CODE);
    expect(screen.getByText(NOTICE)).toBeTruthy();
  });

  it('lets the consumer choose Denúncia, displays it in review, and submits type DENUNCIA', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.click(screen.getByRole('radio', { name: /Denúncia/ }));
    await fillUntilReview(user);

    expect(screen.getByText('Denúncia')).toBeTruthy();

    await user.click(submitButton());

    await screen.findByRole('heading', { name: 'Reclamação registrada' });
    expect(createTicketMock).toHaveBeenCalledTimes(1);
    expect(createTicketMock.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ type: 'DENUNCIA', categoryId: CATEGORY_ID, problem: PROBLEM }),
    );
  });

  it('shows a service error in an alert and stays on the review step', async () => {
    const user = userEvent.setup();
    createTicketMock.mockRejectedValue(new ApiRequestError(503, null, 'x'));
    renderWizard();
    await fillUntilReview(user);

    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );
    expect(screen.getByRole('button', { name: 'Enviar reclamação' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Reclamação registrada' })).toBeNull();
  });

  it('sends the chosen file for the new chamado after the registration', async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillProblemAndCategory(user);
    await user.click(continueButton());
    await user.click(continueButton());

    await user.upload(screen.getByLabelText('Escolher arquivos'), photo);
    await user.click(continueButton());
    await user.click(submitButton());

    await screen.findByText('Enviado');
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(uploadMock).toHaveBeenCalledWith(TICKET_ID, photo);
    expect(screen.getByRole('heading', { name: 'Reclamação registrada' })).toBeTruthy();
  });

  it('keeps the registration when an attachment fails and says which ones to resend', async () => {
    const user = userEvent.setup();
    uploadMock.mockRejectedValue(new Error('rede'));
    renderWizard();
    await fillProblemAndCategory(user);
    await user.click(continueButton());
    await user.click(continueButton());
    await user.upload(screen.getByLabelText('Escolher arquivos'), photo);
    await user.click(continueButton());
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText(
        'Sua reclamação foi registrada, mas alguns anexos não foram enviados. Você pode reenviá-los.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Reclamação registrada' })).toBeTruthy();
    expect(screen.getByTestId('tracking-code').textContent).toBe(TRACKING_CODE);
  });

  it('asks for confirmation before cancelling, and keeps editing on request', async () => {
    const user = userEvent.setup();
    const props = renderWizard();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('dialog', { name: 'Cancelar o registro?' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Continuar editando' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it('cancels the registration when confirmed, with the anonymous warning', async () => {
    const user = userEvent.setup();
    const props = renderWizard({ anonymous: true });

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(
      await screen.findByText(
        'Como você está sem login, o que você escreveu será descartado e não poderá ser recuperado.',
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cancelar registro' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('opens the new chamado from the success screen', async () => {
    const user = userEvent.setup();
    const props = renderWizard();
    await fillUntilReview(user);
    await user.click(submitButton());

    await user.click(await screen.findByRole('button', { name: 'Ver minha reclamação' }));

    expect(props.onViewTicket).toHaveBeenCalledWith(TICKET_ID);
  });

  it('starts a clean registration from "Registrar outra reclamação"', async () => {
    const user = userEvent.setup();
    renderWizard();
    await fillUntilReview(user);
    await user.click(submitButton());
    await user.click(await screen.findByRole('button', { name: 'Registrar outra reclamação' }));

    const problem = await screen.findByLabelText('Descreva o problema');
    expect(problem).toHaveProperty('value', '');
    expect(currentStepText()).toBe('1. Informar problema');
    expect(screen.queryByText('Reclamação registrada')).toBeNull();
  });

  describe('with AI assistance on', () => {
    beforeEach(() => {
      vi.mocked(getAiStatus).mockResolvedValue({ enabled: true, provider: 'mock' });
      vi.mocked(requestComplaintAssist).mockResolvedValue({
        improvedProblem: 'Fui cobrado duas vezes pela mesma compra em agosto.',
        improvedRequest: null,
        suggestedCategoryId: CATEGORY_ID,
        suggestedCategoryName: 'Cobrança indevida',
        suggestedTicketType: 'DENUNCIA',
        moderation: { status: 'NONE', warnings: [] },
        notes: [],
      });
    });

    it('fills the form only with what the consumer applies, and files it', async () => {
      const user = userEvent.setup();
      renderWizard();
      await user.type(screen.getByLabelText('Descreva o problema'), PROBLEM);
      await user.click(await screen.findByRole('button', { name: 'Revisar com IA' }));
      await screen.findByText('Fui cobrado duas vezes pela mesma compra em agosto.');
      expect(screen.getByLabelText('Descreva o problema')).toHaveProperty('value', PROBLEM);

      await user.click(screen.getByRole('button', { name: 'Aplicar sugestão' }));
      expect(screen.getByLabelText('Descreva o problema')).toHaveProperty(
        'value',
        'Fui cobrado duas vezes pela mesma compra em agosto.',
      );
      await user.click(screen.getByRole('button', { name: 'Usar categoria e tipo sugeridos' }));

      await user.click(continueButton());
      const radio = await screen.findByRole('radio', { name: /Cobrança indevida/ });
      expect(radio).toHaveProperty('checked', true);
      for (let i = 0; i < 3; i++) {
        await user.click(continueButton());
      }
      await user.click(submitButton());

      await waitFor(() =>
        expect(createTicketMock).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'DENUNCIA',
            categoryId: CATEGORY_ID,
            problem: 'Fui cobrado duas vezes pela mesma compra em agosto.',
          }),
          expect.any(String),
        ),
      );
    });

    it('keeps the opt-out when the consumer comes back to the first step', async () => {
      const user = userEvent.setup();
      renderWizard();
      await user.click(
        await screen.findByRole('checkbox', {
          name: 'Não quero usar o assistente de IA neste registro',
        }),
      );
      expect(screen.queryByRole('button', { name: 'Revisar com IA' })).toBeNull();

      await user.type(screen.getByLabelText('Descreva o problema'), PROBLEM);
      await user.click(continueButton());
      await screen.findByRole('radio', { name: /Cobrança indevida/ });
      await user.click(screen.getByRole('button', { name: 'Voltar' }));

      await screen.findByLabelText('Descreva o problema');
      expect(screen.queryByRole('button', { name: 'Revisar com IA' })).toBeNull();
      expect(requestComplaintAssist).not.toHaveBeenCalled();
    });

    it('blocks continuing on offensive language, triggers AI review, and unlocks after applying clean suggestion', async () => {
      const user = userEvent.setup();
      vi.mocked(requestComplaintAssist).mockResolvedValue({
        improvedProblem: 'A empresa me cobrou duas vezes pela mesma compra.',
        improvedRequest: null,
        suggestedCategoryId: CATEGORY_ID,
        suggestedCategoryName: 'Cobrança indevida',
        suggestedTicketType: 'RECLAMACAO',
        moderation: {
          status: 'CAUTION',
          warnings: [
            'O texto contém palavras ofensivas. Uma linguagem respeitosa ajuda a resolver o caso mais rápido.',
          ],
        },
        notes: [],
      });
      renderWizard();

      await user.type(
        screen.getByLabelText('Descreva o problema'),
        'Essa empresa idiota me cobrou duas vezes pela mesma compra.',
      );
      await user.click(continueButton());

      // Stays on step 1 and auto-triggers AI review.
      expect(currentStepText()).toBe('1. Informar problema');
      await waitFor(() => expect(requestComplaintAssist).toHaveBeenCalledTimes(1));
      expect(
        await screen.findByText('A empresa me cobrou duas vezes pela mesma compra.'),
      ).toBeTruthy();

      // Applying the clean suggestion lets the consumer advance.
      await user.click(screen.getByRole('button', { name: 'Aplicar sugestão' }));
      await user.click(continueButton());
      await screen.findByRole('radio', { name: /Cobrança indevida/ });
      expect(currentStepText()).toBe('2. Selecionar categoria');
    });

    it('unlocks continuing after manually removing offensive words even without applying AI', async () => {
      const user = userEvent.setup();
      vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
      renderWizard();

      const input = screen.getByLabelText('Descreva o problema');
      await user.type(input, 'Vocês são uns babacas, cobraram errado.');
      await user.click(continueButton());
      expect(currentStepText()).toBe('1. Informar problema');

      await user.clear(input);
      await user.type(input, 'Fui cobrado errado na última fatura.');
      await user.click(continueButton());
      await screen.findByRole('radio', { name: /Cobrança indevida/ });
      expect(currentStepText()).toBe('2. Selecionar categoria');
    });
  });
});
