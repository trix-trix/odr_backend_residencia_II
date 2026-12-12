import { describe, expect, it } from 'vitest';

import { checkAnswers } from '../../../src/modules/climate/answers';

const score = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  answerType: 'SCORE' as const,
  required: true,
});
const text = {
  id: '00000000-0000-4000-8000-000000000009',
  answerType: 'TEXT' as const,
  required: false,
};
const questions = [score(1), score(2), text];
const scores = [
  { questionId: score(1).id, score: 5 },
  { questionId: score(2).id, score: 2 },
];

describe('checkAnswers', () => {
  it('turns valid answers into one row per answered question', () => {
    expect(
      checkAnswers(questions, [...scores, { questionId: text.id, text: 'Mais reuniões' }]),
    ).toEqual({
      ok: true,
      rows: [
        { questionId: score(1).id, score: 5, text: null },
        { questionId: score(2).id, score: 2, text: null },
        { questionId: text.id, score: null, text: 'Mais reuniões' },
      ],
    });
  });

  it('accepts the optional text left out', () => {
    expect(checkAnswers(questions, scores)).toMatchObject({ ok: true, rows: { length: 2 } });
  });

  it('stores nothing for an empty optional text', () => {
    const checked = checkAnswers(questions, [...scores, { questionId: text.id, text: '' }]);
    expect(checked).toEqual({
      ok: true,
      rows: [
        { questionId: score(1).id, score: 5, text: null },
        { questionId: score(2).id, score: 2, text: null },
      ],
    });
  });

  it('refuses a required question left unanswered', () => {
    expect(checkAnswers(questions, [scores[0]!])).toEqual({
      ok: false,
      fieldErrors: { items: 'Answer every required question' },
    });
  });

  it('refuses a question answered twice', () => {
    const checked = checkAnswers(questions, [...scores, { questionId: score(1).id, score: 3 }]);
    expect(checked).toEqual({
      ok: false,
      fieldErrors: { 'items.2.questionId': 'Answered more than once' },
    });
  });

  it('refuses a question that is not in the survey', () => {
    const stranger = '00000000-0000-4000-8000-0000000000ff';
    const checked = checkAnswers(questions, [...scores, { questionId: stranger, score: 3 }]);
    expect(checked).toEqual({
      ok: false,
      fieldErrors: { 'items.2.questionId': 'Not a question of this survey' },
    });
  });

  it('refuses a text for a score question and a score for the text question', () => {
    expect(
      checkAnswers(questions, [{ questionId: score(1).id, text: 'cinco' }, scores[1]!]),
    ).toEqual({
      ok: false,
      fieldErrors: { 'items.0.score': 'This question takes a score from 1 to 5' },
    });
    expect(checkAnswers(questions, [...scores, { questionId: text.id, score: 4 }])).toEqual({
      ok: false,
      fieldErrors: { 'items.2.text': 'This question takes a text' },
    });
  });
});
