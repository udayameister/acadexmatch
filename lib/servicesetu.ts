/*
 * ServiceSetu (servicesetu.org) faculty listings → AcadeXMatch vacancies.
 *
 * Only the facts of each vacancy are kept: institution, posts, departments, location, advertisement number, dates,
 * pay and the institution's own links (notification PDF, careers page, application form). ServiceSetu's written
 * article, headline, images, logos and the names or e-mails of its staff are never copied or stored, and the
 * vacancy links to the institution, not to ServiceSetu.
 */
import { findState, splitLocation, lastDateFrom } from '@/lib/facultytick';
import type { Job, JobDetails } from '@/types';

export const SERVICESETU_API = 'https://app.servicesetu.org';
/** Faculty position codes used by servicesetu.org/jobs/faculty. */
export const SS_FACULTY_POSITIONS = [
  'assistant_professor', 'associate_professor', 'professor', 'lecturer', 'senior_lecturer', 'visiting_faculty', 'adjunct_faculty',
  'professor_of_practice', 'guest_faculty', 'chair-professor', 'temporary-faculty', 'adhoc-faculty', 'contractual-faculty', 'faculty-research',
];

/** The fields read from ServiceSetu's job list (everything else is ignored). */
export interface SsRawJob {
  id: string;
  title?: string;
  slug?: string;
  content?: string;
  field?: string[];
  position?: string[];
  location?: string;
  employer?: string;
  salary?: string | null;
  applicationDeadline?: string | null;
  applyNowLink?: string | null;
  isArchived?: boolean;
  approvalStatus?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ParsedSsJob { job: Job; issues: string[]; expired: boolean; isVacancy: boolean; notice: boolean }

const POSITION_LABEL: Record<string, string> = {
  assistant_professor: 'Assistant Professor', associate_professor: 'Associate Professor', professor: 'Professor', lecturer: 'Lecturer',
  senior_lecturer: 'Senior Lecturer', visiting_faculty: 'Visiting Faculty', adjunct_faculty: 'Adjunct Faculty', professor_of_practice: 'Professor of Practice',
  guest_faculty: 'Guest Faculty', 'chair-professor': 'Chair Professor', 'temporary-faculty': 'Temporary Faculty', 'adhoc-faculty': 'Ad hoc Faculty',
  'contractual-faculty': 'Contractual Faculty', 'faculty-research': 'Research Faculty',
};
const FIELD_LABEL: Record<string, string> = {
  engineering_technology: 'Engineering & Technology', data_science: 'Data Science', humanities: 'Humanities', social_sciences: 'Social Sciences',
  business_economics: 'Management & Economics', interdisciplinary: 'Interdisciplinary', sciences: 'Sciences', life_sciences: 'Life Sciences',
  medical_sciences: 'Medical Sciences', law: 'Law', education: 'Education', arts: 'Arts', pharmacy: 'Pharmacy', agriculture: 'Agriculture',
};
const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const label = (map: Record<string, string>, k: string) => map[k] || titleCase(k);

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', rupee: '₹' };
export function textOf(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/div|\/h\d)\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(1).replace(/^x/i, ''), /^#x/i.test(e) ? 16 : 10) || 32) : ENT[e.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}
const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s) : null);

/** Two-column fact rows ("Location | Mumbai, Maharashtra") from the listing's tables, label lower-cased. */
export function factRows(html: string): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const cells = [...tr.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(m => textOf(m[1]));
    if (cells.length !== 2 || !cells[0] || !cells[1]) continue;
    if (/^particulars?$/i.test(cells[0]) || /^details$/i.test(cells[1])) continue;
    out.push({ label: cells[0].toLowerCase().replace(/[:.]+$/, '').trim(), value: cells[1].slice(0, 400) });
  }
  return out;
}

const SOCIAL = /(^|\.)(linkedin|whatsapp|facebook|instagram|twitter|x|t|youtube|youtu|telegram)\.(com|me|be)$/i;
/** The institution's own links in the listing (never ServiceSetu's, social media or e-mail links). */
export function officialLinks(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href\s*=\s*"([^"]+)"/gi)) {
    const href = m[1].replace(/&amp;/g, '&').trim();
    let u: URL;
    try { u = new URL(href); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    if (/servicesetu\.org$/i.test(u.hostname) || /ufs\.sh$/i.test(u.hostname) || SOCIAL.test(u.hostname)) continue;
    if (!out.includes(u.href)) out.push(u.href);
  }
  return out.slice(0, 12);
}

const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, '') : null; } catch { return null; } };
const isoDay = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const NOTICE = /interview\s+(schedule|date|notice|list)|shortlist(ed)?\s+candidates|list of (shortlisted|eligible|selected)|\bresult\b|corrigendum|selected candidates|admit card|teaching skill presentation/i;

export function parseServiceSetuJob(raw: SsRawJob, opts: { today?: string } = {}): ParsedSsJob {
  const today = opts.today || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const html = raw.content || '';
  const rows = factRows(html);
  const one = (re: RegExp) => rows.find(r => re.test(r.label))?.value || null;
  const issues: string[] = [];

  // Institution: the full name from the fact table when given, else ServiceSetu's employer field.
  const tableInst = one(/^(institution|institute|organi[sz]ation|university|employer|name of (the )?(institution|organi[sz]ation))$/);
  const institution = clip((tableInst && tableInst.length <= 160 ? tableInst : null) || raw.employer?.trim() || null, 160);

  // Posts: the fact table's wording when short, else the position codes.
  const tablePosts = one(/^(positions?( detailed)?|posts?|designation|name of (the )?post)$/);
  const codePosts = (raw.position || []).map(p => label(POSITION_LABEL, p));
  const postsText = tablePosts && tablePosts.length <= 140 && !/^specializations?$/i.test(tablePosts) ? tablePosts : codePosts.join(', ');

  // Departments / disciplines: fact table, else ServiceSetu's subject fields.
  const deptText = one(/^(departments?|discipline|academic areas?|specialization|school|subject)$/);
  const departments = deptText ? deptText.split(/\s*[;,]\s*|\s+and\s+(?=[A-Z])/).map(s => s.trim()).filter(s => s.length > 1 && s.length <= 80).slice(0, 15) : [];
  const fieldTags = (raw.field || []).map(f => label(FIELD_LABEL, f));

  // Location: "Location" / "Job Location"; ServiceSetu's own location field is usually just "India".
  const locationText = one(/^(job )?location$|^place of posting$|^venue$/) || (raw.location && !/^india$/i.test(raw.location.trim()) ? raw.location : null);
  const loc = splitLocation(locationText);
  if (!loc.state) loc.state = findState(`${locationText || ''} ${institution || ''}`);

  const advt = clip(one(/^(advertisement|advt|notification)( reference)?( no| number| id)?\.?$|^original advertisement no$|^notification reference no$/), 80);
  const notificationDate = isoDay(lastDateFrom(one(/^(advertisement|notification)( release| published)?( date)?$|^original advertisement date$/)));
  const vacancies = one(/^(number of|total|no\.? of) (vacancies|posts|positions)$/);
  const total = vacancies?.match(/\d{1,4}/)?.[0] || null;

  // Dates: ServiceSetu's deadline field, else the table's last date.
  const lastDateRow = rows.find(r => /^(application deadline|last date|closing date)/.test(r.label));
  let deadline = isoDay(raw.applicationDeadline);
  if (!deadline && lastDateRow) deadline = lastDateFrom(lastDateRow.value);
  const rolling = !deadline && /rolling|until (the )?positions? (are|is) filled|open till filled/i.test(lastDateRow?.value || '');
  const deadlineText = deadline ? null : clip(lastDateRow?.value || (rolling ? 'Rolling advertisement: open until filled' : null), 160);
  if (!deadline) issues.push(rolling ? 'No fixed last date (rolling advertisement)' : 'Last date not found');
  const expired = !!deadline && deadline < today;

  const salary = clip(raw.salary?.trim() || one(/^(salary( range)?|pay( level| scale)?|remuneration|monthly remuneration|emoluments)$/), 160);
  const employment = clip(one(/^(employment|appointment|recruitment) type$|^tenure$|^contract duration$|^appointment (duration|period)$/), 120);
  const applyMode = clip(one(/^application mode$|^mode of application$/), 120);
  const qualification = clip(one(/^(minimum )?qualifications?$|^eligibility$/), 400);

  // Links: the institution's own, preferring the notification PDF.
  const links = officialLinks(html);
  const apply = raw.applyNowLink && /^https?:\/\//i.test(raw.applyNowLink) && !/servicesetu\.org/i.test(raw.applyNowLink) ? raw.applyNowLink : null;
  const notification = links.find(l => /\.pdf(\?|$)/i.test(l)) || null;
  const form = links.find(l => /forms\.gle|docs\.google\.com\/forms|apply|recruit|career|jobs?\b/i.test(l) && !/\.pdf(\?|$)/i.test(l)) || null;
  const website = links.find(l => !/\.pdf(\?|$)/i.test(l) && !/forms\.gle|docs\.google/i.test(l)) || null;
  const applicationLink = apply || form;
  const officialWebsite = website && hostOf(website) ? `https://${new URL(website).host}/` : null;
  if (!applicationLink && !notification && !website) issues.push('No official link: add the institution’s notification before publishing');

  const notice = NOTICE.test(raw.title || '') || NOTICE.test(rows.map(r => r.label).join(' '));
  if (notice) issues.push('Looks like an interview schedule or result notice, not a new vacancy');
  if (!institution) issues.push('Institution not found');

  const firstDept = departments.length === 1 ? departments[0] : null;
  const subject = firstDept || (departments.length ? null : fieldTags.length === 1 ? fieldTags[0] : null);
  const title = clip(`${postsText || 'Faculty'}${subject && !postsText.toLowerCase().includes(subject.toLowerCase()) ? ` – ${subject}` : ''}`, 200)!;
  const instKey = (hostOf(officialWebsite || applicationLink || notification) || (institution || 'servicesetu').toLowerCase()).replace(/[^a-z0-9]+/gi, '');
  const posts = postsText.split(/\s*[;,]\s*|\s+and\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean).slice(0, 12);

  const details: JobDetails = {
    hiringOrganization: institution,
    ...(posts.length > 1 ? { postGroups: [{ group: null, items: posts }] } : {}),
    ...(departments.length ? { departmentGroups: [{ group: null, items: departments }] } : {}),
    ...(total ? { numberOfPosts: total } : {}),
    ...(qualification ? { qualifications: [{ post: null, text: qualification }] } : {}),
    ...(employment ? { employmentType: employment } : {}),
    salaryText: salary,
    locationText,
    ...(notificationDate ? { notificationDate } : {}),
    ...(lastDateRow ? { lastDateText: clip(lastDateRow.value, 160) } : {}),
    ...(applyMode ? { howToApply: applyMode } : {}),
    applicationLink,
    officialWebsite,
    notificationLink: notification,
  };

  const job: Job = {
    id: `ss-${raw.id}`,
    instituteId: `inst-${instKey}`,
    instituteName: institution || 'Institution not stated',
    instituteShortName: institution?.match(/\(([A-Z][A-Za-z.&]{1,10})\)/)?.[1] || (institution || '').split(',')[0] || 'Institution',
    instituteLogo: '',
    instituteType: null,
    title,
    designation: null,
    department: firstDept,
    specializationTags: [...new Set([...departments, ...fieldTags].map(d => d.replace(/\s*\([^)]*\)\s*/g, ' ').trim()).filter(t => t.length > 1 && t.length <= 40))].slice(0, 12),
    advertisementNumber: advt,
    location: loc,
    payScale: { cpcBand: salary, entryPay: null, grossMonthlyEstimated: null, allowances: [] },
    requiredQualifications: {
      minDegree: qualification, netSletMandatory: null, phdNorms: null, minExperienceYears: null, experienceText: null,
      minUgcCarePubs: null, ugcRegulationsYear: null, specializationRequirements: [],
    },
    reservationCategory: null,
    applicationDeadline: deadline,
    deadlineText,
    status: 'published',
    isClaimedByInstitute: false,
    screeningQuestions: [],
    selectionProcess: [],
    description: null,
    responsibilities: [],
    benefits: [],
    postedAt: (raw.createdAt || today).slice(0, 10),
    applicantCount: 0,
    featured: false,
    ...(applicationLink || notification || officialWebsite ? { externalApplyUrl: (applicationLink || notification || officialWebsite)! } : {}),
    // The vacancy points to the institution, never to ServiceSetu.
    source: {
      url: officialWebsite || applicationLink || notification || '',
      pageTitle: null, extractedAt: today, rawText: null, numberOfPosts: total, salaryText: salary, kind: 'aggregator', siteName: null,
    },
    details,
  };
  return { job, issues, expired, isVacancy: !!institution && (!!postsText || codePosts.length > 0), notice };
}
