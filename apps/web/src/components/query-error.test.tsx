// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { QueryError } from './query-error';

afterEach(cleanup);

describe('QueryError', () => {
  it('shows the message in an alert with a retry button', async () => {
    const onRetry = vi.fn();
    render(<QueryError message="Não foi possível carregar." onRetry={onRetry} />);

    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar.');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers no button when there is nothing to retry', () => {
    render(<QueryError message="Não foi possível carregar." />);

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
