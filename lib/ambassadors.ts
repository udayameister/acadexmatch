/** Ambassador programme: star levels and rewards (shared by the server, the ambassador page and the admin panel). */

/** Verified referrals needed for each star (★1 … ★5). */
export const STAR_THRESHOLDS = [5, 15, 30, 50, 100] as const;

export function starsFor(verified: number): number {
  return STAR_THRESHOLDS.filter(t => verified >= t).length;
}

/** Referrals still needed for the next star (null at ★5). */
export function nextStar(verified: number): { star: number; needed: number; at: number } | null {
  const s = starsFor(verified);
  if (s >= STAR_THRESHOLDS.length) return null;
  const at = STAR_THRESHOLDS[s];
  return { star: s + 1, needed: at - verified, at };
}

export type RewardAudience = 'candidate' | 'institution';
export interface RewardGrant { product: 'ai_resume' | 'ai_addon' | 'institution_premium'; aiFeature?: 'cover_letter' | 'mock_interview' | 'statements'; uses?: number; months?: number }

/** Free premium services given automatically when an ambassador reaches each star. */
export const STAR_REWARDS: Record<RewardAudience, RewardGrant[][]> = {
  candidate: [
    [{ product: 'ai_resume' }],
    [{ product: 'ai_addon', aiFeature: 'cover_letter', uses: 3 }, { product: 'ai_addon', aiFeature: 'mock_interview', uses: 1 }],
    [{ product: 'ai_addon', aiFeature: 'mock_interview', uses: 2 }, { product: 'ai_addon', aiFeature: 'statements', uses: 2 }],
    [{ product: 'ai_resume' }, { product: 'ai_addon', aiFeature: 'cover_letter', uses: 5 }, { product: 'ai_addon', aiFeature: 'mock_interview', uses: 3 }],
    [{ product: 'ai_resume' }, { product: 'ai_addon', aiFeature: 'cover_letter', uses: 10 }, { product: 'ai_addon', aiFeature: 'mock_interview', uses: 5 }, { product: 'ai_addon', aiFeature: 'statements', uses: 3 }],
  ],
  institution: [
    [{ product: 'institution_premium', months: 1 }],
    [{ product: 'institution_premium', months: 2 }],
    [{ product: 'institution_premium', months: 3 }],
    [{ product: 'institution_premium', months: 6 }],
    [{ product: 'institution_premium', months: 12 }],
  ],
};

const FEATURE_NAME = { cover_letter: 'AI cover letter', mock_interview: 'AI mock interview', statements: 'research & teaching statements' } as const;

export function rewardText(g: RewardGrant): string {
  if (g.product === 'ai_resume') return 'AI resume builder session';
  if (g.product === 'institution_premium') return `${g.months} month${g.months === 1 ? '' : 's'} of Institution Premium`;
  const n = g.uses || 1;
  return `${n} × ${FEATURE_NAME[g.aiFeature!]}`;
}

export const rewardsText = (gs: RewardGrant[]) => gs.map(rewardText).join(' + ');
