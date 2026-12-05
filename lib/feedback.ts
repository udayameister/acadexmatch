/** Feedback topics, shared by the home page form and the server. */
export const FEEDBACK_AREAS = {
  overall: 'The portal overall',
  vacancies: 'Finding vacancies',
  profile: 'Profile, resume and applying',
  institution: 'Institution tools and posting vacancies',
  events: 'FDPs, workshops and conferences',
  ai: 'AI matching and AI tools',
  support: 'Support and communication',
  other: 'Something else',
} as const;
export type FeedbackArea = keyof typeof FEEDBACK_AREAS;
