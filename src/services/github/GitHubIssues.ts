import type { Crash } from '../logging/CrashReporter';
import { redact, shortenPaths } from '../logging/Logger';
import { AREA_TAGS, type ReportArea } from '../logging/ReportContext';

const OWNER = 'MaestroAI-Company';
const REPO = 'opera';

//github caps prefill url length
const MAX_BODY = 6000;

//stack only useful near app frames
const MAX_STACK = 1500;

//labeler spots reports sent from opera
const MARKER = '<!-- opera-report -->';

export interface ReportPayload {
  area: ReportArea;
  goal: string;
  happened: string;
  logs: string[] | null;
  hubLogs?: string[] | null;
  context: string[] | null;
  crash?: Crash | null;
}

function block(summary: string, content: string): string {
  return `<details><summary>${summary}</summary>\n\n\`\`\`\n${content}\n\`\`\`\n\n</details>`;
}

export function buildBody(payload: ReportPayload): string {
  const parts: string[] = [];
  const goal = redact(payload.goal.trim());
  const happened = redact(payload.happened.trim());
  if (goal) parts.push(`**Trying to**\n${goal}`);
  if (happened) parts.push(`**Instead**\n${happened}`);
  if (!parts.length) parts.push('_No description provided._');

  if (payload.crash) {
    const stack = shortenPaths(redact(payload.crash.stack)).slice(0, MAX_STACK);
    const version = payload.crash.version ? ` on Opera ${payload.crash.version}` : '';
    parts.push(`**Crashed at** ${payload.crash.at}${version}`);
    parts.push(block('Stack trace', `${redact(payload.crash.message)}\n\n${stack}`));
  }

  if (payload.context?.length) parts.push(block('Context', payload.context.join('\n')));

  //trim logs so body fences stay closed
  const hub = payload.hubLogs?.length ? payload.hubLogs : null;
  const room = MAX_BODY - parts.join('\n\n').length - MARKER.length - 60 - (hub ? 60 : 0);
  //hub keeps a third
  const hubRoom = hub ? Math.floor(room / 3) : 0;
  const fit = (lines: string[], size: number) => {
    const text = lines.join('\n');
    return text.length > size ? `_truncated_\n${text.slice(-size)}` : text;
  };
  if (payload.logs?.length && room - hubRoom > 0) {
    parts.push(block(payload.crash ? 'Logs before the crash' : 'Logs', fit(payload.logs, room - hubRoom)));
  }
  if (hub && hubRoom > 0) parts.push(block('Sampler-Hub logs', fit(hub, hubRoom)));
  parts.push(MARKER);
  return parts.join('\n\n');
}

export function buildTitle(payload: ReportPayload): string {
  const line = (text: string) => redact(text.trim().split('\n')[0]);
  const crash = payload.crash ? `Crash: ${line(redact(payload.crash.message))}` : '';
  const text = line(payload.happened) || (crash ? '' : line(payload.goal)) || crash || 'Bug report';
  const title = `[${AREA_TAGS[payload.area]}] ${crash && text !== crash ? `${crash} · ${text}` : text}`;
  return title.length > 90 ? `${title.slice(0, 90)}...` : title;
}

//user submits the issue himself
export function buildIssueUrl(payload: ReportPayload): string {
  const params = new URLSearchParams({
    title: buildTitle(payload),
    body: buildBody(payload),
  });
  return `https://github.com/${OWNER}/${REPO}/issues/new?${params.toString()}`;
}
