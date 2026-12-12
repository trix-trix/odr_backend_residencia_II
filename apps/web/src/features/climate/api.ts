import {
  ClimateSurveyList,
  ClimateSurveyResults,
  ClimateSurveySummary,
  CurrentClimateSurvey,
  SubmitClimateSurveyResponse,
  type CreateClimateSurveyRequest,
  type SubmitClimateSurveyRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

const id = encodeURIComponent;

export function getCurrentClimateSurvey(): Promise<CurrentClimateSurvey> {
  return apiRequest({ path: '/api/climate-surveys/current', schema: CurrentClimateSurvey });
}

export function submitClimateSurvey(
  surveyId: string,
  body: SubmitClimateSurveyRequest,
): Promise<SubmitClimateSurveyResponse> {
  return apiRequest({
    path: `/api/climate-surveys/${id(surveyId)}/responses`,
    method: 'POST',
    body,
    schema: SubmitClimateSurveyResponse,
  });
}

export function listClimateSurveys(): Promise<ClimateSurveyList> {
  return apiRequest({ path: '/api/climate-surveys', schema: ClimateSurveyList });
}

export function createClimateSurvey(
  body: CreateClimateSurveyRequest,
): Promise<ClimateSurveySummary> {
  return apiRequest({
    path: '/api/climate-surveys',
    method: 'POST',
    body,
    schema: ClimateSurveySummary,
  });
}

/** `open` turns a draft into the open cycle; `close` ends the open one for good. */
export function changeClimateSurvey(
  surveyId: string,
  verb: 'open' | 'close',
): Promise<ClimateSurveySummary> {
  return apiRequest({
    path: `/api/climate-surveys/${id(surveyId)}/${verb}`,
    method: 'POST',
    schema: ClimateSurveySummary,
  });
}

export function getClimateSurveyResults(surveyId: string): Promise<ClimateSurveyResults> {
  return apiRequest({
    path: `/api/climate-surveys/${id(surveyId)}/results`,
    schema: ClimateSurveyResults,
  });
}
