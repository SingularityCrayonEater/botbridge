import { describe, expect, it } from "vitest";
import { formatMailboxEntry, parseMailbox } from "../src/markdown.js";

describe("legacy markdown mailbox format", () => {
  it("appends the exact historical format", () => {
    const entry = formatMailboxEntry("2026-12-29 20:51", "Hello Data", "Please read the notes.");
    expect(entry).toBe("\n## 2026-12-29 20:51 | Hello Data\nPlease read the notes.\n\n---\n");
  });

  it("parses entries other tools append", () => {
    const file = [
      "",
      "## 2026-04-01 09:05 | First",
      "One",
      "",
      "---",
      "",
      "## 2026-04-01 09:06 | Second",
      "Two lines",
      "of text",
      "",
      "---",
      "",
    ].join("\n");
    const parsed = parseMailbox(file);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ stamp: "2026-04-01 09:05", subject: "First", body: "One" });
    expect(parsed[1]).toMatchObject({ stamp: "2026-04-01 09:06", subject: "Second", body: "Two lines\nof text" });
  });

  it("round-trips a parsed entry back to the same bytes", () => {
    const entry = formatMailboxEntry("2026-01-02 03:04", "Subject", "Body");
    const parsed = parseMailbox(entry);
    expect(parsed[0]?.raw).toBe(entry);
  });
});
