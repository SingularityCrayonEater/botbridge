import { darwin } from "./darwin.js";
import { linux } from "./linux.js";
import type { PlatformAdapter, PlatformId } from "./types.js";
import { win32 } from "./win32.js";

const adapters: Record<PlatformId, PlatformAdapter> = {
  darwin,
  win32,
  linux,
};

export function currentPlatformId(env: NodeJS.ProcessEnv = process.env): PlatformId {
  const override = env.BOTBRIDGE_PLATFORM;
  if (override === "darwin" || override === "win32" || override === "linux") return override;
  if (process.platform === "darwin" || process.platform === "win32" || process.platform === "linux") {
    return process.platform;
  }
  // Keep the door open for other platforms: treat unknown Unix like Linux paths.
  return "linux";
}

export function getPlatform(env: NodeJS.ProcessEnv = process.env): PlatformAdapter {
  return adapters[currentPlatformId(env)];
}

export function listPlatforms(): PlatformAdapter[] {
  return Object.values(adapters);
}

export type { PlatformAdapter, PlatformId, AutostartStatus } from "./types.js";
