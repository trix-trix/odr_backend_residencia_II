import { describe, expect, it } from 'vitest';

import {
  CLIMATE_SURVEY_MIN_RESPONDENTS,
  ClimateAnswerItem,
  ClimateQuestionResult,
  CreateClimateSurveyRequest,
  SubmitClimateSurveyRequest,
} from '@residencia/contracts';

const questionId = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

describe('climate survey contracts', () => {
  it('sets the minimum of respondents per cut at 5', () => {
    expect(CLIMATE_SURVEY_MIN_RESPONDENTS).toBe(5);
  });

  it('accepts a title and trims it', () => {
    expect(CreateClimateSurveyRequest.parse({ title: '  Clima 2026  ' })).toEqual({
      title: 'Clima 2026',
    });
  });

  it('rejects a blank title and one longer than 200 characters', () => {
    expect(CreateClimateSurveyRequest.safeParse({ title: '   ' }).success).toBe(false);
    expect(CreateClimateSurveyRequest.safeParse({ title: 'x'.repeat(201) }).success).toBe(false);
    expect(CreateClimateSurveyRequest.safeParse({ title: 'x'.repeat(200) }).success).toBe(true);
  });

  it('accepts integer scores from 1 to 5 only', () => {
    expect(ClimateAnswerItem.safeParse({ questionId, score: 1 }).success).toBe(true);
    expect(ClimateAnswerItem.safeParse({ questionId, score: 5 }).success).toBe(true);
    expect(ClimateAnswerItem.safeParse({ questionId, score: 0 }).success).toBe(false);
    expect(ClimateAnswerItem.safeParse({ questionId, score: 6 }).success).toBe(false);
    expect(ClimateAnswerItem.safeParse({ questionId, score: 2.5 }).success).toBe(false);
  });

  it('accepts a text of up to 2000 characters, and no longer', () => {
    expect(ClimateAnswerItem.safeParse({ questionId, text: 'x'.repeat(2000) }).success).toBe(true);
    expect(ClimateAnswerItem.safeParse({ questionId, text: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('requires exactly one of score and text', () => {
    expect(ClimateAnswerItem.safeParse({ questionId }).success).toBe(false);
    expect(ClimateAnswerItem.safeParse({ questionId, score: 3, text: 'ok' }).success).toBe(false);
  });

  it('takes between 1 and 50 answers', () => {
    const item = { questionId, score: 3 };
    expect(SubmitClimateSurveyRequest.safeParse({ items: [] }).success).toBe(false);
    expect(SubmitClimateSurveyRequest.safeParse({ items: Array(50).fill(item) }).success).toBe(
      true,
    );
    expect(SubmitClimateSurveyRequest.safeParse({ items: Array(51).fill(item) }).success).toBe(
      false,
    );
  });

  it('describes a score result with one count per score from 1 to 5', () => {
    const result = {
      id: questionId,
      position: 1,
      prompt: 'Liderança',
      answerType: 'SCORE',
      sufficient: true,
      average: 3.4,
      distribution: [1, 0, 2, 1, 1],
      comments: null,
    };
    expect(ClimateQuestionResult.safeParse(result).success).toBe(true);
    expect(ClimateQuestionResult.safeParse({ ...result, distribution: [1, 0, 2, 1] }).success).toBe(
      false,
    );
  });
});
