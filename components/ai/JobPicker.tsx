'use client';

import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { StorageService } from '@/lib/storage';
import { useStorageValue } from '@/lib/useAuth';
import type { Job } from '@/types';

/** Choose a vacancy: the candidate's tracked ones first, then search all open vacancies. */
export default function JobPicker({ value, onChange }: { value: string; onChange: (id: string, job: Job | null) => void }) {
  const jobs = useStorageValue<Job[]>(() => StorageService.getJobs(), []);
  const tracked = useStorageValue(() => StorageService.getMyTrackedJobs(), []);
  const [q, setQ] = useState('');
  const open = useMemo(() => jobs.filter(j => j.status === 'published'), [jobs]);
  const mine = useMemo(() => tracked.map(t => open.find(j => j.id === t.jobId)).filter((j): j is Job => !!j), [tracked, open]);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return mine.slice(0, 8);
    return open.filter(j => `${j.title} ${j.department || ''} ${j.instituteName} ${j.location.state || ''}`.toLowerCase().includes(s)).slice(0, 12);
  }, [q, open, mine]);
  const chosen = open.find(j => j.id === value) || jobs.find(j => j.id === value) || null;
  return (
    <div className="space-y-2">
      {chosen && (
        <div className="p-3 rounded-xl bg-brand-50 border border-brand-100 text-sm flex flex-wrap items-center justify-between gap-2">
          <span><strong className="text-slate-900">{chosen.title}</strong> · {chosen.instituteName}{chosen.location.state ? `, ${chosen.location.state}` : ''}</span>
          <button type="button" className="text-xs font-semibold text-brand-800" onClick={() => onChange('', null)}>Change</button>
        </div>
      )}
      {!chosen && (
        <>
          <label className="relative block"><span className="sr-only">Search vacancies</span><Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <input className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm" placeholder="Search vacancies by post, subject or institution" value={q} onChange={e => setQ(e.target.value)} />
          </label>
          {!q && !mine.length && <p className="text-xs text-slate-500">Type at least two letters, or open a vacancy and use its “AI cover letter” button.</p>}
          <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
            {hits.map(j => (
              <li key={j.id}><button type="button" onClick={() => onChange(j.id, j)} className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm"><span className="font-medium text-slate-900">{j.title}</span> <span className="text-slate-500">· {j.instituteName}{j.location.state ? `, ${j.location.state}` : ''}</span></button></li>
            ))}
            {q.trim().length >= 2 && !hits.length && <li className="px-3 py-2 text-sm text-slate-500">No open vacancy matches.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
