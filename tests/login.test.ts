import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { darwin } from "../src/platform/darwin.js";
import * as shared from "../src/platform/shared.js";

afterEach(() => vi.restoreAllMocks());

it("never touches the real Mac login when the home folder is a test one", async () => {
  const run = vi.spyOn(shared, "run");
  const userHome = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-login-"));
  const opts = { command: "/bin/echo", args: ["serve"], userHome, logFile: path.join(userHome, "log.txt"), env: process.env } as Parameters<typeof darwin.installAutostart>[0];
  expect((await darwin.installAutostart(opts)).registered).toBe(true);
  await darwin.uninstallAutostart(opts);
  expect((await darwin.autostartStatus(opts)).registered).toBe(false);
  expect(run).not.toHaveBeenCalled();
  fs.rmSync(userHome, { recursive: true, force: true });
});
