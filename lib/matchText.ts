/*
 * The text that represents a candidate or a vacancy for semantic matching (embeddings), and simple helpers that
 * work on vectors. Only academic content is included — never names, e-mail addresses, phone numbers, documents,
 * roll numbers or the CV file itself — so nothing private is sent to the model server.
 */
import { createHash } from 'crypto';
import type { CandidateProfile, Job } from '@/types';

const clip = (s: string | null | undefined, n: number) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (xs: (string | null | undefined)[], n = 40) => xs.map(x => clip(x, 120)).filter(Boolean).slice(0, n).join('; ');

/** Academic profile text (research, teaching, qualifications, publications) without personal details. */
export function candidateText(p: CandidateProfile): string {
  const parts = [
    p.currentDesignation && `Current role: ${clip(p.currentDesignation, 100)}`,
    p.highestDegree && `Highest degree: ${clip(p.highestDegree, 100)}`,
    (p.education || []).length && `Education: ${list((p.education || []).map(e => [e.degree, e.field].filter(Boolean).join(' in ')))}`,
    p.phdStatus?.isCompleted && `Ph.D. completed${p.phdStatus.thesisTitle ? `: ${clip(p.phdStatus.thesisTitle, 200)}` : ''}`,
    !p.phdStatus?.isCompleted && p.phdStatus?.thesisTitle && `Ph.D. in progress: ${clip(p.phdStatus.thesisTitle, 200)}`,
    p.netSletStatus?.isQualified && `Qualified ${p.netSletStatus.examType || 'NET/SET'}${p.netSletStatus.subject ? ` in ${clip(p.netSletStatus.subject, 80)}` : ''}`,
    (p.researchInterests || []).length && `Research interests: ${list(p.researchInterests)}`,
    (p.skills || []).length && `Skills and subjects: ${list(p.skills)}`,
    (p.experience || []).length && `Experience: ${list((p.experience || []).map(x => [x.designation, x.department, x.type].filter(Boolean).join(', ')), 15)}`,
    (p.publications || []).length && `Publications: ${list((p.publications || []).slice(0, 15).map(x => x.title), 15)}`,
    p.bio && `About: ${clip(p.bio, 600)}`,
    p.teachingPhilosophy && `Teaching: ${clip(p.teachingPhilosophy, 400)}`,
  ];
  return parts.filter(Boolean).join('\n').slice(0, 4000);
}

/** Vacancy text: post, department, specialisation and requirements. */
export function jobText(j: Job): string {
  const q = j.requiredQualifications;
  const parts = [
    `Post: ${clip(j.title, 200)}${j.designation ? ` (${j.designation})` : ''}`,
    j.department && `Department: ${clip(j.department, 150)}`,
    j.instituteType && `Institution type: ${j.instituteType}`,
    (j.specializationTags || []).length && `Specialisation: ${list(j.specializationTags)}`,
    q?.minDegree && `Minimum qualification: ${clip(q.minDegree, 300)}`,
    (q?.specializationRequirements || []).length && `Required specialisation: ${list(q.specializationRequirements)}`,
    q?.netSletMandatory && 'NET/SET/SLET required',
    q?.minExperienceYears ? `Experience: ${q.minExperienceYears} years` : q?.experienceText ? `Experience: ${clip(q.experienceText, 200)}` : null,
    j.description && `Description: ${clip(j.description, 1500)}`,
  ];
  return parts.filter(Boolean).join('\n').slice(0, 4000);
}

/** Content fingerprint: unchanged text + same model ⇒ no new embedding. */
export const contentHash = (text: string, model: string) => createHash('sha256').update(`${model}\n${text}`).digest('hex').slice(0, 24);

/** Unit-length vector (cosine similarity becomes a dot product). */
export function normalise(v: number[]): number[] {
  let s = 0;
  for (const x of v) s += x * x;
  const n = Math.sqrt(s) || 1;
  return v.map(x => x / n);
}

/** Stores a unit vector compactly: one signed byte per dimension (≈ 1 KB for 1024 dimensions). */
export function packVector(v: number[]): string {
  const u = normalise(v);
  const b = Buffer.alloc(u.length);
  for (let i = 0; i < u.length; i++) b.writeInt8(Math.max(-127, Math.min(127, Math.round(u[i] * 127))), i);
  return b.toString('base64');
}

export function unpackVector(s: string): Float32Array {
  const b = Buffer.from(s, 'base64');
  const out = new Float32Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) { out[i] = b.readInt8(i) / 127; n += out[i] * out[i]; }
  const k = Math.sqrt(n) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= k;
  return out;
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || !a.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
