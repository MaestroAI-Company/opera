import { downloadCodeFile } from '../codeDownload';

export function logsFileName(prefix: string): string {
  return `${prefix}-${new Date().toISOString().slice(0, 10)}.log`;
}

//false when the user cancels
export function exportLogs(header: string, lines: string[], fileName: string): Promise<boolean> {
  return downloadCodeFile(`${header}\n${lines.join('\n')}\n`, 'log', fileName);
}
