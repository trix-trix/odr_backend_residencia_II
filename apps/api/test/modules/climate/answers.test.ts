import { describe, expect, it } from 'vitest';

import { checkAnswers, outcomeOf, questionResults } from '../../../src/modules/climate/answers';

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

const question = (n: number, answerType: 'SCORE' | 'TEXT' = 'SCORE') => ({
  id: `00000000-0000-4000-8000-00000000010${n}`,
  position: n,
  prompt: `Pergunta ${n}`,
  answerType,
  required: answerType === 'SCORE',
});

describe('outcomeOf', () => {
  it('shows nothing before the cycle closes, however many answered', () => {
    expect(outcomeOf('DRAFT', 0)).toBe('NOT_CLOSED');
    expect(outcomeOf('OPEN', 50)).toBe('NOT_CLOSED');
  });

  it('needs at least 5 respondents once closed', () => {
    expect(outcomeOf('CLOSED', 4)).toBe('INSUFFICIENT_DATA');
    expect(outcomeOf('CLOSED', 5)).toBe('AVAILABLE');
  });
});

describe('questionResults', () => {
  const nothing = { sufficient: false, average: null, distribution: null, comments: null };

  it('gives a score question with 5 answers its average and one count per score', () => {
    const counts = [
      { questionId: question(1).id, score: 1, count: 1 },
      { questionId: question(1).id, score: 3, count: 2 },
      { questionId: question(1).id, score: 5, count: 2 },
    ];
    expect(questionResults([question(1)], counts, [])).toEqual([
      {
        id: question(1).id,
        position: 1,
        prompt: 'Pergunta 1',
        answerType: 'SCORE',
        sufficient: true,
        average: 3.4,
        distribution: [1, 0, 2, 0, 2],
        comments: null,
      },
    ]);
  });

  it('rounds the average to two decimals', () => {
    const counts = [
      { questionId: question(1).id, score: 3, count: 3 },
      { questionId: question(1).id, score: 4, count: 2 },
      { questionId: question(1).id, score: 5, count: 1 },
    ];
    expect(questionResults([question(1)], counts, [])[0]!.average).toBe(3.67);
  });

  it('hides a score question with fewer than 5 answers', () => {
    const counts = [{ questionId: question(1).id, score: 4, count: 4 }];
    expect(questionResults([question(1)], counts, [])[0]).toMatchObject(nothing);
  });

  it('lists 5 or more comments alphabetically, whatever order they came in', () => {
    const texts = [
      'Mais café',
      'Comunicação melhor',
      'Ótima equipe',
      'Abrir vagas',
      'Bom ambiente',
    ];
    const comments = texts.map((text) => ({ questionId: question(2).id, text }));
    expect(questionResults([question(2, 'TEXT')], [], comments)[0]).toMatchObject({
      sufficient: true,
      average: null,
      distribution: null,
      comments: ['Abrir vagas', 'Bom ambiente', 'Comunicação melhor', 'Mais café', 'Ótima equipe'],
    });
  });

  it('hides comments when fewer than 5 were written', () => {
    const comments = ['a', 'b', 'c', 'd'].map((text) => ({ questionId: question(2).id, text }));
    expect(questionResults([question(2, 'TEXT')], [], comments)[0]).toMatchObject(nothing);
  });

  it('counts each question on its own', () => {
    const counts = [
      { questionId: question(1).id, score: 2, count: 5 },
      { questionId: question(3).id, score: 2, count: 3 },
    ];
    const [first, third] = questionResults([question(1), question(3)], counts, []);
    expect(first).toMatchObject({ sufficient: true, average: 2 });
    expect(third).toMatchObject(nothing);
  });
});
