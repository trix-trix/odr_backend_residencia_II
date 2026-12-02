import { PAGE_SIZE_DEFAULT, type TicketStatus, type TicketSummary } from '@residencia/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listTickets } from '@/features/tickets/api';

import { activeStatuses, listConsumerTickets } from './ticket-groups';

vi.mock('@/features/tickets/api', () => ({ listTickets: vi.fn() }));

const fetchTickets = vi.mocked(listTickets);
const categoryId = '44034bfd-77f0-45e9-bb1d-5fe98ccb6278';

function row(index: number, status: TicketStatus): TicketSummary {
  const date = new Date(2026, 0, 1, 0, index).toISOString();
  return {
    id: `2368cb09-9439-4509-bf92-${String(index).padStart(12, '0')}`,
    trackingCode: String(index),
    type: 'RECLAMACAO',
    status,
    priority: null,
    problem: 'Problema do consumidor',
    categoryId,
    categoryName: 'Cobrança',
    sectorId: null,
    assigneeId: null,
    createdAt: date,
    updatedAt: date,
    firstResponseDueAt: date,
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
  };
}

beforeEach(() => fetchTickets.mockReset());

describe('consumer ticket groups', () => {
  it('merges disjoint backend statuses across backend pages, preserving the global order and total', async () => {
    const active = Array.from({ length: 170 }, (_, index) =>
      row(index, index % 20 === 0 ? 'IN_MEDIATION' : 'SUBMITTED'),
    ).reverse();

    fetchTickets.mockImplementation(
      async ({ status, page = 1, pageSize = PAGE_SIZE_DEFAULT } = {}) => {
        const matching = active.filter((item) => item.status === status);
        return {
          data: matching.slice((page - 1) * pageSize, page * pageSize),
          pagination: {
            page,
            pageSize,
            total: matching.length,
            totalPages: Math.ceil(matching.length / pageSize),
          },
        };
      },
    );

    const result = await listConsumerTickets('active', 6);
    expect(result.data).toEqual(active.slice(100, 120));
    expect(result.pagination).toEqual({ page: 6, pageSize: 20, total: 170, totalPages: 9 });
    expect(new Set(fetchTickets.mock.calls.map(([request]) => request?.status))).toEqual(
      new Set(activeStatuses),
    );
    expect(fetchTickets).toHaveBeenCalledWith({
      page: 2,
      pageSize: 100,
      status: 'SUBMITTED',
      sort: '-createdAt',
    });
  });

  it('delegates a single status directly to the API pagination', async () => {
    const response = {
      data: [row(1, 'CLOSED')],
      pagination: { page: 2, pageSize: 20, total: 21, totalPages: 2 },
    };
    fetchTickets.mockResolvedValue(response);
    expect(await listConsumerTickets('CLOSED', 2)).toEqual(response);
    expect(fetchTickets).toHaveBeenCalledExactlyOnceWith({ status: 'CLOSED', page: 2 });
  });
});
