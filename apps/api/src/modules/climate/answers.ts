import type { ClimateAnswerItem, ClimateQuestionType } from '@residencia/contracts';

interface Question {
  id: string;
  answerType: ClimateQuestionType;
  required: boolean;
}

/** An answer row as stored: the question and its value, and nothing about who gave it. */
export interface AnswerRow {
  questionId: string;
  score: number | null;
  text: string | null;
}

export type CheckedAnswers =
  { ok: true; rows: AnswerRow[] } | { ok: false; fieldErrors: Record<string, string> };

/**
 * Matches a submission against the cycle's questions: each item names a question of the cycle at
 * most once, with a score for a score question and a text for a text question, and every required
 * question is answered. Score bounds and text length are the contract's (`ClimateAnswerItem`).
 * A text that is empty after trimming is no answer.
 */
export function checkAnswers(
  questions: readonly Question[],
  items: readonly ClimateAnswerItem[],
): CheckedAnswers {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const answered = new Set<string>();
  const rows: AnswerRow[] = [];
  for (const [index, item] of items.entries()) {
    const question = byId.get(item.questionId);
    if (!question) {
      return failure(`items.${index}.questionId`, 'Not a question of this survey');
    }
    if (answered.has(item.questionId)) {
      return failure(`items.${index}.questionId`, 'Answered more than once');
    }
    answered.add(item.questionId);
    if (question.answerType === 'SCORE') {
      if (item.score === undefined) {
        return failure(`items.${index}.score`, 'This question takes a score from 1 to 5');
      }
      rows.push({ questionId: item.questionId, score: item.score, text: null });
    } else {
      if (item.text === undefined) {
        return failure(`items.${index}.text`, 'This question takes a text');
      }
      if (item.text !== '') {
        rows.push({ questionId: item.questionId, score: null, text: item.text });
      }
    }
  }
  const stored = new Set(rows.map((row) => row.questionId));
  if (questions.some((question) => question.required && !stored.has(question.id))) {
    return failure('items', 'Answer every required question');
  }
  return { ok: true, rows };
}

const failure = (field: string, message: string): CheckedAnswers => ({
  ok: false,
  fieldErrors: { [field]: message },
});
