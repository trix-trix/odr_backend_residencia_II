import { beforeEach, describe, expect, it, vi } from 'vitest';

import { pollOutbox } from '../../../src/modules/notifications/dispatch';

describe('pollOutbox', () => {
  const candidate = { id: 'outbox-id', companyId: 'company-id', version: 4 };
  let db: {
    select: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let enqueue: ReturnType<typeof vi.fn>;
  let errorLog: ReturnType<typeof vi.fn>;
  let revertWhere: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    revertWhere = vi.fn().mockResolvedValue([]);
    const updateWhere = vi.fn(() => ({ returning: async () => [{ id: candidate.id }] }));
    const updateSet = vi.fn(() => ({ where: updateWhere }));
    db = {
      select: vi.fn(() => ({
        from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [candidate] }) }) }),
      })),
      update: vi
        .fn()
        .mockReturnValueOnce({ set: updateSet })
        .mockReturnValue({
          set: () => ({ where: revertWhere }),
        }),
    };
    enqueue = vi.fn();
    errorLog = vi.fn();
  });

  it('reverts the claimed row and rethrows an enqueue error', async () => {
    const failure = new Error('redis unavailable');
    enqueue.mockRejectedValue(failure);
    await expect(
      pollOutbox(
        { db: db as never, queue: { enqueue } as never, log: { error: errorLog } as never },
        10,
      ),
    ).rejects.toBe(failure);
    expect(revertWhere).toHaveBeenCalled();
    expect(db.update.mock.calls).toHaveLength(2);
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it('logs a failed revert and still rethrows the enqueue error', async () => {
    const failure = new Error('redis unavailable');
    const revertFailure = new Error('database unavailable');
    enqueue.mockRejectedValue(failure);
    revertWhere.mockRejectedValue(revertFailure);
    await expect(
      pollOutbox(
        { db: db as never, queue: { enqueue } as never, log: { error: errorLog } as never },
        10,
      ),
    ).rejects.toBe(failure);
    expect(errorLog).toHaveBeenCalledWith(
      { err: revertFailure, outboxId: candidate.id },
      'Failed to revert outbox row after enqueue error',
    );
  });
});
