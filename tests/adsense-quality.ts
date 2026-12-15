/* Search-index rule for imported vacancies and the "Know before you apply" helpers. Run: npx tsx tests/adsense-quality.ts */
import assert from 'assert';
import { isIndexableJob, MIN_IMPORTED_DESCRIPTION } from '../lib/server/seo';
import { postsOf, isAicte, overviewFromFacts } from '../components/JobKnowBeforeApply';
import type { Job } from '../types';

const future = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
const base = { id: 'j', title: 'Assistant Professor – Physics', instituteName: 'Sample Arts and Science College', status: 'published', applicationDeadline: future, location: { city: 'Madurai', state: 'Tamil Nadu' }, specializationTags: [], payScale: {}, requiredQualifications: {} } as unknown as Job;

// Index rule
assert.equal(isIndexableJob(base), true, 'posted on AcadeXMatch → indexed');
assert.equal(isIndexableJob({ ...base, source: { url: 'x' } } as Job), false, 'imported, no description → not indexed');
assert.equal(isIndexableJob({ ...base, source: { url: 'x' }, description: 'x'.repeat(MIN_IMPORTED_DESCRIPTION) } as Job), true, 'imported with its own description → indexed');
assert.equal(isIndexableJob({ ...base, applicationDeadline: '2020-01-01' } as Job), false, 'expired → not indexed');
assert.equal(isIndexableJob({ ...base, status: 'closed' } as Job), false);

// Posts
assert.deepEqual(postsOf({ ...base, title: 'Professor, Associate Professor and Assistant Professor – CSE' } as Job), ['assistant', 'associate', 'professor']);
assert.deepEqual(postsOf({ ...base, title: 'Assistant Professors (Grade-II)' } as Job), ['assistant']);
assert.deepEqual(postsOf({ ...base, title: 'Professor of Practice – Management' } as Job), []);
assert.deepEqual(postsOf({ ...base, title: 'Faculty Recruitment', details: { postGroups: [{ group: null, items: ['Associate Professor', 'Professor'] }] } } as unknown as Job), ['associate', 'professor']);
// UGC vs AICTE
assert.equal(isAicte(base), false);
assert.equal(isAicte({ ...base, title: 'Assistant Professor – Mechanical Engineering', instituteName: 'Sample Institute of Technology' } as Job), true);
// Overview
const o = overviewFromFacts(base);
assert.match(o, /Sample Arts and Science College, Madurai, Tamil Nadu, has advertised the post of Assistant Professor – Physics\./);
assert.match(o, /Applications close on/);
console.log('adsense-quality: all checks passed');
