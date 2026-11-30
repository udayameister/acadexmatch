'use client';

import React, { useState } from 'react';
import { Loader2, MessagesSquare } from 'lucide-react';
import { aiCall } from '@/components/ai/AiGate';

interface Q { q: string; area: string; basis: string; lookFor: string }

/** Selection committee: AI interview questions for one applicant (from their papers and teaching). */
export default function InterviewQuestions({ appId }: { appId: string }) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { setQs((await aiCall<{ questions: Q[] }>('interview_questions', { appId })).questions); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5"><MessagesSquare className="w-4 h-4 text-brand-700" /> Interview questions (AI)</h4>
        <button onClick={go} disabled={busy} className="px-3 py-1.5 rounded-lg bg-brand-900 hover:bg-brand-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{qs ? 'Write new questions' : 'Suggest questions'}</button>
      </div>
      {err && <p className="text-xs text-crimson-700" role="alert">{err}</p>}
      {qs && (
        <ol className="space-y-2 text-sm list-decimal pl-5">
          {qs.map((q, i) => <li key={i}><span className="text-slate-900">{q.q}</span><span className="block text-xs text-slate-500">{q.area} · based on: {q.basis}</span><span className="block text-xs text-brand-900">Look for: {q.lookFor}</span></li>)}
        </ol>
      )}
      {!qs && <p className="text-xs text-slate-500">Subject questions for this applicant from their own papers, thesis and teaching subjects. Only academic details are sent to the AI.</p>}
    </div>
  );
}
