import { SamplerHub } from '../hub/SamplerHubService';
import { cleanHubLines } from './Logger';

//hub warnings attached per report
export const REPORT_HUB_LINES = 15;

const READ_TIMEOUT_MS = 5000;

//null when nothing to report
export async function loadHubWarnings(): Promise<string[] | null> {
  if (!SamplerHub.canReadHubLogs()) return null;
  try {
    const hub = await SamplerHub.getPairedHub();
    if (!hub) return null;
    //offline hub must not stall
    const lines = await Promise.race([
      SamplerHub.hubLogs(hub, 200),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), READ_TIMEOUT_MS)),
    ]);
    const problems = cleanHubLines(lines, REPORT_HUB_LINES, true);
    return problems.length ? problems : null;
  } catch {
    return null;
  }
}
