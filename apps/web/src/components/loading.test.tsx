// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { LoadingSpinner, SkeletonGroup } from './loading';

afterEach(cleanup);

describe('loading placeholders', () => {
  it('announces skeletons as a loading status', () => {
    render(
      <SkeletonGroup>
        <div />
      </SkeletonGroup>,
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Carregando…');
    expect(status.getAttribute('aria-busy')).toBe('true');
  });

  it('labels the spinner in Portuguese', () => {
    render(<LoadingSpinner />);

    expect(screen.getByRole('status', { name: 'Carregando' })).toBeTruthy();
  });
});
