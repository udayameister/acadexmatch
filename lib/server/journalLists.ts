/*
 * Official journal lists (UGC-CARE and Scopus) uploaded by the administrator as CSV or Excel exports. Used to flag
 * journals in a researcher's ORCID record that are not on a list. Matching is by normalised title (and ISSN when
 * the work has one); nothing is guessed — without an uploaded list the check says it cannot tell.
 */
import { readJson, writeJson } from './persist';

export type ListKey = 'ugc' | 'scopus';
export const LIST_NAMES: Record<ListKey, string> = { ugc: 'UGC-CARE list', scopus: 'Scopus source list' };
interface List { uploadedAt: string; source: string; fileName: string; count: number; titles: string[]; issns: string[] }
type Lists = Partial<Record<ListKey, List>>;

export const normTitle = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const normIssn = (s: string) => s.toUpperCase().replace(/[^0-9X]/g, '');

let cache: { at: number; lists: Lists; sets: Partial<Record<ListKey, { t: Set<string>; i: Set<string> }>> } | null = null;
async function load() {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const lists = (await readJson<Lists>('journal-lists')) || {};
  const sets: Partial<Record<ListKey, { t: Set<string>; i: Set<string> }>> = {};
  for (const k of Object.keys(lists) as ListKey[]) sets[k] = { t: new Set(lists[k]!.titles), i: new Set(lists[k]!.issns) };
  cache = { at: Date.now(), lists, sets };
  return cache;
}

export async function journalListsInfo() {
  const { lists } = await load();
  return (Object.keys(LIST_NAMES) as ListKey[]).map(k => ({ key: k, name: LIST_NAMES[k], uploaded: !!lists[k], uploadedAt: lists[k]?.uploadedAt || '', source: lists[k]?.source || '', count: lists[k]?.count || 0 }));
}

/** true / false when the list is uploaded; null when it is not, so the page can say "not checked". */
export async function checkJournal(title: string, issn = ''): Promise<{ ugc: boolean | null; scopus: boolean | null }> {
  const { sets } = await load();
  const t = normTitle(title), i = normIssn(issn);
  const on = (k: ListKey) => (sets[k] ? sets[k]!.t.has(t) || (!!i && sets[k]!.i.has(i)) : null);
  return { ugc: on('ugc'), scopus: on('scopus') };
}

/**
 * Saves a list from rows (first row = header). The title column is the one named like "title", "journal" or
 * "source title"; ISSN columns are any named "issn" / "e-issn".
 */
export async function saveJournalList(key: ListKey, rows: (string | number | null)[][], meta: { source: string; fileName: string }): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const h = rows.findIndex(r => r.some(c => /title|journal/i.test(String(c ?? ''))));
  if (h < 0) return { ok: false, error: 'No column named "Title", "Journal title" or "Source title" was found in the first rows.' };
  const head = rows[h].map(c => String(c ?? '').toLowerCase());
  const tc = head.findIndex(c => /^(source title|journal title|title|journal name|name of the journal)/.test(c.trim())) >= 0 ? head.findIndex(c => /^(source title|journal title|title|journal name|name of the journal)/.test(c.trim())) : head.findIndex(c => /title|journal/.test(c));
  const ic = head.map((c, i) => (/issn/.test(c) ? i : -1)).filter(i => i >= 0);
  const titles = new Set<string>(), issns = new Set<string>();
  for (const r of rows.slice(h + 1)) {
    const t = normTitle(String(r[tc] ?? ''));
    if (t.length >= 3) titles.add(t);
    for (const i of ic) { const v = normIssn(String(r[i] ?? '')); if (v.length === 8) issns.add(v); }
  }
  if (titles.size < 10) return { ok: false, error: 'Fewer than 10 journal titles were found. Check that you uploaded the full list.' };
  const lists = (await readJson<Lists>('journal-lists')) || {};
  lists[key] = { uploadedAt: new Date().toISOString(), source: meta.source.slice(0, 300), fileName: meta.fileName.slice(0, 120), count: titles.size, titles: [...titles], issns: [...issns] };
  await writeJson('journal-lists', lists);
  cache = null;
  return { ok: true, count: titles.size };
}
