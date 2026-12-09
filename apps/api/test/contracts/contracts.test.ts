import { describe, expect, it } from 'vitest';

import {
  AcceptAgreementRequest,
  ApiError,
  CreateEmployeeRequest,
  CreateSurveyQuestion,
  CreateTicketRequest,
  DraftResponse,
  SaveDraftRequest,
  NotificationQuery,
  OriginalAccessRequest,
  PageQuery,
  RefuseMediationRequest,
  ReopenTicketRequest,
  SendMessageRequest,
  SlaStatus,
  SuggestionDecisionRequest,
  SurveyAnswerItem,
  UpdateTicketRequest,
  UpgradeAnonymousRequest,
} from '@residencia/contracts';

const ROLE_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

describe('ApiError', () => {
  it('accepts a message with field errors', () => {
    expect(ApiError.safeParse({ message: 'x', fieldErrors: {} }).success).toBe(true);
  });

  it('accepts a known error code', () => {
    const value = { message: 'x', fieldErrors: {}, code: 'INVALID_REQUEST' };
    expect(ApiError.safeParse(value).success).toBe(true);
  });

  it('rejects an unknown error code', () => {
    const value = { message: 'x', fieldErrors: {}, code: 'NOT_A_CODE' };
    expect(ApiError.safeParse(value).success).toBe(false);
  });
});

describe('PageQuery', () => {
  it('coerces numeric strings', () => {
    const result = PageQuery.parse({ page: '2', pageSize: '10' });
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(10);
  });

  it('defaults to page 1 and page size 20', () => {
    const result = PageQuery.parse({});
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(20);
  });

  it('rejects a page size above 100', () => {
    expect(PageQuery.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('rejects page 0', () => {
    expect(PageQuery.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('CreateTicketRequest', () => {
  const valid = {
    type: 'RECLAMACAO',
    categoryId: '6f1c1a54-5c1e-4c53-9d0a-0d6f7f3c2b11',
    problem: 'Cobrança duplicada',
  };

  it('accepts a complaint with a category and a problem', () => {
    expect(CreateTicketRequest.safeParse(valid).success).toBe(true);
  });

  it('requires a category', () => {
    expect(CreateTicketRequest.safeParse({ ...valid, categoryId: undefined }).success).toBe(false);
  });

  it('rejects an incident date PostgreSQL cannot store', () => {
    expect(CreateTicketRequest.safeParse({ ...valid, incidentDate: '0000-01-01' }).success).toBe(
      false,
    );
    expect(CreateTicketRequest.safeParse({ ...valid, incidentDate: '2026-02-28' }).success).toBe(
      true,
    );
  });

  it('rejects an empty problem', () => {
    expect(CreateTicketRequest.safeParse({ ...valid, problem: '' }).success).toBe(false);
  });

  it('rejects a problem of 256 characters', () => {
    const problem = 'a'.repeat(256);
    expect(CreateTicketRequest.safeParse({ ...valid, problem }).success).toBe(false);
  });

  it('rejects an unknown ticket type', () => {
    expect(CreateTicketRequest.safeParse({ ...valid, type: 'OUTRO' }).success).toBe(false);
  });
});

describe('drafts', () => {
  it('may lack a category, which only submitting requires', () => {
    expect(SaveDraftRequest.safeParse({ data: { problem: 'x' } }).success).toBe(true);
    expect(
      DraftResponse.safeParse({ data: {}, updatedAt: '2026-01-01T00:00:00.000Z' }).success,
    ).toBe(true);
  });
});

describe('UpdateTicketRequest', () => {
  it('rejects an empty body', () => {
    expect(UpdateTicketRequest.safeParse({}).success).toBe(false);
  });

  it('accepts a single changed field', () => {
    expect(UpdateTicketRequest.safeParse({ problem: 'x' }).success).toBe(true);
  });
});

describe('SuggestionDecisionRequest', () => {
  it('accepts accepting the suggestion', () => {
    expect(SuggestionDecisionRequest.safeParse({ action: 'ACCEPT' }).success).toBe(true);
  });

  it('rejects an edit shorter than 20 characters', () => {
    const value = { action: 'EDIT', editedText: 'curto' };
    expect(SuggestionDecisionRequest.safeParse(value).success).toBe(false);
  });

  it('accepts an edit of 20 characters or more', () => {
    const value = { action: 'EDIT', editedText: 'a'.repeat(30) };
    expect(SuggestionDecisionRequest.safeParse(value).success).toBe(true);
  });

  it('rejects an unknown action', () => {
    expect(SuggestionDecisionRequest.safeParse({ action: 'DELETE' }).success).toBe(false);
  });
});

describe('OriginalAccessRequest', () => {
  it('rejects a reason of 9 characters', () => {
    expect(OriginalAccessRequest.safeParse({ reason: 'a'.repeat(9) }).success).toBe(false);
  });

  it('accepts a reason of 10 characters', () => {
    expect(OriginalAccessRequest.safeParse({ reason: 'a'.repeat(10) }).success).toBe(true);
  });
});

describe('CreateSurveyQuestion', () => {
  it('rejects a score question without bounds', () => {
    const value = { prompt: 'Nota', answerType: 'SCORE' };
    expect(CreateSurveyQuestion.safeParse(value).success).toBe(false);
  });

  it('accepts a score question with bounds', () => {
    const value = { prompt: 'Nota', answerType: 'SCORE', scoreMin: 1, scoreMax: 5 };
    expect(CreateSurveyQuestion.safeParse(value).success).toBe(true);
  });

  it('rejects a choice question with one option', () => {
    const value = { prompt: 'Cor', answerType: 'CHOICE', choices: ['azul'] };
    expect(CreateSurveyQuestion.safeParse(value).success).toBe(false);
  });

  it('accepts a choice question with two options', () => {
    const value = { prompt: 'Cor', answerType: 'CHOICE', choices: ['azul', 'verde'] };
    expect(CreateSurveyQuestion.safeParse(value).success).toBe(true);
  });
});

describe('SurveyAnswerItem', () => {
  const questionId = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

  it('accepts a numeric answer', () => {
    expect(SurveyAnswerItem.safeParse({ questionId, numericValue: 4 }).success).toBe(true);
  });

  it('rejects an answer carrying both a number and a text', () => {
    const value = { questionId, numericValue: 4, textValue: 'ótimo' };
    expect(SurveyAnswerItem.safeParse(value).success).toBe(false);
  });

  it('rejects an answer with no value', () => {
    expect(SurveyAnswerItem.safeParse({ questionId }).success).toBe(false);
  });
});

describe('NotificationQuery', () => {
  it('reads unread=true as a boolean true', () => {
    expect(NotificationQuery.parse({ unread: 'true' }).unread).toBe(true);
  });

  it('reads unread=false as a boolean false', () => {
    expect(NotificationQuery.parse({ unread: 'false' }).unread).toBe(false);
  });

  it('leaves unread undefined when absent', () => {
    expect(NotificationQuery.parse({}).unread).toBeUndefined();
  });
});

describe('CreateEmployeeRequest', () => {
  it('accepts a name, an eleven-digit CPF, a role and an initial password', () => {
    const value = { name: 'Ana', cpf: '12345678909', roleId: ROLE_ID, password: 'senha-forte-123' };
    expect(CreateEmployeeRequest.safeParse(value).success).toBe(true);
  });

  it('rejects a missing or short initial password', () => {
    const value = { name: 'Ana', cpf: '12345678909', roleId: ROLE_ID };
    expect(CreateEmployeeRequest.safeParse(value).success).toBe(false);
    expect(CreateEmployeeRequest.safeParse({ ...value, password: 'curta' }).success).toBe(false);
  });

  it('rejects a CPF that is too short', () => {
    const value = { name: 'Ana', cpf: '123', roleId: ROLE_ID, password: 'senha-forte-123' };
    expect(CreateEmployeeRequest.safeParse(value).success).toBe(false);
  });
});

describe('AcceptAgreementRequest', () => {
  it('accepts a 64-character terms hash', () => {
    const value = { accepted: true, termsHash: 'a'.repeat(64) };
    expect(AcceptAgreementRequest.safeParse(value).success).toBe(true);
  });

  it('rejects a 63-character terms hash', () => {
    const value = { accepted: true, termsHash: 'a'.repeat(63) };
    expect(AcceptAgreementRequest.safeParse(value).success).toBe(false);
  });
});

describe('RefuseMediationRequest', () => {
  it('rejects an empty justification', () => {
    expect(RefuseMediationRequest.safeParse({ justification: '' }).success).toBe(false);
  });

  it('accepts a justification', () => {
    expect(RefuseMediationRequest.safeParse({ justification: 'Motivo' }).success).toBe(true);
  });
});

describe('SendMessageRequest', () => {
  it('accepts content and defaults attachmentIds to an empty list', () => {
    const result = SendMessageRequest.safeParse({ content: 'Oi' });
    expect(result.success).toBe(true);
    expect(result.data?.attachmentIds).toStrictEqual([]);
  });

  it('rejects empty content', () => {
    expect(SendMessageRequest.safeParse({ content: '' }).success).toBe(false);
  });
});

describe('ReopenTicketRequest and SlaStatus', () => {
  it('accepts a valid reopen reason and rejects empty or oversized reasons', () => {
    expect(ReopenTicketRequest.safeParse({ reason: 'Problema voltou a ocorrer' }).success).toBe(
      true,
    );
    expect(ReopenTicketRequest.safeParse({ reason: '   ' }).success).toBe(false);
    expect(ReopenTicketRequest.safeParse({ reason: 'a'.repeat(501) }).success).toBe(false);
  });

  it('accepts all SlaStatus values and rejects unknown ones', () => {
    for (const status of ['ON_TRACK', 'DUE_TODAY', 'OVERDUE', 'MET']) {
      expect(SlaStatus.safeParse(status).success).toBe(true);
    }
    expect(SlaStatus.safeParse('LATE').success).toBe(false);
  });
});

describe('UpgradeAnonymousRequest', () => {
  it('trims name and email and accepts a valid password', () => {
    const parsed = UpgradeAnonymousRequest.parse({
      name: '  Maria Silva  ',
      email: '  Maria@Example.com  ',
      password: 'a-strong-password-123',
    });
    expect(parsed).toStrictEqual({
      name: 'Maria Silva',
      email: 'Maria@Example.com',
      password: 'a-strong-password-123',
    });
  });

  it('rejects short passwords, blank names and invalid emails', () => {
    expect(
      UpgradeAnonymousRequest.safeParse({
        name: 'Maria',
        email: 'maria@example.com',
        password: 'short',
      }).success,
    ).toBe(false);
    expect(
      UpgradeAnonymousRequest.safeParse({
        name: '   ',
        email: 'maria@example.com',
        password: 'a-strong-password-123',
      }).success,
    ).toBe(false);
    expect(
      UpgradeAnonymousRequest.safeParse({
        name: 'Maria',
        email: 'not-an-email',
        password: 'a-strong-password-123',
      }).success,
    ).toBe(false);
  });
});
