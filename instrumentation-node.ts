import { applySettingsChanges } from './lib/server/settingsChanges';
import { maybeRunDaily } from './lib/server/scrapeQueue';
import { maybeRunFacultyTickDaily } from './lib/server/facultytickEngine';
import { maybeRunFacultyPlusDaily } from './lib/server/facultyplusEngine';
import { maybeRunServiceSetuDaily } from './lib/server/servicesetuEngine';
import { processAmbassadorRewards } from './lib/server/ambassadors';
import { pruneOldResumeData } from './lib/server/resumes';
import { runFinder, sendDue, runAutopilot } from './lib/server/outreach';
import { runTeacherFinder, teacherSendDue } from './lib/server/teacherOutreach';
import { claimSendDue } from './lib/server/claimOutreach';
import { maybeSendDigest } from './lib/server/newPostDigest';
import { smsConfigured, smsProvider } from './lib/server/sms';
import { configuredProviders } from './lib/server/oidc';
import { emailConfigured } from './lib/server/mailer';
import { sendRenewalReminders, reconcilePayments } from './lib/server/payments';
import { runJobAlerts } from './lib/server/jobAlerts';
import { runExpiryCheck, sendExpiryReminders } from './lib/server/expiry';
import { processQueue, queueHealth } from './lib/server/notifications';
import { sendDeadlineReminders } from './lib/server/deadlineReminders';
import { sendInterviewReminders, pruneOldSlots } from './lib/server/notify';

const g = globalThis as unknown as { __acadScheduler?: boolean; __acadConfigLogged?: boolean; __acadSettingsChanges?: boolean };

// One-time settings changes (e.g. new event listing prices), applied once and recorded.
if (!g.__acadSettingsChanges) {
  g.__acadSettingsChanges = true;
  applySettingsChanges().then(a => { if (a.length) console.log(`[AcadeXMatch] Settings updated: ${a.join(', ')}`); }).catch(err => console.error('[AcadeXMatch] Settings change error', err));
}

// One line at start-up saying which sign-in and message providers are switched on (no secrets).
if (!g.__acadConfigLogged) {
  g.__acadConfigLogged = true;
  const on = (v?: string) => !!(v && v.trim());
  const problems: string[] = [];
  if (!on(process.env.AUTH_SECRET) || (process.env.AUTH_SECRET || '').length < 32) problems.push('AUTH_SECRET missing or shorter than 32 characters (Google/Microsoft sign-ins in progress and SMS codes stop working after a restart)');
  if (on(process.env.SMS_PROVIDER) && !smsConfigured()) problems.push(`SMS_PROVIDER=${process.env.SMS_PROVIDER} is set but its keys are incomplete, so SMS is off`);
  if (on(process.env.GOOGLE_CLIENT_ID) !== on(process.env.GOOGLE_CLIENT_SECRET)) problems.push('Google sign-in needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
  if (on(process.env.MICROSOFT_CLIENT_ID) !== on(process.env.MICROSOFT_CLIENT_SECRET)) problems.push('Microsoft sign-in needs both MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET');
  console.log(`[AcadeXMatch] Sign-in: password${smsConfigured() ? `, SMS (${smsProvider()})` : ''}${configuredProviders().map(p => `, ${p}`).join('')} · Email: ${emailConfigured() ? 'on' : 'off (messages are only recorded)'}`);
  for (const p of problems) console.warn(`[AcadeXMatch] Configuration: ${p}`);
}

if (process.env.ACAD_DISABLE_SCHEDULER !== '1' && !g.__acadScheduler) {
  g.__acadScheduler = true;
  const tick = () => {
    maybeRunDaily().catch(err => console.error('[AcadeXMatch] Daily scrape error', err));
    maybeRunFacultyTickDaily().catch(err => console.error('[AcadeXMatch] FacultyTick scrape error', err));
    maybeRunFacultyPlusDaily().catch(err => console.error('[AcadeXMatch] FacultyPlus scrape error', err));
    maybeRunServiceSetuDaily().catch(err => console.error('[AcadeXMatch] ServiceSetu import error', err));
    processAmbassadorRewards().catch(err => console.error('[AcadeXMatch] Ambassador rewards error', err));
    maybeSendDigest().catch(err => console.error('[AcadeXMatch] New-post email error', err));
    // College outreach: continue the contact finder after a restart, and send the running campaign within its daily limit.
    runFinder().catch(err => console.error('[AcadeXMatch] Outreach finder error', err));
    // Automatic mode: daily website visits and a batch prepared for the administrator's approval (never sends by itself).
    runAutopilot().catch(err => console.error('[AcadeXMatch] Outreach automatic mode error', err));
    sendDue().catch(err => console.error('[AcadeXMatch] Outreach sending error', err));
    // Teacher invitations: continue the faculty-page finder after a restart; send within the daily limit while switched on.
    runTeacherFinder().catch(err => console.error('[AcadeXMatch] Teacher finder error', err));
    teacherSendDue().catch(err => console.error('[AcadeXMatch] Teacher invitation error', err));
    // "Claim your listing": colleges whose imported vacancies have been live a few days (when switched on).
    claimSendDue().catch(err => console.error('[AcadeXMatch] Claim outreach error', err));
    sendRenewalReminders().catch(err => console.error('[AcadeXMatch] Renewal reminder error', err));
    reconcilePayments().catch(err => console.error('[AcadeXMatch] Payment check error', err));
    // Semantic matching: embed new or changed vacancies and profiles (only when a model server is configured).
    import('./lib/server/embeddings').then(m => m.syncEmbeddings({ max: 200 })).then(r => { if (r.ok && (r.jobs.embedded || r.candidates.embedded)) console.log(`[AcadeXMatch] Embeddings: ${r.jobs.embedded} vacancies, ${r.candidates.embedded} profiles (${r.model})`); else if (!r.ok && r.error && !/not configured/i.test(r.error)) console.warn(`[AcadeXMatch] Embeddings: ${r.error}`); }).catch(err => console.error('[AcadeXMatch] Embedding sync error', err));
    // Close expired vacancies first so alerts never include them.
    runExpiryCheck()
      .catch(err => console.error('[AcadeXMatch] Expiry check error', err))
      .finally(() => {
        runJobAlerts().catch(err => console.error('[AcadeXMatch] Job alert error', err));
        sendDeadlineReminders().catch(err => console.error('[AcadeXMatch] Deadline reminder error', err));
        sendInterviewReminders().catch(err => console.error('[AcadeXMatch] Interview reminder error', err));
        sendExpiryReminders().catch(err => console.error('[AcadeXMatch] Expiry reminder error', err));
        pruneOldSlots().catch(() => undefined);
      });
  };
  setTimeout(tick, 30_000); // shortly after start-up
  // Email queue: send due messages and retries every minute; warn in the log if many fail.
  setInterval(() => { processQueue().catch(err => console.error('[AcadeXMatch] Email queue error', err)); }, 60_000);
  setInterval(() => { queueHealth().catch(() => undefined); }, 60 * 60_000);
  setInterval(tick, 10 * 60_000); // then check every 10 minutes
  // Resume checker retention: remove analyses older than the administrator's retention period, daily.
  const prune = () => { pruneOldResumeData().catch(err => console.error('[AcadeXMatch] Resume retention error', err)); };
  setTimeout(prune, 5 * 60_000);
  setInterval(prune, 24 * 3600_000);
  // Search engines (IndexNow: Bing, Yahoo, DuckDuckGo, Yandex, Seznam, Naver, Yep): send new or changed public pages
  // hourly (new vacancies, events, institutions, blog posts that just went live). Only the live site submits.
  const searchEngines = () => {
    import('./lib/server/indexnow')
      .then(m => m.sync({ reason: 'Hourly check' }))
      .then(r => { if (r.submitted) console.log(`[AcadeXMatch] IndexNow: submitted ${r.submitted} page(s)`); })
      .catch(err => console.error('[AcadeXMatch] IndexNow error', err));
  };
  setTimeout(searchEngines, 3 * 60_000);
  setInterval(searchEngines, 60 * 60_000);
}
