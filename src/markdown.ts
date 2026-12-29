export interface ParsedEntry {
  stamp: string;
  subject: string;
  body: string;
  raw: string;
}

const ENTRY = /(?:^|\n)## (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) \| ([^\n]*)\n([\s\S]*?)\n\n---(?:\n|$)/g;

export function formatStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Exact on-disk format used by the original BotBridge markdown mailboxes. */
export function formatMailboxEntry(stamp: string, subject: string, message: string): string {
  const body = message.replace(/\r\n/g, "\n").replace(/\n+$/g, "");
  const safeSubject = subject.replace(/\r?\n/g, " ").trim();
  return `\n## ${stamp} | ${safeSubject}\n${body}\n\n---\n`;
}

export function parseMailbox(text: string): ParsedEntry[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const entries: ParsedEntry[] = [];
  ENTRY.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ENTRY.exec(normalized)) !== null) {
    const stamp = match[1] ?? "";
    const subject = match[2] ?? "";
    const body = match[3] ?? "";
    entries.push({
      stamp,
      subject,
      body,
      raw: formatMailboxEntry(stamp, subject, body),
    });
  }
  return entries;
}

export function entryKey(stamp: string, subject: string, body: string): string {
  return `${stamp}\n${subject}\n${body}`;
}
