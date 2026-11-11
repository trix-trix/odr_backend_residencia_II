// Planned: the API has no analytics routes yet.
import { z } from 'zod';

import { TicketStatus, TicketType } from './enums';
import { DateRangeQuery } from './common';

/** The reports a company manager can export. */
export const ReportKind = z.enum(['TICKETS_BY_PERIOD', 'CATEGORIES', 'SATISFACTION', 'CLIMATE']);
export type ReportKind = z.infer<typeof ReportKind>;

export const ExportFormat = z.enum(['CSV', 'PDF']);
export type ExportFormat = z.infer<typeof ExportFormat>;

export const ExportStatus = z.enum(['PENDING', 'DONE', 'FAILED']);
export type ExportStatus = z.infer<typeof ExportStatus>;

export const TicketsReportQuery = DateRangeQuery.extend({
  status: TicketStatus.optional(),
  type: TicketType.optional(),
  categoryId: z.uuid().optional(),
  sectorId: z.uuid().optional(),
});
export type TicketsReportQuery = z.infer<typeof TicketsReportQuery>;

export const StatusCount = z.object({
  status: TicketStatus,
  count: z.number().int().min(0),
});
export type StatusCount = z.infer<typeof StatusCount>;

export const PeriodCount = z.object({
  date: z.iso.date(),
  count: z.number().int().min(0),
});
export type PeriodCount = z.infer<typeof PeriodCount>;

/** Denúncias appear only as a total here, never in detail. */
export const TicketsReportResponse = z.object({
  total: z.number().int().min(0),
  byStatus: z.array(StatusCount),
  byPeriod: z.array(PeriodCount),
});
export type TicketsReportResponse = z.infer<typeof TicketsReportResponse>;

export const CategoryCount = z.object({
  categoryId: z.uuid(),
  categoryName: z.string(),
  count: z.number().int().min(0),
  isOther: z.boolean(),
});
export type CategoryCount = z.infer<typeof CategoryCount>;

export const CategoriesReportResponse = z.object({
  items: z.array(CategoryCount),
  otherTotal: z.number().int().min(0),
});
export type CategoriesReportResponse = z.infer<typeof CategoriesReportResponse>;

export const ScoreCount = z.object({
  score: z.number().int(),
  count: z.number().int().min(0),
});
export type ScoreCount = z.infer<typeof ScoreCount>;

export const SatisfactionReportResponse = z.object({
  responses: z.number().int().min(0),
  average: z.number().nullable(),
  distribution: z.array(ScoreCount),
});
export type SatisfactionReportResponse = z.infer<typeof SatisfactionReportResponse>;

export const ClimateQuestionStat = z.object({
  questionId: z.uuid(),
  prompt: z.string(),
  average: z.number().nullable(),
  distribution: z.array(ScoreCount),
});
export type ClimateQuestionStat = z.infer<typeof ClimateQuestionStat>;

/** With `detailVisible` false, `questions` comes back empty. */
export const ClimateReportResponse = z.object({
  responses: z.number().int().min(0),
  detailVisible: z.boolean(),
  average: z.number().nullable(),
  questions: z.array(ClimateQuestionStat),
});
export type ClimateReportResponse = z.infer<typeof ClimateReportResponse>;

export const ExportRequest = z.object({
  kind: ReportKind,
  format: ExportFormat,
  filters: TicketsReportQuery.optional(),
});
export type ExportRequest = z.infer<typeof ExportRequest>;

export const ExportResponse = z.object({
  id: z.uuid(),
  status: ExportStatus,
  createdAt: z.iso.datetime(),
});
export type ExportResponse = z.infer<typeof ExportResponse>;

export const ExportStatusResponse = ExportResponse.extend({
  downloadUrl: z.string().nullable(),
  expiresAt: z.iso.datetime().nullable(),
});
export type ExportStatusResponse = z.infer<typeof ExportStatusResponse>;
