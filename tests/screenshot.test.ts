import { afterEach, expect, it } from "vitest";
import { ensureHome, saveConfig } from "../src/config.js";
import { pictureNotes, takeScreenshot, type Camera } from "../src/screenshot.js";
import { cleanHome, homeWithTwo } from "./helpers.js";

let home = "";
afterEach(() => cleanHome(home));

it("only pictures a window when allowed, never a password app, and says who looked", () => {
  home = homeWithTwo();
  let taken = 0;
  let front = "Microsoft Edge";
  let skipped: string[] = [];
  const camera: Camera = {
    find: (_app, skip) => ((skipped = skip), { id: "1", app: front }),
    capture: () => ((taken += 1), Buffer.from("jpeg")),
  };
  const look = (app = "") => takeScreenshot("marvin", app, process.env, camera);
  const set = (change: object) => saveConfig({ ...ensureHome(), ...change });

  expect(() => look()).toThrow("switched off");
  set({ screenshots: true, paused: true });
  expect(() => look()).toThrow("paused");
  set({ paused: false });
  for (front of ["1Password", "Passwords", "Keychain Access"]) expect(() => look(front)).toThrow("private");
  expect(taken).toBe(0);

  front = "Microsoft Edge";
  expect(look().app).toBe("Microsoft Edge");
  expect(skipped).toContain("Claude");
  expect(pictureNotes()).toMatchObject([{ by: "marvin", app: "Microsoft Edge" }]);
});
