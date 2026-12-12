import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CurrentClimateSurvey, SubmitClimateSurveyRequest } from '@residencia/contracts';

import { getCurrentClimateSurvey, submitClimateSurvey } from './api';

export const climateKeys = {
  all: ['climate'] as const,
  current: ['climate', 'current'] as const,
};

export function useCurrentClimateSurvey() {
  return useQuery({ queryKey: climateKeys.current, queryFn: getCurrentClimateSurvey });
}

export function useSubmitClimateSurvey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ surveyId, body }: { surveyId: string; body: SubmitClimateSurveyRequest }) =>
      submitClimateSurvey(surveyId, body),
    onSuccess: () =>
      queryClient.setQueryData<CurrentClimateSurvey>(climateKeys.current, (old) =>
        old ? { ...old, answered: true } : old,
      ),
  });
}
