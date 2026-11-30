/*
 * AI features beyond the resume builder: one registry shared by the browser, the server and the admin console.
 * Paid features are bought one "use" at a time (an `ai_addon` payment); free features have a daily limit per person
 * (or per visitor for the public tools). The administrator can switch any feature off, change its price, or make
 * a paid feature free (price 0 = free with the daily limit).
 */
import type { PlanSettings } from '@/types';

export type AiFeature =
  | 'cover_letter' | 'mock_interview' | 'statements' | 'paper_profile' | 'smart_alert'
  | 'ad_writer' | 'shortlist' | 'interview_questions'
  | 'exam_assistant' | 'co_helper' | 'accreditation';

export type AiAudience = 'candidate' | 'institution' | 'everyone';

export interface AiFeatureInfo {
  name: string;
  short: string;
  audience: AiAudience;
  /** Default price per use (₹, incl. GST); 0 = free. */
  price: number;
  /** Free uses per person (or visitor) per day when the feature is free. */
  perDay: number;
  /** What one paid use includes. */
  unit: string;
  /** Visitors without an account may use it (public free tools). */
  anonymous?: boolean;
}

export const AI_FEATURES: Record<AiFeature, AiFeatureInfo> = {
  cover_letter: { name: 'AI cover letter', short: 'A formal cover letter for one vacancy, from your profile and the advertisement', audience: 'candidate', price: 49, perDay: 5, unit: 'one letter for one vacancy (up to 3 rewrites), PDF and Word' },
  mock_interview: { name: 'AI mock interview', short: 'Selection-committee questions for your subject and post, scored with feedback, plus a demo-lecture review', audience: 'candidate', price: 199, perDay: 2, unit: 'one interview of up to 10 questions and one demo-lecture review, open 7 days' },
  statements: { name: 'Research statement and teaching philosophy', short: 'A short chat, then one-page statements in your own facts', audience: 'candidate', price: 99, perDay: 2, unit: 'one chat and up to 3 drafts of both statements, PDF and Word, open 7 days' },
  paper_profile: { name: 'Research summary from ORCID', short: 'Three-line research summary and a short profile for applications and LinkedIn', audience: 'candidate', price: 0, perDay: 3, unit: 'one summary' },
  smart_alert: { name: 'Job alert in your own words', short: 'Describe the posts you want; AI turns it into job alerts', audience: 'candidate', price: 0, perDay: 10, unit: 'one alert' },
  ad_writer: { name: 'AI vacancy advertisement writer', short: 'A clear advertisement with UGC/AICTE eligibility, 7th CPC pay and the reservation note', audience: 'institution', price: 0, perDay: 20, unit: 'one advertisement' },
  shortlist: { name: 'AI shortlisting assistant', short: 'Ranks applicants with UGC Table 3A/3B scores and a reason for each — the committee decides', audience: 'institution', price: 0, perDay: 20, unit: 'one ranking' },
  interview_questions: { name: 'Interview questions for the committee', short: 'Subject questions for each candidate from their papers and teaching subjects', audience: 'institution', price: 0, perDay: 40, unit: 'one set of questions' },
  exam_assistant: { name: 'NET / SET and funding assistant', short: 'Answers from our checked exam and funding data, always with the source', audience: 'everyone', price: 0, perDay: 15, unit: 'one answer', anonymous: true },
  co_helper: { name: 'CO statement and question-paper helper', short: 'Course outcomes with the right Bloom’s verbs, and a question-paper check', audience: 'everyone', price: 0, perDay: 10, unit: 'one draft', anonymous: true },
  accreditation: { name: 'NBA / NAAC write-up drafts', short: 'Draft SAR / SSR paragraphs from your CO–PO results', audience: 'everyone', price: 0, perDay: 5, unit: 'one draft', anonymous: true },
};
export const AI_FEATURE_KEYS = Object.keys(AI_FEATURES) as AiFeature[];
export const isAiFeature = (v: unknown): v is AiFeature => typeof v === 'string' && v in AI_FEATURES;

/** How long a paid use stays open after payment (days). */
export const AI_ADDON_DAYS = 30;
/** Cover letters included in each paid AI resume session. */
export const LETTERS_WITH_RESUME = 3;

export interface AiToolSetting { enabled?: boolean; priceInr?: number; perDay?: number }

export function aiToolSettings(s: Partial<PlanSettings> | null | undefined, f: AiFeature): { enabled: boolean; price: number; perDay: number } {
  const x = (s?.aiTools || {})[f] || {};
  const int = (v: unknown, d: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.round(v)) : d);
  const info = AI_FEATURES[f];
  return { enabled: x.enabled !== false, price: info.audience === 'candidate' ? int(x.priceInr, info.price, 100000) : 0, perDay: Math.max(1, int(x.perDay, info.perDay, 1000)) };
}

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
