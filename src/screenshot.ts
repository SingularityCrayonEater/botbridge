import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "./config.js";
import { homePaths } from "./paths.js";
import { writeFileAtomic } from "./platform/shared.js";

/** Apps that hold passwords are never pictured. */
const PRIVATE_APPS = /1password|bitwarden|dashlane|keepass|keeper|keychain|lastpass|passwords|proton pass|securityagent/i;
const KEEP = 20;

export interface PictureNote {
  by: string;
  app: string;
  at: string;
}

export interface Window {
  id: string;
  app: string;
}

export interface Camera {
  find(app: string, skip: string[]): Window;
  capture(window: Window): Buffer;
}

export const screenshotsAvailable = (): boolean => process.platform === "darwin";

function helper(): string {
  const entry = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  const file = path.join(path.dirname(entry), "helpers", "macos", "front-window");
  if (!fs.existsSync(file)) throw new Error("The screenshot part of BotBridge is missing. Please install BotBridge again.");
  return file;
}

const macCamera: Camera = {
  find(app, skip) {
    const found = spawnSync(helper(), [app, ...skip], { encoding: "utf8", timeout: 10_000 });
    if (found.status === 3) {
      throw new Error("The Mac has not allowed screenshots yet. Ask the person to open System Settings, Privacy & Security, Screen & System Audio Recording, switch on this AI app (or BotBridge), then restart it.");
    }
    const [id, owner] = (found.stdout ?? "").trim().split("\t");
    if (found.status !== 0 || !/^\d+$/.test(id ?? "") || !owner) throw new Error(app ? `No open window was found for "${app}".` : "No open window was found.");
    return { id: id!, app: owner };
  },
  capture(window) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-picture-"));
    const file = path.join(dir, "window.jpg");
    try {
      spawnSync("/usr/sbin/screencapture", ["-x", "-o", "-t", "jpg", "-l", window.id, file], { timeout: 15_000 });
      if (!fs.existsSync(file)) throw new Error("The Mac could not take that picture.");
      spawnSync("/usr/bin/sips", ["-Z", "1600", "-s", "formatOptions", "70", file], { timeout: 15_000 });
      return fs.readFileSync(file);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
};

/** Who pictured which app, and when. The pictures themselves are not kept. */
export function pictureNotes(env: NodeJS.ProcessEnv = process.env): PictureNote[] {
  try {
    const notes = JSON.parse(fs.readFileSync(homePaths(env).pictureNotes, "utf8")) as unknown;
    return Array.isArray(notes) ? (notes as PictureNote[]) : [];
  } catch {
    return [];
  }
}

export function takeScreenshot(by: string, app: string, env: NodeJS.ProcessEnv = process.env, camera: Camera = macCamera): { app: string; jpeg: Buffer } {
  const config = loadConfig(env);
  if (!config.screenshots) throw new Error("Screenshots are switched off. The person can switch them on in the BotBridge window, under Settings.");
  if (config.paused) throw new Error("BotBridge is paused, so no picture was taken.");
  const own = config.agents[by]?.app ?? "";
  // Skip the AI's own window: the person is usually typing in it.
  const window = camera.find(app.trim(), app.trim() ? [] : ["BotBridge", own, own.replace(/ desktop$/i, "")].filter(Boolean));
  if (PRIVATE_APPS.test(window.app)) throw new Error(`${window.app} is private, so no picture was taken.`);
  const jpeg = camera.capture(window);
  const notes = [...pictureNotes(env), { by, app: window.app, at: new Date().toISOString() }].slice(-KEEP);
  writeFileAtomic(homePaths(env).pictureNotes, `${JSON.stringify(notes, null, 2)}\n`);
  return { app: window.app, jpeg };
}
