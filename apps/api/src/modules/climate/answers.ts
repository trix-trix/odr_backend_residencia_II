import {
  CLIMATE_SCORE_MAX,
  CLIMATE_SCORE_MIN,
  CLIMATE_SURVEY_MIN_RESPONDENTS,
  type ClimateAnswerItem,
  type ClimateQuestionResult,
  type ClimateQuestionType,
  type ClimateResultsOutcome,
  type SurveyStatus,
} from '@residencia/contracts';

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

/**
 * Whether a cycle's results may be shown at all. Only once closed, so no one can compare two reads
 * around one person's answer, and only with at least CLIMATE_SURVEY_MIN_RESPONDENTS respondents.
 */
export function outcomeOf(status: SurveyStatus, respondents: number): ClimateResultsOutcome {
  if (status !== 'CLOSED') return 'NOT_CLOSED';
  return respondents < CLIMATE_SURVEY_MIN_RESPONDENTS ? 'INSUFFICIENT_DATA' : 'AVAILABLE';
}

/**
 * Each question's aggregate, applying the minimum again per question: a score question shows its
 * average and one count per score, the text question its comments sorted alphabetically (an order
 * that depends only on the text, never on who answered first). Below the minimum, every value is
 * null. Callers pass no values at all unless `outcomeOf` said AVAILABLE.
 */
export function questionResults(
  questions: readonly (Question & { position: number; prompt: string })[],
  scoreCounts: readonly { questionId: string; score: number; count: number }[],
  comments: readonly { questionId: string; text: string }[],
): ClimateQuestionResult[] {
  return questions.map(({ id, position, prompt, answerType }) => {
    const hidden = {
      id,
      position,
      prompt,
      answerType,
      sufficient: false,
      average: null,
      distribution: null,
      comments: null,
    };
    if (answerType === 'TEXT') {
      const texts = comments
        .filter((comment) => comment.questionId === id)
        .map((comment) => comment.text);
      if (texts.length < CLIMATE_SURVEY_MIN_RESPONDENTS) return hidden;
      return {
        ...hidden,
        sufficient: true,
        comments: texts.sort((a, b) => a.localeCompare(b, 'pt-BR')),
      };
    }
    // Index 0 counts score CLIMATE_SCORE_MIN.
    const distribution = Array.from(
      { length: CLIMATE_SCORE_MAX - CLIMATE_SCORE_MIN + 1 },
      (_, index) =>
        scoreCounts
          .filter((row) => row.questionId === id && row.score === index + CLIMATE_SCORE_MIN)
          .reduce((total, row) => total + row.count, 0),
    );
    const answers = distribution.reduce((total, count) => total + count, 0);
    if (answers < CLIMATE_SURVEY_MIN_RESPONDENTS) return hidden;
    const sum = distribution.reduce(
      (total, count, index) => total + count * (index + CLIMATE_SCORE_MIN),
      0,
    );
    return {
      ...hidden,
      sufficient: true,
      average: Math.round((sum / answers) * 100) / 100,
      distribution,
    };
  });
}
