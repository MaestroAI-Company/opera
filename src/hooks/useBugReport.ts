import { useCallback, useMemo, useRef, useState } from 'react';
import { openExternalUrl } from '../services/ai/utils/openExternalUrl';
import { buildBody, buildIssueUrl, buildTitle, type ReportPayload } from '../services/github/GitHubIssues';
import { clearPendingCrash, type Crash } from '../services/logging/CrashReporter';
import { loadHubWarnings } from '../services/logging/HubLogs';
import { getRelevantLogs } from '../services/logging/Logger';
import { getReportContext, type ReportArea } from '../services/logging/ReportContext';
import { t } from '../i18n';
import { copyScreenshot } from '../services/logging/ReportScreenshot';
import { collectRawLogs, settingsInWindow } from '../services/settingsWindow';

export type NotifyFn = (title: string, message: string, buttons?: { text: string; onPress: () => void }[]) => void;

//log lines attached per report
export const REPORT_LOG_LINES = 20;

//shared by shake sheet and settings
export function useBugReport(notify: NotifyFn) {
  const [area, setArea] = useState<ReportArea>('other');
  const [goal, setGoal] = useState('');
  const [happened, setHappened] = useState('');
  const [attachLogs, setAttachLogs] = useState(true);
  const [attachContext, setAttachContext] = useState(true);
  const [crash, setCrash] = useState<Crash | null>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  //preview matches what is sent
  const [recentLogs, setRecentLogs] = useState<string[]>([]);
  const [hubLogs, setHubLogs] = useState<string[] | null>(null);
  //null follows the area
  const [hubChoice, setHubChoice] = useState<boolean | null>(null);
  //stale answers are dropped
  const request = useRef(0);

  const reset = useCallback((pendingCrash: Crash | null = null, shot: string | null = null) => {
    setArea('other');
    setGoal('');
    setHappened('');
    setAttachLogs(true);
    setAttachContext(true);
    setCrash(pendingCrash);
    setScreenshot(shot);
    //crash ships its own captured logs
    setRecentLogs(pendingCrash ? pendingCrash.logs : getRelevantLogs(REPORT_LOG_LINES));
    const id = ++request.current;
    setHubLogs(null);
    setHubChoice(null);
    //settings window asks chat window
    if (!pendingCrash && settingsInWindow) {
      collectRawLogs().then((raw) => {
        if (id === request.current) setRecentLogs(getRelevantLogs(REPORT_LOG_LINES, raw));
      });
    }
    loadHubWarnings().then((lines) => {
      if (id === request.current) setHubLogs(lines);
    });
  }, []);

  const attachHubLogs = hubChoice ?? area === 'sampler';

  const payload = useMemo<ReportPayload>(() => ({
    area,
    goal,
    happened,
    crash,
    logs: attachLogs ? recentLogs : null,
    hubLogs: attachHubLogs ? hubLogs : null,
    context: attachContext ? getReportContext(area) : null,
  }), [area, goal, happened, crash, attachLogs, recentLogs, attachHubLogs, hubLogs, attachContext]);

  //a crash report is sendable without text
  const canSend = goal.trim().length > 0 || happened.trim().length > 0 || !!crash;

  const preview = useMemo(() => `${buildTitle(payload)}\n\n${buildBody(payload)}`, [payload]);

  const send = useCallback(async (onSent?: () => void) => {
    if (!canSend) return;
    //clipboard set before github opens
    if (screenshot) await copyScreenshot(screenshot);
    openExternalUrl(buildIssueUrl(payload)).catch(() => notify(t('bugReport.githubFailed.title'), t('bugReport.githubFailed.message')));
    if (crash) clearPendingCrash();
    reset();
    onSent?.();
  }, [canSend, screenshot, payload, crash, notify, reset]);

  const deleteCrash = useCallback((onDeleted?: () => void) => {
    clearPendingCrash();
    reset();
    onDeleted?.();
  }, [reset]);

  return {
    area, setArea,
    goal, setGoal,
    happened, setHappened,
    attachLogs, setAttachLogs,
    attachContext, setAttachContext,
    logCount: recentLogs.length,
    hubLogCount: hubLogs?.length ?? 0,
    attachHubLogs, setAttachHubLogs: setHubChoice,
    crash,
    screenshot, setScreenshot,
    canSend, send, reset, deleteCrash,
    preview,
  };
}
