import {
  CurrentClimateSurvey,
  SubmitClimateSurveyResponse,
  type SubmitClimateSurveyRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

export function getCurrentClimateSurvey(): Promise<CurrentClimateSurvey> {
  return apiRequest({ path: '/api/climate-surveys/current', schema: CurrentClimateSurvey });
}

export function submitClimateSurvey(
  surveyId: string,
  body: SubmitClimateSurveyRequest,
): Promise<SubmitClimateSurveyResponse> {
  return apiRequest({
    path: `/api/climate-surveys/${surveyId}/responses`,
    method: 'POST',
    body,
    schema: SubmitClimateSurveyResponse,
  });
}
