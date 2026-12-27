// Shared deck timing, lease, instance identity, and default CDP port-file constants.
import { homedir } from 'node:os';
import { join } from 'node:path';

export const INTERVAL_MS = 1000;
export const SCOPE_LEASE_MS = 15000;
export const OTHER_SCOPE_BACKOFF_MS = 5000;
export const INSTANCE_TS = Date.now();
export const PORT_FILE =
  process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')
    : process.platform === 'win32'
      ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort')
      : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort');
