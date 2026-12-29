// Cross-boundary Windows <-> WSL environment detection, CDP port file lookup,
// live running-distro discovery (revalidating before UNC probes to avoid waking
// stopped WSL VMs), and safe read-only SQLite access.
import { execFile } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { closeSync, copyFileSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync } from 'node:fs';
import { copyFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { debugCatch } from './debug.mjs';

const IGNORED_WIN_USERS = new Set(['public', 'default', 'default user', 'all users']);
const IGNORED_WSL_DISTROS = new Set(['docker-desktop', 'docker-desktop-data']);
const SQLITE_MAGIC = 'SQLite format 3\0';

let cachedWslFlag = null;
let cachedWinEnv = new Map();
let cachedRunningDistros = { at: 0, list: [] };

export function normalizeScope(scope = 'local') {
  const s = String(scope || '').trim().toLowerCase();
  return s || 'local';
}

export function isWslEnvironment(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const customProbe = options.platform !== undefined || options.env !== undefined || typeof options.readProcVersion === 'function';
  if (!customProbe && cachedWslFlag !== null) return cachedWslFlag;
  let result = false;
  if (platform === 'linux') {
    if (env?.WSL_DISTRO_NAME || env?.WSL_INTEROP) {
      result = true;
    } else {
      try {
        const procVer = typeof options.readProcVersion === 'function'
          ? String(options.readProcVersion() || '')
          : readFileSync('/proc/version', 'utf8');
        result = /microsoft|wsl/i.test(procVer);
      } catch {
        result = false;
      }
    }
  }
  if (!customProbe) cachedWslFlag = result;
  return result;
}

export function getWslDistroName(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  if (platform !== 'linux') return '';
  return String(env?.WSL_DISTRO_NAME || '').trim();
}

export function isSshSession(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  if (platform === 'win32') return false;
  if (isWslEnvironment(options)) return false;
  return Boolean(env?.SSH_CONNECTION || env?.SSH_CLIENT || env?.SSH_TTY);
}

export function getRuntimeScope(options = {}) {
  if (isWslEnvironment(options)) {
    const distro = getWslDistroName(options);
    return normalizeScope(distro ? `wsl:${distro}` : 'wsl');
  }
  // Only isolate into 'ssh' scope when explicit SSH session env vars are present;
  // native Linux desktops (where sidecars may not inherit DISPLAY) stay 'local'.
  if (isSshSession(options)) {
    return 'ssh';
  }
  return 'local';
}

export function isHeadlessSshEnvironment(options = {}) {
  if (isSshSession(options)) return true;
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  if (platform === 'linux' && !isWslEnvironment(options)) {
    const hasDesktop = Boolean(env?.DISPLAY || env?.WAYLAND_DISPLAY || env?.XDG_CURRENT_DESKTOP || env?.DESKTOP_SESSION);
    if (!hasDesktop) return true;
  }
  return false;
}

/**
 * Reads the 100-byte SQLite3 database file header strictly read-only and returns a
 * compact content fingerprint (`v<writeVer>:changeCounter:dbPages:schemaCookie:validFor`),
 * or `''` if the file is missing, unreadable, or has an invalid SQLite 3 header.
 * Note: SQLite only guarantees `changeCounter` increments on every write transaction in
 * rollback-journal mode (`writeVer === 1 && readVer === 1`), NOT in WAL mode (`2`).
 */
export function readSqliteHeaderFingerprint(dbPath) {
  let fd = null;
  try {
    fd = openSync(dbPath, 'r');
    const buf = Buffer.allocUnsafe(100);
    const bytesRead = readSync(fd, buf, 0, 100, 0);
    if (bytesRead < 100) return '';
    if (buf.subarray(0, 16).toString('latin1') !== SQLITE_MAGIC) return '';
    const pageSize = buf.readUInt16BE(16);
    const validPageSize = pageSize === 1 || (pageSize >= 512 && pageSize <= 32768 && (pageSize & (pageSize - 1)) === 0);
    if (!validPageSize) return '';
    const writeVer = buf[18];
    const readVer = buf[19];
    if ((writeVer !== 1 && writeVer !== 2) || (readVer !== 1 && readVer !== 2)) return '';
    const modeVer = (writeVer === 1 && readVer === 1) ? 1 : 2;
    const changeCounter = buf.readUInt32BE(24);
    const dbPages = buf.readUInt32BE(28);
    const schemaCookie = buf.readUInt32BE(40);
    const validFor = buf.readUInt32BE(92);
    return `v${modeVer}:${changeCounter}:${dbPages}:${schemaCookie}:${validFor}`;
  } catch (err) {
    if (err?.code !== 'ENOENT') debugCatch('wsl', 'read_sqlite_header', err, dbPath);
    return '';
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch {}
    }
  }
}

export function findWindowsSettingsFileInWslSync(options = {}) {
  if (!isWslEnvironment(options)) return '';
  const env = options.env ?? process.env;
  const mountPrefix = String(options.mountPrefix || '/mnt').replace(/\/+$/, '');
  const envProfile = env?.USERPROFILE ? winPathToWslPath(env.USERPROFILE, { mountPrefix }) : '';
  if (envProfile) {
    // Known Windows profile is authoritative: never fall through to another user's profile.
    const direct = join(envProfile, '.gemini', 'config', 'agy-prism-ui', 'settings.json');
    try {
      if (statSync(direct).isFile()) return direct;
    } catch {}
    return '';
  }

  const { dirs } = listCandidateWindowsUserDirsInWsl(mountPrefix);
  const candidates = [];
  for (const userDir of dirs) {
    const candidate = join(userDir, '.gemini', 'config', 'agy-prism-ui', 'settings.json');
    try {
      const st = statSync(candidate);
      if (!st.isFile()) continue;
      let hasActivePort = false;
      try {
        hasActivePort = statSync(join(userDir, 'AppData', 'Roaming', 'Antigravity', 'DevToolsActivePort')).isFile();
      } catch {}
      candidates.push({ path: candidate, hasActivePort });
    } catch {}
  }
  if (candidates.length === 1) return candidates[0].path;
  const withActivePort = candidates.filter(c => c.hasActivePort);
  if (withActivePort.length === 1) return withActivePort[0].path;
  return '';
}

export function winPathToWslPath(winPath, options = {}) {
  const raw = String(winPath || '').trim();
  if (!raw) return '';
  const m = /^([a-zA-Z]):[\\/](.*)$/.exec(raw);
  if (!m) return '';
  const drive = m[1].toLowerCase();
  const rest = m[2].replaceAll('\\', '/').replace(/\/+$/, '');
  const mountPrefix = String(options.mountPrefix || '/mnt').replace(/\/+$/, '');
  return rest ? `${mountPrefix}/${drive}/${rest}` : `${mountPrefix}/${drive}`;
}

export function isWindowsWslUncPath(filePath) {
  return /^(?:\\\\|\/\/)(?:wsl\.localhost|wsl\$)[\\/]/i.test(String(filePath || ''));
}

export function isCrossBoundaryPath(filePath, options = {}) {
  const raw = String(filePath || '');
  if (!raw) return false;
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') {
    return isWindowsWslUncPath(raw);
  }
  const wsl = options.isWsl ?? isWslEnvironment(options);
  if (wsl && platform === 'linux') {
    return /^\/mnt\/[a-zA-Z](?:\/|$)/.test(raw);
  }
  return false;
}

function execFileAsync(file, args, opts = {}, execFileImpl = execFile) {
  return new Promise((resolve) => {
    try {
      execFileImpl(file, args, { encoding: 'utf8', windowsHide: true, timeout: 2000, maxBuffer: 512 * 1024, ...opts }, (err, stdout) => {
        if (err) {
          debugCatch('wsl', `exec_${basename(String(file || 'cmd'))}`, err);
          resolve(null);
          return;
        }
        resolve(String(stdout ?? ''));
      });
    } catch (err) {
      debugCatch('wsl', `exec_spawn_${basename(String(file || 'cmd'))}`, err);
      resolve(null);
    }
  });
}

export async function resolveWindowsEnvVarInWsl(varName, options = {}) {
  const key = String(varName || '').trim().toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(key)) return '';
  const useCache = options.execFileImpl === undefined && options.mountPrefix === undefined;
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? 60_000;
  if (useCache) {
    const hit = cachedWinEnv.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
  }

  const execImpl = options.execFileImpl ?? execFile;
  const candidates = options.cmdCandidates || ['cmd.exe', '/mnt/c/Windows/System32/cmd.exe'];
  let resolved = '';
  for (const cmd of candidates) {
    const out = await execFileAsync(cmd, ['/c', 'echo', `%${key}%`], {}, execImpl);
    if (!out) continue;
    const line = out.replace(/\0/g, '').trim().split(/\r?\n/).find(Boolean)?.trim() || '';
    if (!line || line.toUpperCase() === `%${key}%`) continue;
    const wslPath = winPathToWslPath(line, options);
    if (wslPath) {
      resolved = wslPath;
      break;
    }
  }

  if (useCache) {
    cachedWinEnv.set(key, { at: now(), value: resolved });
  }
  return resolved;
}

function listCandidateWindowsUserDirsInWsl(mountPrefix = '/mnt') {
  const usersDir = `${mountPrefix.replace(/\/+$/, '')}/c/Users`;
  const out = [];
  let authoritative = false;
  try {
    for (const ent of readdirSync(usersDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      if (IGNORED_WIN_USERS.has(ent.name.toLowerCase())) continue;
      out.push(join(usersDir, ent.name));
    }
    authoritative = true;
  } catch (err) {
    authoritative = err?.code === 'ENOENT';
  }
  return { dirs: out, authoritative };
}

export async function resolveCdpPortFile(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const home = options.homedir ?? homedir();

  const override = String(env?.AGY_PRISM_CDP_PORT_FILE || '').trim();
  if (override) {
    const isWsl = isWslEnvironment(options);
    const source = isCrossBoundaryPath(override, { platform, isWsl })
      ? 'wsl-windows'
      : (isSshSession(options) ? 'ssh-headless' : 'override');
    return { path: override, source };
  }

  if (platform === 'darwin') {
    const darwinPath = join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
    if (!existsSync(darwinPath) && isSshSession(options)) {
      return { path: darwinPath, source: 'ssh-headless' };
    }
    return { path: darwinPath, source: 'native' };
  }
  if (platform === 'win32') {
    return { path: join(env?.APPDATA || join(home, 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort'), source: 'native' };
  }

  const nativePath = join(env?.XDG_CONFIG_HOME || join(home, '.config'), 'Antigravity', 'DevToolsActivePort');
  if (existsSync(nativePath)) {
    return { path: nativePath, source: 'native' };
  }
  if (!isWslEnvironment(options)) {
    return { path: nativePath, source: isSshSession(options) ? 'ssh-headless' : 'native' };
  }

  // Inside WSL without a native Linux Antigravity instance: locate Windows host DevToolsActivePort.
  const winAppData = await resolveWindowsEnvVarInWsl('APPDATA', options);
  if (winAppData) {
    return { path: join(winAppData, 'Antigravity', 'DevToolsActivePort'), source: 'wsl-windows' };
  }

  // Fallback when cmd.exe interop is disabled: scan /mnt/c/Users/* for the freshest DevToolsActivePort.
  let best = null;
  const { dirs } = listCandidateWindowsUserDirsInWsl(options.mountPrefix || '/mnt');
  for (const userDir of dirs) {
    const candidate = join(userDir, 'AppData', 'Roaming', 'Antigravity', 'DevToolsActivePort');
    try {
      const st = statSync(candidate);
      if (st.isFile() && (!best || st.mtimeMs > best.mtimeMs)) {
        best = { path: candidate, mtimeMs: st.mtimeMs };
      }
    } catch {}
  }
  if (best) return { path: best.path, source: 'wsl-windows' };
  return { path: nativePath, source: 'native' };
}

export function parseWslDistroListOutput(raw) {
  const cleaned = String(raw || '').replace(/\0/g, '').replace(/^\uFEFF/, '');
  const seen = new Set();
  const out = [];
  for (const line of cleaned.split(/\r?\n/)) {
    const name = line.trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    if (IGNORED_WSL_DISTROS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    out.push(name);
  }
  return out;
}

export async function listRunningWslDistrosAsync(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== 'win32') return [];
  const useCache = options.execFileImpl === undefined && options.platform === undefined;
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? 60_000;
  if (useCache && ttlMs > 0 && now() - cachedRunningDistros.at < ttlMs) {
    return cachedRunningDistros.list;
  }
  const env = { ...(options.env ?? process.env), WSL_UTF8: '1' };
  const execImpl = options.execFileImpl ?? execFile;
  const out = await execFileAsync('wsl.exe', ['--list', '--running', '--quiet'], { env, timeout: 2000 }, execImpl);
  const list = out ? parseWslDistroListOutput(out) : [];
  if (useCache) {
    cachedRunningDistros = { at: now(), list };
  }
  return list;
}

function statExistsAuthoritative(targetPath, { allowPermissionDenied = false, statSyncImpl = statSync } = {}) {
  try {
    statSyncImpl(targetPath);
    return { exists: true, authoritative: true };
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
      return { exists: false, authoritative: true };
    }
    if (allowPermissionDenied && (err?.code === 'EPERM' || err?.code === 'EACCES')) {
      return { exists: false, authoritative: true };
    }
    return { exists: false, authoritative: false };
  }
}

export async function discoverCrossBoundaryGeminiRootsAsync(options = {}) {
  const platform = options.platform ?? process.platform;
  const statSyncImpl = options.statSyncImpl ?? statSync;
  const roots = [];
  const activeOrigins = new Set();

  if (platform === 'win32') {
    const getLiveRunning = async () => (
      typeof options.listRunningDistros === 'function'
        ? await options.listRunningDistros()
        : (options.runningDistros ?? await listRunningWslDistrosAsync({ ...options, ttlMs: 0 }))
    );
    const initialDistros = await getLiveRunning();
    const wslShareRoots = options.wslShareRoots || ['\\\\wsl.localhost', '\\\\wsl$'];

    for (let i = 0; i < initialDistros.length; i++) {
      const distro = initialDistros[i];
      // Revalidate running membership right before probing each subsequent distro
      // so a distro that stopped while probing an earlier one does not get UNC-probed.
      if (i > 0 && !options.runningDistros) {
        const currentRunning = await getLiveRunning();
        const stillUp = currentRunning.some(d => d.toLowerCase() === distro.toLowerCase());
        if (!stillUp) continue;
      }
      const origin = `wsl:${distro}`;
      let distroBase = '';
      for (const share of wslShareRoots) {
        const candidate = share.startsWith('\\\\') ? `${share}\\${distro}` : join(share, distro);
        if (existsSync(candidate)) {
          distroBase = candidate;
          break;
        }
      }
      if (!distroBase) continue;

      let homeAuth = false;
      const homeDir = join(distroBase, 'home');
      try {
        const entries = readdirSync(homeDir, { withFileTypes: true });
        homeAuth = true;
        for (const ent of entries) {
          if (!ent.isDirectory()) continue;
          const gDir = join(homeDir, ent.name, '.gemini');
          const probe = statExistsAuthoritative(gDir, { allowPermissionDenied: true, statSyncImpl });
          if (!probe.authoritative) {
            homeAuth = false;
          } else if (probe.exists) {
            roots.push({ origin, rootDir: gDir, crossBoundary: true });
          }
        }
      } catch (err) {
        homeAuth = err?.code === 'ENOENT';
      }

      const rootGDir = join(distroBase, 'root', '.gemini');
      const rootProbe = statExistsAuthoritative(rootGDir, { allowPermissionDenied: true, statSyncImpl });
      if (rootProbe.exists) {
        roots.push({ origin, rootDir: rootGDir, crossBoundary: true });
      }

      if (homeAuth && rootProbe.authoritative) {
        activeOrigins.add(origin);
      }
    }
    return { roots, activeOrigins, scannedCrossBoundary: true };
  }

  if (isWslEnvironment(options)) {
    const mountPrefix = String(options.mountPrefix || '/mnt').replace(/\/+$/, '');
    const winProfile = options.winProfileWsl ?? await resolveWindowsEnvVarInWsl('USERPROFILE', options);
    if (winProfile) {
      const profProbe = statExistsAuthoritative(winProfile, { statSyncImpl });
      if (profProbe.exists) {
        const gDir = join(winProfile, '.gemini');
        const gProbe = statExistsAuthoritative(gDir, { statSyncImpl });
        if (gProbe.authoritative) {
          activeOrigins.add('windows');
          if (gProbe.exists) {
            roots.push({ origin: 'windows', rootDir: gDir, crossBoundary: true });
          }
        }
      }
    } else {
      const { dirs, authoritative } = listCandidateWindowsUserDirsInWsl(mountPrefix);
      let allAuth = authoritative && dirs.length > 0;
      for (const userDir of dirs) {
        const gDir = join(userDir, '.gemini');
        const gProbe = statExistsAuthoritative(gDir, { allowPermissionDenied: true, statSyncImpl });
        if (!gProbe.authoritative) {
          allAuth = false;
        } else if (gProbe.exists) {
          roots.push({ origin: 'windows', rootDir: gDir, crossBoundary: true });
        }
      }
      if (allAuth) {
        activeOrigins.add('windows');
      }
    }
    return { roots, activeOrigins, scannedCrossBoundary: true };
  }

  return { roots, activeOrigins, scannedCrossBoundary: false };
}

function pairStampSync(dbPath) {
  try {
    const s = statSync(dbPath);
    let w = null;
    try {
      w = statSync(dbPath + '-wal');
    } catch (err) {
      if (err?.code !== 'ENOENT') return '';
    }
    return `${s.mtimeMs}:${s.size}:${w ? `${w.mtimeMs}:${w.size}` : ''}`;
  } catch (err) {
    if (err?.code !== 'ENOENT') debugCatch('wsl', 'pair_stamp_sync', err, dbPath);
    return '';
  }
}

async function pairStampAsync(dbPath) {
  try {
    const s = await stat(dbPath);
    let w = null;
    try {
      w = await stat(dbPath + '-wal');
    } catch (err) {
      if (err?.code !== 'ENOENT') return '';
    }
    return `${s.mtimeMs}:${s.size}:${w ? `${w.mtimeMs}:${w.size}` : ''}`;
  } catch (err) {
    if (err?.code !== 'ENOENT') debugCatch('wsl', 'pair_stamp_async', err, dbPath);
    return '';
  }
}

function isLockOrIoSqliteError(err) {
  const msg = String(err?.message || err?.errstr || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === 'ERR_SQLITE_ERROR' ||
    msg.includes('locked') ||
    msg.includes('busy') ||
    msg.includes('disk i/o') ||
    msg.includes('protocol') ||
    msg.includes('readonly')
  );
}

/**
 * Opens a SQLite DB strictly read-only (sync).
 * - Local paths & WSL /mnt/<drive> paths try direct readOnly first (zero-copy).
 * - Windows \\wsl.localhost / \\wsl$ UNC paths (or fallback on locking/I/O open error)
 *   copy DB + optional -wal into a disposable temp snapshot with pre/post stamp
 *   consistency verification (retrying acquisition once if modified mid-copy).
 * - Callback errors are never retried; they propagate directly.
 */
export function withReadOnlySqlite(dbPath, fn, options = {}) {
  const forceSnap = options.forceSnapshot === true || isWindowsWslUncPath(dbPath);
  const allowFallback = options.crossBoundary ?? isCrossBoundaryPath(dbPath, options);

  if (!forceSnap) {
    let db = null;
    let opened = false;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true, timeout: allowFallback ? 500 : 1000 });
      opened = true;
    } catch (err) {
      if (!allowFallback || !isLockOrIoSqliteError(err)) throw err;
    }
    if (opened) {
      try {
        return fn(db);
      } catch (err) {
        if (!allowFallback || !isLockOrIoSqliteError(err)) throw err;
      } finally {
        try { db?.close(); } catch {}
      }
    }
  }

  let snapDir = '';
  let db = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = pairStampSync(dbPath);
    if (!before) {
      lastErr = new Error('Snapshot source disappeared or WAL metadata unavailable');
      continue;
    }
    const candidateDir = mkdtempSync(join(tmpdir(), 'agy-prism-snap-'));
    try {
      const snapPath = join(candidateDir, basename(dbPath));
      copyFileSync(dbPath, snapPath);
      try {
        copyFileSync(dbPath + '-wal', snapPath + '-wal');
      } catch (err) {
        if (err?.code !== 'ENOENT') throw err;
      }
      const after = pairStampSync(dbPath);
      if (!after || after !== before) {
        try { rmSync(candidateDir, { recursive: true, force: true }); } catch {}
        lastErr = new Error('SQLite source changed during snapshot copy');
        continue;
      }
      db = new DatabaseSync(snapPath, { readOnly: true, timeout: 1000 });
      snapDir = candidateDir;
      break;
    } catch (err) {
      try { rmSync(candidateDir, { recursive: true, force: true }); } catch {}
      lastErr = err;
    }
  }

  if (!db) {
    throw lastErr || new Error('SQLite snapshot failed');
  }
  try {
    return fn(db);
  } finally {
    try { db.close(); } catch {}
    if (snapDir) {
      try { rmSync(snapDir, { recursive: true, force: true }); } catch {}
    }
  }
}

/**
 * Async variant of withReadOnlySqlite so cross-boundary snapshot copies never
 * block the Node.js event loop, async callbacks run within the open DB lifetime,
 * and callback exceptions propagate without re-executing fn.
 */
export async function withReadOnlySqliteAsync(dbPath, fn, options = {}) {
  const forceSnap = options.forceSnapshot === true || isWindowsWslUncPath(dbPath);
  const allowFallback = options.crossBoundary ?? isCrossBoundaryPath(dbPath, options);

  if (!forceSnap) {
    let db = null;
    let opened = false;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true, timeout: allowFallback ? 500 : 1000 });
      opened = true;
    } catch (err) {
      if (!allowFallback || !isLockOrIoSqliteError(err)) throw err;
    }
    if (opened) {
      try {
        return await fn(db);
      } catch (err) {
        if (!allowFallback || !isLockOrIoSqliteError(err)) throw err;
      } finally {
        try { db?.close(); } catch {}
      }
    }
  }

  let snapDir = '';
  let db = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await pairStampAsync(dbPath);
    if (!before) {
      lastErr = new Error('Snapshot source disappeared or WAL metadata unavailable');
      continue;
    }
    const candidateDir = await mkdtemp(join(tmpdir(), 'agy-prism-snap-'));
    try {
      const snapPath = join(candidateDir, basename(dbPath));
      await copyFile(dbPath, snapPath);
      try {
        await copyFile(dbPath + '-wal', snapPath + '-wal');
      } catch (err) {
        if (err?.code !== 'ENOENT') throw err;
      }
      const after = await pairStampAsync(dbPath);
      if (!after || after !== before) {
        await rm(candidateDir, { recursive: true, force: true }).catch(() => {});
        lastErr = new Error('SQLite source changed during snapshot copy');
        continue;
      }
      db = new DatabaseSync(snapPath, { readOnly: true, timeout: 1000 });
      snapDir = candidateDir;
      break;
    } catch (err) {
      await rm(candidateDir, { recursive: true, force: true }).catch(() => {});
      lastErr = err;
    }
  }

  if (!db) {
    throw lastErr || new Error('SQLite snapshot failed');
  }
  try {
    return await fn(db);
  } finally {
    try { db.close(); } catch {}
    if (snapDir) {
      await rm(snapDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export function resetWslEnvCachesForTests() {
  cachedWslFlag = null;
  cachedWinEnv = new Map();
  cachedRunningDistros = { at: 0, list: [] };
}
