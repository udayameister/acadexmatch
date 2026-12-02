'use client';

import { CandidateTick } from '@/components/VerifiedTick';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { StorageService } from '@/lib/storage';
import { Application, ApplicationStage } from '@/types';
import ApplicantDetailModal from '@/components/ApplicantDetailModal';
import SelectionCommitteeModal from '@/components/SelectionCommitteeModal';
import InterviewScheduleModal from '@/components/InterviewScheduleModal';
import ApplicantListView from '@/components/ApplicantListView';
import OfferModal from '@/components/OfferModal';
import { 
  Briefcase, 
  Users, 
  Calendar, 
  CheckCircle2, 
  ArrowLeft, 
  ChevronRight, 
  Plus, 
  Filter, 
  Search, 
  Sparkles,
  Award
} from 'lucide-react';

const KANBAN_STAGES: { key: ApplicationStage; label: string; countColor: string }[] = [
  { key: 'applied', label: '1. Applied', countColor: 'bg-slate-200 text-slate-800' },
  { key: 'screening', label: '2. Screening', countColor: 'bg-brand-100 text-brand-800' },
  { key: 'eligible', label: '3. Eligible', countColor: 'bg-gold-100 text-gold-800' },
  { key: 'shortlisted', label: '4. Shortlisted', countColor: 'bg-purple-100 text-purple-800' },
  { key: 'interview_scheduled', label: '5. Interview', countColor: 'bg-brand-100 text-brand-800' },
  { key: 'committee_review', label: '6. Committee Review', countColor: 'bg-emerald-100 text-emerald-800' },
  { key: 'offer', label: '7. Offer Extended', countColor: 'bg-emerald-200 text-emerald-900' },
  { key: 'joined', label: '8. Joined', countColor: 'bg-green-200 text-green-900' },
];

export default function InstituteAtsKanbanPage() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [selectedScoreApp, setSelectedScoreApp] = useState<Application | null>(null);
  const [selectedScheduleApp, setSelectedScheduleApp] = useState<Application | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [detailApp, setDetailApp] = useState<Application | null>(null);
  const [showRejected, setShowRejected] = useState(false);
  const [view, setView] = useState<'board' | 'list'>('list');
  const [offerApp, setOfferApp] = useState<Application | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const say = (m: string) => { setNotice(m); setTimeout(() => setNotice(null), 4000); };
  const inviteToSlots = (ids: string[]) => {
    const jobIds = new Set(applications.filter(a => ids.includes(a.id)).map(a => a.jobId));
    const freeSlots = StorageService.getInterviewSlots().filter(s => jobIds.has(s.jobId) && !s.bookedByAppId).length;
    if (!freeSlots && !confirm('There are no free interview slots for these vacancies yet. Invite anyway? Add slots on the Interviews page so applicants can book.')) return;
    const r = StorageService.inviteToBookSlots(ids);
    say(r.success ? `Invited ${r.invited} applicant${r.invited === 1 ? '' : 's'} to book an interview slot.` : r.error || 'Could not invite.');
  };
  const isVerified = StorageService.getCurrentInstitute()?.verificationStatus === 'verified';

  useEffect(() => {
    setApplications(StorageService.getApplications());
    const handleUpdate = () => setApplications(StorageService.getApplications());
    window.addEventListener('acad-storage-updated', handleUpdate);
    return () => window.removeEventListener('acad-storage-updated', handleUpdate);
  }, []);

  const handleMoveStage = (appId: string, currentStage: ApplicationStage, direction: 'forward' | 'backward') => {
    const stageKeys = KANBAN_STAGES.map(s => s.key);
    const currentIdx = stageKeys.indexOf(currentStage);
    const nextIdx = direction === 'forward' ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < stageKeys.length) {
      const nextStage = stageKeys[nextIdx];
      StorageService.updateApplicationStage(appId, nextStage);
    }
  };

  const filteredApps = applications.filter(app => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      app.candidateName.toLowerCase().includes(q) ||
      app.jobTitle.toLowerCase().includes(q) ||
      app.id.toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full px-4 sm:px-8 lg:px-12 py-8 space-y-6">
      
      {/* Header Bar - Full Width */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1 font-medium">
            <Link href="/institute/dashboard" className="hover:text-brand-700 flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" /> Dashboard
            </Link>
            <span>/</span>
            <span className="text-brand-900 font-bold">Academic ATS</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-4xl font-bold text-slate-900">
            Applicant pipeline
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            Move candidates through screening, interview and committee review. {applications.filter(a => a.status === 'rejected').length} not selected.
          </p>
        </div>

        {/* Top Controls */}
        <div className="flex items-center gap-3">
          <Link href="/institute/matching" className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap">Match ranking</Link>
          <Link href="/institute/ai-shortlist" className="px-3.5 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-semibold whitespace-nowrap">AI shortlisting</Link>
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-800 shadow-sm">
            <Search className="w-4 h-4 text-brand-600 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search applicants..."
              className="bg-transparent text-xs text-slate-900 placeholder-slate-400 focus:outline-none w-36 sm:w-48 font-medium"
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showRejected} onChange={e => setShowRejected(e.target.checked)} className="accent-brand-700" />
            Show not selected
          </label>

          {isVerified && (
            <Link
              href="/institute/post-job"
              className="px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Post vacancy</span>
            </Link>
          )}
        </div>
      </div>

      {notice && <div className="fixed bottom-6 right-6 z-[60] px-4 py-3 rounded-xl bg-brand-950 text-white text-sm shadow-xl" role="status">{notice}</div>}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden" role="tablist" aria-label="View">
          {(['list', 'board'] as const).map(v => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`px-3.5 py-2 font-semibold ${view === v ? 'bg-brand-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>{v === 'list' ? 'List & shortlisting' : 'Board'}</button>
          ))}
        </div>
        <span className="flex-1" />
        <Link href="/institute/interviews" className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">Interview slots</Link>
        <Link href="/institute/selection" className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">Selection results</Link>
        <Link href="/institute/talent" className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">Talent search</Link>
        <Link href="/institute/reports" className="px-3 py-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">Reports</Link>
      </div>

      {view === 'list' && <ApplicantListView apps={filteredApps} onOpen={setDetailApp} onInvite={inviteToSlots} />}

      {/* 8-Stage Kanban Horizontal Scroll Area - Full Space */}
      {view === 'board' && (
      <div className="overflow-x-auto pb-6">
        <div className="flex items-start gap-4 min-w-[1700px]">
          
          {[...KANBAN_STAGES, ...(showRejected ? [{ key: 'rejected', label: 'Not selected', countColor: 'bg-crimson-100 text-crimson-700' }] : [])].map((stage) => {
            const stageApps = filteredApps.filter(a => a.status === stage.key);

            return (
              <div
                key={stage.key}
                className="w-72 bg-slate-100 rounded-3xl border border-slate-200 p-4 shrink-0 flex flex-col space-y-3 shadow-sm min-h-[600px]"
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="font-bold text-slate-900 text-xs truncate">
                    {stage.label}
                  </span>
                  <span className={`text-[12px] font-mono font-bold px-2 py-0.5 rounded-full ${stage.countColor}`}>
                    {stageApps.length}
                  </span>
                </div>

                {/* Column Cards */}
                <div className="space-y-3 flex-1 overflow-y-auto">
                  {stageApps.map((app) => (
                    <div
                      key={app.id}
                      className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-slate-300 transition space-y-3 text-xs"
                    >
                      {/* Candidate Name & Job */}
                      <div>
                        <div className="flex items-center justify-between">
                          <button onClick={() => setDetailApp(app)} className="font-bold text-slate-900 text-sm truncate hover:text-brand-700 text-left">
                            {app.candidateName} <CandidateTick userId={app.candidateId} size={15} />
                          </button>
                          <span className="text-[12px] font-bold font-mono bg-emerald-50 text-emerald-800 px-1.5 py-0.5 rounded border border-emerald-200">
                            {app.matchScore}% Fit
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5 font-medium">
                          {app.jobTitle}
                        </p>
                      </div>

                      {/* UGC Metrics */}
                      <div className="grid grid-cols-2 gap-1.5 p-2 rounded-xl bg-slate-50 text-[12px] text-slate-600 border border-slate-100">
                        <div className="truncate">Degree: <strong className="text-brand-900">{app.highestDegree || '—'}</strong></div>
                        <div>
                          {app.matchBreakdown.meetsMandatoryNetPhd
                            ? <strong className="text-emerald-700">Eligible</strong>
                            : <strong className="text-crimson-700">Criteria gap</strong>}
                        </div>
                      </div>

                      {/* Interview Badge if present */}
                      {app.interviewSlot && (
                        <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[12px] text-emerald-900">
                          Interview: <strong>{app.interviewSlot.date}</strong>
                        </div>
                      )}

                      {/* Committee Scores if present */}
                      {app.reviewerScores && app.reviewerScores.length > 0 && (
                        <div className="p-2 rounded-xl bg-purple-50 border border-purple-200 text-[12px] text-purple-900">
                          {app.reviewerScores.length} committee review{app.reviewerScores.length === 1 ? '' : 's'}
                        </div>
                      )}

                      {/* Quick Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-100 text-xs">
                        <button
                          onClick={() => setDetailApp(app)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition"
                        >
                          View
                        </button>

                        <button
                          onClick={() => setSelectedScoreApp(app)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition"
                        >
                          Score
                        </button>

                        <button
                          onClick={() => setSelectedScheduleApp(app)}
                          className="px-2 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-900 font-bold transition"
                        >
                          Interview
                        </button>

                        {(app.status === 'committee_review' || app.status === 'offer') && (
                          <button onClick={() => setOfferApp(app)} className="px-2 py-1 rounded-lg bg-gold-50 hover:bg-gold-100 text-gold-800 font-bold transition">
                            {app.offerDetails ? 'Offer ✓' : 'Offer'}
                          </button>
                        )}

                        {/* Move Stage arrows */}
                        <div className="flex items-center gap-1">
                          {stage.key !== 'applied' && stage.key !== 'rejected' && (
                            <button
                              onClick={() => handleMoveStage(app.id, app.status, 'backward')}
                              title="Move Back"
                              className="p-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 font-mono text-[12px]"
                            >
                              &larr;
                            </button>
                          )}
                          {stage.key !== 'joined' && stage.key !== 'rejected' && (
                            <button
                              onClick={() => handleMoveStage(app.id, app.status, 'forward')}
                              title="Advance Stage"
                              className="p-1 rounded bg-brand-900 text-white hover:bg-brand-800 font-mono text-[12px]"
                            >
                              &rarr;
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  {stageApps.length === 0 && (
                    <div className="h-32 flex items-center justify-center border-2 border-dashed border-slate-200 rounded-2xl text-xs text-slate-400 text-center p-2 font-medium">
                      No candidates in this stage
                    </div>
                  )}
                </div>
              </div>
            );
          })}

        </div>
      </div>
      )}

      {offerApp && <OfferModal app={offerApp} onClose={() => setOfferApp(null)} onDone={say} />}

      {detailApp && <ApplicantDetailModal application={detailApp} onClose={() => setDetailApp(null)} />}

      {/* Selection Committee Score Modal */}
      {selectedScoreApp && (
        <SelectionCommitteeModal
          application={selectedScoreApp}
          onClose={() => setSelectedScoreApp(null)}
          onScoreSubmitted={() => {
            setApplications(StorageService.getApplications());
          }}
        />
      )}

      {/* Interview Scheduler Modal */}
      {selectedScheduleApp && (
        <InterviewScheduleModal
          application={selectedScheduleApp}
          onClose={() => setSelectedScheduleApp(null)}
          onScheduled={() => {
            setApplications(StorageService.getApplications());
          }}
        />
      )}

    </div>
  );
}
