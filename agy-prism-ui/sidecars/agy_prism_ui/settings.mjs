import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { findWindowsSettingsFileInWslSync } from './wsl_env.mjs';
import { debugCatch } from './debug.mjs';

/**
 * @typedef {'en'|'zh-CN'|'zh-TW'|'ja'} PrismLocale
 * @typedef {'stable'|'preview'|'dev'} UpdateChannel
 * @typedef {Object} PrismSettings
 * @property {PrismLocale} language
 * @property {PrismLocale} settingsLanguage
 * @property {'natural'|'matched'} panelLayout
 * @property {'compact'|'standard'|'spacious'} density
 * @property {'ring'|'bar'} quotaIndicator
 * @property {'lowercase'|'titlecase'} labelCase
 * @property {'compact'|'localized'} resetFormat
 * @property {'columns'|'rows'} contextLayout
 * @property {'columns'|'rows'} turnLayout
 * @property {'square'|'dot'} contextMarker
 * @property {'square'|'dot'} turnMarker
 * @property {boolean} showContextBreakdown
 * @property {boolean} columnLabel
 * @property {boolean} columnValue
 * @property {boolean} columnPercent
 * @property {'label,value,percent'|'label,percent,value'|'value,label,percent'|'value,percent,label'|'percent,label,value'|'percent,value,label'} columnOrder
 * @property {boolean} highlightActiveModel
 * @property {boolean} hideUnavailableQuota
 * @property {boolean} showCacheWarnings
 * @property {boolean} showContextWarnings
 * @property {boolean} showRequestErrors
 * @property {boolean} showSpeed
 * @property {boolean} speedAnimation
 * @property {boolean} showRequestMetrics
 * @property {boolean} showTurnMetrics
 * @property {'crystal'|'alabaster'|'native'} opticalLightTheme
 * @property {'obsidian'|'warm'|'native'} opticalDarkTheme
 * @property {boolean} opticalPrismRim
 * @property {boolean} opticalGlass
 * @property {boolean} opticalMotion
 * @property {boolean} opticalCodeTools
 * @property {UpdateChannel} updateChannel
 * @property {boolean} autoCheckUpdates
 *
 * @typedef {Partial<PrismSettings>} PrismSettingsPatch
 *
 * @typedef {Object} SettingsStore
 * @property {() => PrismSettings} read
 * @property {(patch: PrismSettingsPatch) => PrismSettings} update
 */

/** @type {Readonly<PrismSettings>} */
export const DEFAULT_SETTINGS = Object.freeze({ language: 'en', settingsLanguage: 'zh-CN', panelLayout: 'natural', density: 'compact', quotaIndicator: 'ring', labelCase: 'lowercase', resetFormat: 'compact', contextLayout: 'columns', turnLayout: 'columns', contextMarker: 'square', turnMarker: 'square', showContextBreakdown: true, columnLabel: true, columnValue: true, columnPercent: false, columnOrder: 'label,value,percent', highlightActiveModel: false, hideUnavailableQuota: true, showCacheWarnings: true, showContextWarnings: true, showRequestErrors: true, showSpeed: true, speedAnimation: false, showRequestMetrics: true, showTurnMetrics: false, opticalLightTheme: 'crystal', opticalDarkTheme: 'obsidian', opticalPrismRim: true, opticalGlass: true, opticalMotion: true, opticalCodeTools: true, updateChannel: 'stable', autoCheckUpdates: true });
const choices = {
  language: ['en', 'zh-CN', 'zh-TW', 'ja'],
  settingsLanguage: ['en', 'zh-CN', 'zh-TW', 'ja'],
  panelLayout: ['natural', 'matched'],
  density: ['compact', 'standard', 'spacious'],
  quotaIndicator: ['ring', 'bar'],
  labelCase: ['lowercase', 'titlecase'],
  resetFormat: ['compact', 'localized'],
  contextLayout: ['columns', 'rows'],
  turnLayout: ['columns', 'rows'],
  contextMarker: ['square', 'dot'],
  turnMarker: ['square', 'dot'],
  showContextBreakdown: [true, false],
  columnLabel: [true, false],
  columnValue: [true, false],
  columnPercent: [true, false],
  columnOrder: ['label,value,percent', 'label,percent,value', 'value,label,percent', 'value,percent,label', 'percent,label,value', 'percent,value,label'],
  highlightActiveModel: [true, false],
  hideUnavailableQuota: [true, false],
  showCacheWarnings: [true, false],
  showContextWarnings: [true, false],
  showRequestErrors: [true, false],
  showSpeed: [true, false],
  speedAnimation: [true, false],
  showRequestMetrics: [true, false],
  showTurnMetrics: [true, false],
  opticalLightTheme: ['crystal', 'alabaster', 'native'],
  opticalDarkTheme: ['obsidian', 'warm', 'native'],
  opticalPrismRim: [true, false],
  opticalGlass: [true, false],
  opticalMotion: [true, false],
  opticalCodeTools: [true, false],
  updateChannel: ['stable', 'preview', 'dev'],
  autoCheckUpdates: [true, false],
};

/**
 * @param {Record<string, unknown>} [raw]
 * @returns {PrismSettingsPatch}
 */
export function validateSettings(raw) {
  return Object.fromEntries(Object.entries(choices).filter(([key, values]) => values.includes(raw?.[key])).map(([key]) => [key, raw[key]]));
}

/**
 * @param {Record<string, unknown>} [raw]
 * @returns {PrismSettings}
 */
export function normalizeSettings(raw = {}) {
  const valid = validateSettings(raw);
  const legacyReqKeys = ['showRequestSpeed', 'showOutput', 'showTtft', 'showTotalTime'];
  const hasLegacyReq = legacyReqKeys.some(key => typeof raw?.[key] === 'boolean');
  const migrated = typeof raw?.showRequestMetrics === 'boolean' ? {}
    : hasLegacyReq ? { showRequestMetrics: legacyReqKeys.some(key => raw?.[key] === true) }
    : typeof raw?.showGenerationDetails === 'boolean' ? { showRequestMetrics: raw.showGenerationDetails } : {};
  // Read old style-only settings once without restoring a selectable preset.
  const legacyStyle = raw?.panelStyle === 'modern' ? { density: 'standard', quotaIndicator: 'bar' } : {};
  const next = { ...DEFAULT_SETTINGS, ...legacyStyle, ...migrated, ...valid };
  if (next.showSpeed === false) next.speedAnimation = false;
  return next;
}

/**
 * @param {string} [filePath]
 * @param {string|null} [legacyFilePath]
 * @param {{ windowsSettingsPath?: string|false, enableWslMigration?: boolean }} [options]
 * @returns {SettingsStore}
 */
export function createSettingsStore(
  filePath,
  legacyFilePath = filePath === undefined ? join(homedir(), '.gemini', 'config', 'agy-capsule', 'settings.json') : null,
  options = {},
) {
  const targetPath = filePath || join(homedir(), '.gemini', 'config', 'agy-prism-ui', 'settings.json');
  const allowWinWslMigration = options.windowsSettingsPath !== undefined
    ? Boolean(options.windowsSettingsPath)
    : (options.enableWslMigration ?? filePath === undefined);
  let cached = { ...DEFAULT_SETTINGS };
  let lastRaw = null;
  let winMigrationChecked = false;
  let pendingMigrated = null;
  function writeAtomically(next) {
    mkdirSync(dirname(targetPath), { recursive: true });
    const text = JSON.stringify(next, null, 2) + '\n';
    const tmp = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    writeFileSync(tmp, text, 'utf8');
    renameSync(tmp, targetPath);
    return text;
  }
  function writeInitialExclusive(next) {
    mkdirSync(dirname(targetPath), { recursive: true });
    const text = JSON.stringify(next, null, 2) + '\n';
    writeFileSync(targetPath, text, { encoding: 'utf8', flag: 'wx' });
    return text;
  }
  function tryPersistMigrated(next) {
    try {
      const text = writeInitialExclusive(next);
      lastRaw = text;
      pendingMigrated = null;
      return 'persisted';
    } catch (err) {
      if (err?.code === 'EEXIST') {
        pendingMigrated = null;
        return 'exists';
      }
      pendingMigrated = { ...next };
      lastRaw = null;
      return 'failed';
    }
  }
  function tryMigrateFromFile(sourcePath) {
    if (!sourcePath) return null;
    try {
      const raw = JSON.parse(readFileSync(sourcePath, 'utf8'));
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      cached = normalizeSettings(raw);
      return tryPersistMigrated(cached);
    } catch (err) {
      if (err?.code !== 'ENOENT') debugCatch('settings', 'migrate_read', err, sourcePath);
      return null;
    }
  }
  function readExistingTarget() {
    const text = readFileSync(targetPath, 'utf8');
    if (text !== lastRaw) {
      const raw = JSON.parse(text);
      cached = normalizeSettings(raw);
      lastRaw = text;
    }
    pendingMigrated = null;
  }
  function read() {
    try {
      readExistingTarget();
    } catch (err) {
      if (err?.code === 'ENOENT') {
        if (pendingMigrated) {
          cached = { ...pendingMigrated };
          if (tryPersistMigrated(cached) === 'exists') {
            try { readExistingTarget(); } catch { lastRaw = null; }
          }
          return { ...cached };
        }
        let status = tryMigrateFromFile(legacyFilePath);
        if (!status && allowWinWslMigration && !winMigrationChecked) {
          winMigrationChecked = true;
          const winPath = typeof options.windowsSettingsPath === 'string'
            ? options.windowsSettingsPath
            : findWindowsSettingsFileInWslSync(options);
          status = tryMigrateFromFile(winPath);
        }
        if (status === 'exists') {
          try { readExistingTarget(); } catch { lastRaw = null; }
        } else if (!status) {
          cached = { ...DEFAULT_SETTINGS };
          lastRaw = null;
        }
      } else {
        debugCatch('settings', 'read_target', err, targetPath);
        lastRaw = null;
      }
    }
    return { ...cached };
  }
  function update(patch) {
    const valid = validateSettings(patch);
    const next = normalizeSettings({ ...read(), ...valid });
    writeAtomically(next);
    pendingMigrated = null;
    lastRaw = null;
    return read();
  }
  return { read, update };
}
