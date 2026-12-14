const MAX_LINES = 2000;

type Level = "log" | "warn" | "error";

const buffer: string[] = [];
let installed = false;

//errors serialize to {} through json
function format(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) {
    const cause = (value as { cause?: unknown }).cause;
    const stack = value.stack ? `\n${value.stack}` : "";
    return `${value.name}: ${value.message}${cause ? ` (cause: ${format(cause)})` : ""}${stack}`;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function push(level: Level, args: unknown[]) {
  const text = args.map(format).join(" ");
  buffer.push(`${new Date().toISOString()} [${level}] ${text}`);
  if (buffer.length > MAX_LINES) buffer.shift();
}

//reports ship earlier console output
export function installLogger() {
  if (installed) return;
  installed = true;
  (["log", "warn", "error"] as Level[]).forEach((level) => {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      push(level, args);
      original(...args);
    };
  });
}

//short hash keeps servers anonymous
function hostTag(host: string): string {
  let hash = 0;
  for (let i = 0; i < host.length; i++) hash = (hash * 31 + host.charCodeAt(i)) | 0;
  //low bits avoid ip collisions
  return Math.abs(hash).toString(36).slice(-4);
}

//anonymize urls for public reports
function redactUrls(line: string): string {
  return line.replace(/\bhttps?:\/\/\S+/gi, (match) => {
    //strip trailing punctuation from url
    const trailing = match.match(/[:,.;)\]]+$/)?.[0] ?? "";
    const url = match.slice(0, match.length - trailing.length);
    const scheme = url.slice(0, url.indexOf("//") + 2);
    const rest = url.slice(scheme.length);
    const authority = rest.split(/[/?#]/)[0];
    const path = rest.slice(authority.length).split(/[?#]/)[0];
    //strip creds and query params
    const host = authority.split("@").pop() ?? authority;
    const port = host.match(/:\d+$/)?.[0] ?? "";
    const query = rest.length > authority.length + path.length ? "?…" : "";
    return `${scheme}host-${hostTag(host.slice(0, host.length - port.length))}${port}${path}${query}${trailing}`;
  });
}

//warnings printed on every launch
const NOISE = [
  /Linking found multiple possible URI schemes/,
  /ImageBackground is deprecated/,
];

//huge lines would eat the report
const MAX_LINE = 400;

//public reports must hide private data
export function redact(text: string): string {
  return redactUrls(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b(sk|pk|rk|hf|ghp|gho|xox[bp])[-_][\w-]{8,}/gi, "$1-[masked]")
    .replace(/\b(bearer)\s+[\w.~+/=-]{8,}/gi, "$1 [masked]")
    .replace(/(\/Users\/|\/home\/|[A-Z]:\\Users\\)[^/\\\s]+/g, "$1[user]")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "[ip]")
    //endpoint ids are 64 hex characters
    .replace(/\b[0-9a-f]{32,}\b/gi, (id) => `${id.slice(0, 6)}…`);
}

//build paths repeat on every frame
export function shortenPaths(text: string): string {
  return text.replace(/([\s(])[^\s()]*[/\\]([^\s()/\\]+:\d+:\d+)/g, "$1$2");
}

function clean(line: string): string {
  const text = shortenPaths(redact(line));
  return text.length > MAX_LINE ? `${text.slice(0, MAX_LINE)}…` : text;
}

//repeated lines collapse with a count
function dedupe(lines: string[]): string[] {
  const out: string[] = [];
  let count = 1;
  for (let i = 0; i < lines.length; i++) {
    //timestamps differ between repeats
    const body = lines[i].replace(/^\S+ /, "");
    if (body === lines[i + 1]?.replace(/^\S+ /, "")) {
      count++;
      continue;
    }
    out.push(count > 1 ? `${lines[i]} ×${count}` : lines[i]);
    count = 1;
  }
  return out;
}

//post error share of window
const TAIL_RATIO = 4;

//copy of the raw buffer
export function rawLogs(): string[] {
  return [...buffer];
}

//newest lines cleaned for sharing
export function recentLogs(limit: number, source: string[] = buffer): string[] {
  return dedupe(source.filter((line) => !NOISE.some((re) => re.test(line))).map(clean)).slice(-limit);
}

//level follows the timestamp
const HUB_PROBLEM = /^\S+\s+(WARN|ERROR)\s/;

//hub lines cleaned for sharing
export function cleanHubLines(lines: string[], limit: number, onlyProblems = false): string[] {
  const kept = onlyProblems ? lines.filter((line) => HUB_PROBLEM.test(line)) : lines;
  return dedupe(kept.map(clean)).slice(-limit);
}

//context lines around last error
export function getRelevantLogs(limit: number, source: string[] = buffer): string[] {
  const lines = source.filter((line) => !NOISE.some((re) => re.test(line))).map(clean);
  let errorAt = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].includes("[error]")) {
      errorAt = i;
      break;
    }
  }
  if (errorAt === -1) return dedupe(lines.slice(-limit));

  const tail = Math.min(lines.length - errorAt - 1, Math.floor(limit / TAIL_RATIO));
  const end = errorAt + 1 + tail;
  return dedupe(lines.slice(Math.max(0, end - limit), end));
}
