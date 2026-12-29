import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { ensureHome } from "../src/config.js";
import { layOutNote } from "../src/note.js";
import { cleanHome, homeWithTwo } from "./helpers.js";

let home = "";
afterEach(() => cleanHome(home));

it("lays out labelled notes, leaves plain ones alone and refuses empty ones", () => {
  expect(layOutNote("Hello", "Plain text", {})).toEqual({ subject: "Hello", body: "Plain text" });
  expect(layOutNote("Copy", undefined, { label: "needs_someone", job: "lab-4", files: ["a.png", "b.png"], notes: "Two\nlines" })).toEqual({
    subject: "NEEDS SOMEONE | Copy",
    body: "Job: lab-4\nFiles: a.png, b.png\nNotes: Two\nlines",
  });
  expect(() => layOutNote("Empty", " ", { label: "job" })).toThrow("empty");
});

it("accepts labelled notes and replies on the command line", () => {
  home = homeWithTwo();
  ensureHome();
  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [path.resolve("dist/botbridge.cjs"), ...args], { encoding: "utf8", env: { ...process.env, BOTBRIDGE_HOME: home } });
    expect(result.stderr).toBe("");
    return JSON.parse(result.stdout);
  };
  const sent = run("send", "--from", "marvin", "--to", "data", "--subject", "Copy", "--label", "job", "--job", "lab-4", "--notes", "Use these.", "--no-wake");
  run("reply", "--for", "data", "--id", sent.id, "--label", "done", "--job", "lab-4", "--notes", "Finished.");
  expect(fs.readFileSync(path.join(home, "to-data.md"), "utf8")).toContain("| JOB | Copy\nJob: lab-4\nNotes: Use these.\n");
  expect(fs.readFileSync(path.join(home, "to-marvin.md"), "utf8")).toContain("| DONE | Re: Copy\nJob: lab-4\nNotes: Finished.\n");
});
