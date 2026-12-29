import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { withHomeLock } from "./lock.js";
import { homePaths } from "./paths.js";

/** After this long without an update, another AI may take a job over. */
const STALE_MS = 24 * 60 * 60 * 1000;
const KEEP_DONE = 20;

export interface TeamJob {
  job: string;
  owner: string;
  since: string;
  doneAt?: string;
  result?: string;
}

function readJobs(env: NodeJS.ProcessEnv): TeamJob[] {
  try {
    const jobs = JSON.parse(fs.readFileSync(homePaths(env).teamFile, "utf8")) as unknown;
    return Array.isArray(jobs) ? (jobs as TeamJob[]) : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error("BotBridge could not read the team's job list (team.json).");
  }
}

function writeJobs(jobs: TeamJob[], env: NodeJS.ProcessEnv): void {
  const file = homePaths(env).teamFile;
  const open = jobs.filter((job) => !job.doneAt);
  const done = jobs.filter((job) => job.doneAt).slice(-KEEP_DONE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(draft, `${JSON.stringify([...done, ...open], null, 2)}\n`, "utf8");
  fs.renameSync(draft, file);
}

function tidy(value: string, max: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const stale = (job: TeamJob) => Date.now() - Date.parse(job.since) > STALE_MS;

/** Jobs under way and recently finished, with the names the person chose. */
export function teamJobs(env: NodeJS.ProcessEnv = process.env): Array<TeamJob & { ownerName: string; mayBeAbandoned: boolean }> {
  const { agents } = loadConfig(env);
  return readJobs(env).map((job) => ({
    ...job,
    ownerName: agents[job.owner]?.friendlyName ?? job.owner,
    mayBeAbandoned: !job.doneAt && stale(job),
  }));
}

export async function claimJob(owner: string, name: string, env: NodeJS.ProcessEnv = process.env): Promise<TeamJob> {
  const job = tidy(name, 120);
  if (!job) throw new Error("Give the job a short name.");
  return withHomeLock(() => {
    const jobs = readJobs(env);
    const taken = jobs.find((item) => !item.doneAt && same(item.job, job));
    if (taken && taken.owner !== owner && !stale(taken)) {
      const ownerName = loadConfig(env).agents[taken.owner]?.friendlyName ?? taken.owner;
      throw new Error(`${ownerName} is already doing "${taken.job}". Message ${ownerName} to offer help instead of starting it again.`);
    }
    const claimed: TeamJob = { job: taken?.job ?? job, owner, since: new Date().toISOString() };
    writeJobs([...jobs.filter((item) => item !== taken), claimed], env);
    return claimed;
  }, env);
}

export async function finishJob(owner: string, name: string, result: string, env: NodeJS.ProcessEnv = process.env): Promise<TeamJob> {
  const job = tidy(name, 120);
  return withHomeLock(() => {
    const jobs = readJobs(env);
    const mine = jobs.find((item) => !item.doneAt && item.owner === owner && same(item.job, job));
    if (!mine) throw new Error(`You have no open job called "${job}". Use team_jobs to see the list.`);
    const finished: TeamJob = { ...mine, doneAt: new Date().toISOString(), result: tidy(result, 500) };
    writeJobs([...jobs.filter((item) => item !== mine), finished], env);
    return finished;
  }, env);
}
