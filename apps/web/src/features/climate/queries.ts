import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CurrentClimateSurvey, SubmitClimateSurveyRequest } from '@residencia/contracts';

import {
  changeClimateSurvey,
  createClimateSurvey,
  getClimateSurveyResults,
  getCurrentClimateSurvey,
  listClimateSurveys,
  submitClimateSurvey,
} from './api';

export const climateKeys = {
  all: ['climate'] as const,
  current: ['climate', 'current'] as const,
  list: ['climate', 'list'] as const,
  results: (surveyId: string) => ['climate', 'results', surveyId] as const,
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

export function useClimateSurveys() {
  return useQuery({ queryKey: climateKeys.list, queryFn: listClimateSurveys });
}

export function useClimateSurveyResults(surveyId: string) {
  return useQuery({
    queryKey: climateKeys.results(surveyId),
    queryFn: () => getClimateSurveyResults(surveyId),
  });
}

export function useCreateClimateSurvey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createClimateSurvey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: climateKeys.all }),
  });
}

export function useChangeClimateSurvey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ surveyId, verb }: { surveyId: string; verb: 'open' | 'close' }) =>
      changeClimateSurvey(surveyId, verb),
    // On failure too: a refused change means the list on screen is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: climateKeys.all }),
  });
}
