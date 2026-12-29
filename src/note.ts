/** Optional parts of a message, for teams that like a set layout. */
export interface NoteFields {
  label?: string;
  job?: string;
  files?: string[] | string;
  deadline?: string;
  notes?: string;
}

const oneLine = (value: string | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

/** Lay a message out as "LABEL | subject" with Job, Files, Deadline and Notes lines. Plain messages are left alone. */
export function layOutNote(subject: string, body: string | undefined, fields: NoteFields): { subject: string; body: string } {
  const label = oneLine(fields.label?.replace(/_/g, " ")).toUpperCase();
  const job = oneLine(fields.job);
  const files = (Array.isArray(fields.files) ? fields.files : (fields.files ?? "").split(",")).map(oneLine).filter(Boolean).join(", ");
  const deadline = oneLine(fields.deadline);
  const notes = fields.notes ?? body ?? "";
  if (!notes.trim() && !job && !files && !deadline) throw new Error("The message is empty.");

  const lines = [job && `Job: ${job}`, files && `Files: ${files}`, deadline && `Deadline: ${deadline}`].filter(Boolean);
  if (lines.length > 0 && notes) lines.push(`Notes: ${notes}`);
  return {
    subject: label && !subject.toUpperCase().startsWith(`${label} |`) ? `${label} | ${subject}` : subject,
    body: lines.length > 0 ? lines.join("\n") : notes,
  };
}
