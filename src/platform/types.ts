export type PlatformId = "darwin" | "win32" | "linux";

export interface AutostartStatus {
  registered: boolean;
  method: string;
  detail: string;
}

export interface PlatformAdapter {
  id: PlatformId;
  label: string;
  defaultHome(userHome: string, env: NodeJS.ProcessEnv): string;
  userHome(env: NodeJS.ProcessEnv): string;
  configDir(userHome: string, env: NodeJS.ProcessEnv): string;
  installAutostart(opts: AutostartOptions): Promise<AutostartStatus>;
  uninstallAutostart(opts: AutostartOptions): Promise<void>;
  autostartStatus(opts: AutostartOptions): Promise<AutostartStatus>;
  detectHints(userHome: string, env: NodeJS.ProcessEnv): DetectHints;
}

export interface AutostartOptions {
  userHome: string;
  env: NodeJS.ProcessEnv;
  command: string;
  args: string[];
  logFile: string;
}

export interface DetectHints {
  applicationDirs: string[];
}
