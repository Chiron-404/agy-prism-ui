import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const SAFE_EXTENSION_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}\.m?js$/i;
const MAX_EXTENSION_BYTES = 65536;
const MAX_EXTENSION_FILES = 20;

const SAMPLE_EXTENSION_CODE = `// Agy Prism UI — Sample User Extension
// Drop *.js / *.mjs files here; Sidecar executes enabled scripts in a function body
// with (ext, api) = globalThis.__agyPrismExt (plain script, no top-level ESM export).
// API: ext.registerLens / registerOverviewSection / registerHeatmapTheme / registerStyle / onSnapshot / onHeatmap

ext.registerStyle('sample-hello-css', \`
  .agy-ext-hello-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 11px;
    border: 1px solid rgba(56, 139, 253, 0.35);
    color: #388bfd;
    background: rgba(56, 139, 253, 0.08);
  }
\`);

ext.registerLens('sample-hello-lens', {
  order: 900,
  render(data, ctx) {
    const reqs = data?.turnMetrics?.requests ?? data?.history?.summary?.requestCount ?? 0;
    const label = ctx?.escapeHtml ? ctx.escapeHtml(String(reqs)) : String(reqs);
    return \`<span class="agy-ext-hello-pill" style="display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:11px;border:1px solid rgba(56,139,253,0.35);color:#388bfd;background:rgba(56,139,253,0.08)" title="Sample User Extension">DEV \${label}r</span>\`;
  },
});

ext.registerOverviewSection('sample-hello-card', {
  title: 'Sample Extension (hello-lens.js)',
  order: 900,
  render(data) {
    const ctxTok = Number(data?.contextTokens || 0).toLocaleString();
    const compact = Number(data?.compactionThresholdTokens || 0).toLocaleString();
    return \`<div>Context: <b>\${ctxTok}</b> · Compaction line: <b>\${compact || 'N/A'}</b></div>\`;
  },
});
`;

export function createExtensionManager(extensionsDir, devStore) {
  const dir = extensionsDir || join(homedir(), '.gemini', 'config', 'agy-prism-ui', 'extensions');

  function getDisabledSet(cfg) {
    const raw = cfg && Array.isArray(cfg.disabledExtensions)
      ? cfg.disabledExtensions
      : (devStore?.readConfig?.()?.disabledExtensions || []);
    return new Set(raw.map(x => String(x || '').trim()).filter(Boolean));
  }

  function listFiles(cfgOverride = null) {
    const disabled = getDisabledSet(cfgOverride);
    if (!existsSync(dir)) {
      return { dir, exists: false, files: [] };
    }
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true })
        .filter(ent => ent.isFile() && /\.m?js$/i.test(ent.name))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return { dir, exists: true, files: [] };
    }
    const files = [];
    let activeCount = 0;
    for (const ent of entries) {
      const name = ent.name;
      const full = join(dir, name);
      let st = null;
      try { st = statSync(full); } catch { continue; }
      let skippedReason = '';
      if (!SAFE_EXTENSION_NAME_RE.test(name)) {
        skippedReason = 'invalid_name';
      } else if (st.size > MAX_EXTENSION_BYTES) {
        skippedReason = 'too_large';
      } else if (activeCount >= MAX_EXTENSION_FILES) {
        skippedReason = 'limit_exceeded';
      }
      const valid = !skippedReason;
      if (valid) activeCount++;
      files.push({
        name,
        size: st.size,
        mtimeMs: Math.round(st.mtimeMs),
        enabled: valid && !disabled.has(name),
        skippedReason,
      });
    }
    return { dir, exists: true, files };
  }

  function buildPayload(cfgOverride = null, reloadNonce = 0) {
    const cfg = cfgOverride || devStore?.readConfig?.() || {};
    const enabled = cfg.enableUserExtensions !== false;
    const listing = listFiles(cfg);
    const scripts = [];
    if (enabled) {
      for (const file of listing.files) {
        if (!file.enabled || file.skippedReason) continue;
        try {
          const code = readFileSync(join(dir, file.name), 'utf8').slice(0, MAX_EXTENSION_BYTES);
          scripts.push({ name: file.name, mtimeMs: file.mtimeMs, code });
        } catch {}
      }
    }
    const hash = createHash('sha256')
      .update(JSON.stringify({
        reloadNonce: Number(reloadNonce) || 0,
        enabled,
        scripts: scripts.map(s => [s.name, s.mtimeMs, s.code]),
      }))
      .digest('hex')
      .slice(0, 16);
    return { hash, enabled, scripts };
  }

  function toggleExtension(name, enabled) {
    const cleanName = String(name || '').trim();
    if (!SAFE_EXTENSION_NAME_RE.test(cleanName)) {
      return { ok: false, error: 'Invalid extension filename' };
    }
    const cfg = devStore?.readConfig?.() || {};
    const disabled = new Set(Array.isArray(cfg.disabledExtensions) ? cfg.disabledExtensions : []);
    if (enabled) disabled.delete(cleanName);
    else disabled.add(cleanName);
    const updated = devStore?.updateConfig ? devStore.updateConfig({ disabledExtensions: [...disabled] }) : { ...cfg, disabledExtensions: [...disabled] };
    return { ok: true, name: cleanName, enabled: Boolean(enabled), config: updated };
  }

  function createSampleExtension(name = 'hello-lens.js') {
    const cleanName = String(name || 'hello-lens.js').trim();
    if (!SAFE_EXTENSION_NAME_RE.test(cleanName)) {
      return { ok: false, error: 'Invalid extension filename' };
    }
    mkdirSync(dir, { recursive: true });
    const target = join(dir, cleanName);
    if (existsSync(target)) {
      return { ok: true, created: false, name: cleanName, path: target };
    }
    writeFileSync(target, SAMPLE_EXTENSION_CODE, 'utf8');
    return { ok: true, created: true, name: cleanName, path: target };
  }

  return {
    dir,
    listFiles,
    buildPayload,
    toggleExtension,
    createSampleExtension,
  };
}

export function sanitizeDiagnostics(raw) {
  const home = homedir();
  const homeSlash = home.replaceAll('\\', '/');
  const scrubString = (s) => {
    let out = String(s ?? '');
    if (home) out = out.replaceAll(home, '~').replaceAll(homeSlash, '~');
    out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
    out = out.replace(/([?&](?:token|csrf|key|auth|secret)=)[^&\s"'<>]+/gi, '$1[REDACTED]');
    return out;
  };
  const SECRET_KEY_RE = /(token|csrf|auth|cookie|secret|password|apikey|api_key|bearer)/i;

  function walk(val, depth = 0) {
    if (depth > 8) return '[MaxDepth]';
    if (val === null || val === undefined) return val;
    if (typeof val === 'string') return scrubString(val);
    if (typeof val === 'number' || typeof val === 'boolean') return val;
    if (Array.isArray(val)) return val.map(item => walk(item, depth + 1));
    if (typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (SECRET_KEY_RE.test(k)) continue;
        out[k] = walk(v, depth + 1);
      }
      return out;
    }
    return String(val);
  }

  return walk(raw);
}

export const DEV_CONSOLE_I18N = Object.freeze({
  en: {
    tabDev: 'Dev',
    runtimeTitle: 'Runtime & Diagnostics',
    sidecarLabel: 'Sidecar',
    cdpLabel: 'CDP Targets',
    pollerLabel: 'Quota Poller',
    cacheLabel: 'SQLite Cache',
    versionsLabel: 'Injected Modules',
    tierSyncing: 'syncing',
    tierBurst: '1.5s burst',
    tierErr: '3s err',
    tierNormal: '2s/10s',
    convUnit: 'conv',
    dbUnit: 'DBs',
    pendingInject: 'pending inject',
    offline: 'offline',
    cdpUnknown: 'unknown',
    cdpMissing: 'missing',
    cdpUnreachable: 'unreachable',
    cdpOk: 'ok',
    btnReinject: 'Re-inject CDP',
    btnClearCache: 'Clear Caches',
    btnRestart: 'Restart Sidecar',
    btnCopyDiag: 'Copy Diagnostics',
    extTitle: 'User Extensions Manager',
    extDirLabel: 'Extensions folder',
    extMasterToggle: 'Enable user extensions (__agyPrismExt)',
    extBtnSample: 'Generate Sample',
    extBtnReload: 'Reload Extensions',
    extBtnRefresh: 'Refresh',
    extEmpty: 'No *.js / *.mjs files yet. Click "Generate Sample" to create hello-lens.js.',
    extRegistryLabel: 'Active runtime registry',
    extDisabled: 'disabled',
    extError: 'error',
    regUnit: 'reg',
    skipInvalidName: 'invalid name',
    skipTooLarge: 'too large',
    skipLimit: 'limit exceeded',
    regLenses: 'lenses',
    regOverview: 'overview',
    regThemes: 'themes',
    regStyles: 'styles',
    regHooks: 'hooks',
    inspectorTitle: 'Live Payload & API Inspector',
    inspContext: '/api/context',
    inspHeatmap: '/api/heatmap',
    inspExt: '__agyPrismExt',
    inspDiag: 'Diagnostics',
    inspFilterPh: 'Filter keys or text...',
    inspBtnRefresh: 'Pull',
    inspBtnCopyJson: 'Copy JSON',
    inspBtnCopyPrompt: 'Copy AI Dev Prompt',
    inspIncludeSchema: 'Include live /api/context schema',
    inspApiCheatTitle: 'Sidecar API Cheat Sheet (POST requires X-Sidecar-Token)',
    noMatchLines: '(no matching lines)',
    noExtAttached: 'No CDP target connected or __agyPrismExt not yet attached.',
    labTitle: 'Style & Layout Lab',
    labOverviewWidth: 'Overview drawer width (0 = native 320px)',
    labFontScale: 'Footer lens scale (0.85–1.25)',
    labInsightsExpanded: 'Expand Home Insights strip by default',
    labCustomCssToggle: 'Inject custom CSS (custom.css)',
    labCustomCssPh: '/* Custom CSS injected into Antigravity desktop */',
    labBtnSave: 'Save Lab Config',
    labBtnReset: 'Reset Defaults',
    updReady: 'Ready',
    updChecking: 'Checking...',
    updApplying: 'Updating...',
    updFailed: 'Failed: ',
    updAvailable: 'New: ',
    updSwitch: 'Switch to ',
    updUpToDate: 'Up to date',
    updClickCheck: 'Click to check',
    updBtnCheck: 'Check now',
    updBtnApply: 'Update',
    updBtnSwitch: 'Switch',
    msgReady: 'Ready.',
    msgReinjected: 'Triggered CDP re-injection across connected pages.',
    msgCacheCleared: 'Cleared SQLite, Heatmap, and Updater caches.',
    msgRestarting: 'Restarting Sidecar (auto-restarts in ~2s)...',
    msgCopiedDiag: 'Copied sanitized diagnostics JSON.',
    msgSampleCreated: 'Generated sample extension: ',
    msgSampleExists: 'Sample already exists: ',
    msgExtReloaded: 'Reloaded user extensions.',
    msgJsonCopied: 'Copied inspector JSON.',
    msgPromptCopied: 'Copied AI Dev Prompt to clipboard.',
    msgLabSaved: 'Saved Lab config and synced to desktop.',
    msgLabReset: 'Reset Lab config to defaults.',
    msgActionFailed: 'Operation failed. Check Sidecar logs.',
  },
  'zh-CN': {
    tabDev: '开发',
    runtimeTitle: '运行时诊断与运维',
    sidecarLabel: 'Sidecar 进程',
    cdpLabel: 'CDP 注入状态',
    pollerLabel: '额度轮询档位',
    cacheLabel: 'SQLite 缓存',
    versionsLabel: '已注入模块版本',
    tierSyncing: '同步中',
    tierBurst: '1.5s 高并发',
    tierErr: '3s 退避',
    tierNormal: '2s/10s 自适应',
    convUnit: '会话',
    dbUnit: '个库',
    pendingInject: '等待注入',
    offline: '未连接',
    cdpUnknown: '未知',
    cdpMissing: '端口文件缺失',
    cdpUnreachable: '端口不可达',
    cdpOk: '已连接',
    btnReinject: '重注渲染层',
    btnClearCache: '清空缓存',
    btnRestart: '重启 Sidecar',
    btnCopyDiag: '复制诊断报告',
    extTitle: '扩展管理器（持久化脚本）',
    extDirLabel: '扩展目录',
    extMasterToggle: '启用用户运行时扩展（__agyPrismExt）',
    extBtnSample: '生成示例扩展',
    extBtnReload: '重载扩展',
    extBtnRefresh: '刷新列表',
    extEmpty: '目录下暂无 *.js / *.mjs 文件，点击「生成示例扩展」可一键创建 hello-lens.js。',
    extRegistryLabel: '当前运行时已注册',
    extDisabled: '已禁用',
    extError: '报错',
    regUnit: '项注册',
    skipInvalidName: '文件名不合法',
    skipTooLarge: '超出 64KB 上限',
    skipLimit: '超出数量上限',
    regLenses: '透镜',
    regOverview: '概览卡片',
    regThemes: '热力图配色',
    regStyles: '样式',
    regHooks: '监听',
    inspectorTitle: '实时数据结构与 API 检查器',
    inspContext: '/api/context',
    inspHeatmap: '/api/heatmap',
    inspExt: '__agyPrismExt',
    inspDiag: '诊断快照',
    inspFilterPh: '输入关键字过滤字段或文本...',
    inspBtnRefresh: '拉取',
    inspBtnCopyJson: '复制 JSON',
    inspBtnCopyPrompt: '复制 AI 开发 Prompt',
    inspIncludeSchema: '附带实时 /api/context 字段样例',
    inspApiCheatTitle: 'Sidecar HTTP 端点速查（POST 需带 X-Sidecar-Token）',
    noMatchLines: '（无匹配内容）',
    noExtAttached: '暂未连接 CDP 目标或 __agyPrismExt 尚未挂载。',
    labTitle: '样式与布局实验区',
    labOverviewWidth: 'Overview 展开宽度（0 = 原生 320px）',
    labFontScale: '底栏透镜缩放（0.85–1.25）',
    labInsightsExpanded: '首页 Insights 卡片默认展开',
    labCustomCssToggle: '注入自定义 CSS（custom.css）',
    labCustomCssPh: '/* 在此编写注入桌面端的自定义 CSS */',
    labBtnSave: '保存实验配置',
    labBtnReset: '还原默认',
    updReady: '准备就绪',
    updChecking: '正在检查…',
    updApplying: '正在更新…',
    updFailed: '失败：',
    updAvailable: '发现新版 ',
    updSwitch: '可切换 ',
    updUpToDate: '已是最新',
    updClickCheck: '点击检查',
    updBtnCheck: '立即检查',
    updBtnApply: '一键更新',
    updBtnSwitch: '一键切换',
    msgReady: '就绪。',
    msgReinjected: '已触发 CDP 渲染层重注。',
    msgCacheCleared: '已清空 SQLite、热力图与更新器缓存。',
    msgRestarting: '正在重启 Sidecar（约 2 秒后自动恢复）…',
    msgCopiedDiag: '已复制脱敏诊断 JSON。',
    msgSampleCreated: '已生成示例扩展：',
    msgSampleExists: '示例扩展已存在：',
    msgExtReloaded: '已重载用户扩展。',
    msgJsonCopied: '已复制检查器 JSON。',
    msgPromptCopied: '已复制 AI 开发 Prompt 到剪贴板。',
    msgLabSaved: '已保存实验配置并热同步到桌面端。',
    msgLabReset: '已还原实验区默认配置。',
    msgActionFailed: '操作失败，请重试或查看 Sidecar 日志。',
  },
  'zh-TW': {
    tabDev: '開發',
    runtimeTitle: '執行期診斷與維運',
    sidecarLabel: 'Sidecar 行程',
    cdpLabel: 'CDP 注入狀態',
    pollerLabel: '額度輪詢檔位',
    cacheLabel: 'SQLite 快取',
    versionsLabel: '已注入模組版本',
    tierSyncing: '同步中',
    tierBurst: '1.5s 高併發',
    tierErr: '3s 退避',
    tierNormal: '2s/10s 自適應',
    convUnit: '對話',
    dbUnit: '個庫',
    pendingInject: '等待注入',
    offline: '未連線',
    cdpUnknown: '未知',
    cdpMissing: '連接埠檔缺失',
    cdpUnreachable: '連接埠無法連線',
    cdpOk: '已連線',
    btnReinject: '重注渲染層',
    btnClearCache: '清空快取',
    btnRestart: '重啟 Sidecar',
    btnCopyDiag: '複製診斷報告',
    extTitle: '擴充管理器（持久化腳本）',
    extDirLabel: '擴充目錄',
    extMasterToggle: '啟用使用者執行期擴充（__agyPrismExt）',
    extBtnSample: '產生範例擴充',
    extBtnReload: '重載擴充',
    extBtnRefresh: '重新整理',
    extEmpty: '目錄下暫無 *.js / *.mjs 檔案，點擊「產生範例擴充」即可建立 hello-lens.js。',
    extRegistryLabel: '目前執行期已註冊',
    extDisabled: '已停用',
    extError: '錯誤',
    regUnit: '項註冊',
    skipInvalidName: '檔名不合法',
    skipTooLarge: '超過 64KB 上限',
    skipLimit: '超過數量上限',
    regLenses: '透鏡',
    regOverview: '概覽卡片',
    regThemes: '熱力圖配色',
    regStyles: '樣式',
    regHooks: '監聽',
    inspectorTitle: '即時資料結構與 API 檢查器',
    inspContext: '/api/context',
    inspHeatmap: '/api/heatmap',
    inspExt: '__agyPrismExt',
    inspDiag: '診斷快照',
    inspFilterPh: '輸入關鍵字過濾欄位或內容...',
    inspBtnRefresh: '擷取',
    inspBtnCopyJson: '複製 JSON',
    inspBtnCopyPrompt: '複製 AI 開發 Prompt',
    inspIncludeSchema: '附帶即時 /api/context 欄位範例',
    inspApiCheatTitle: 'Sidecar HTTP 端點速查（POST 需帶 X-Sidecar-Token）',
    noMatchLines: '（無符合項目）',
    noExtAttached: '暫未連線 CDP 目標或 __agyPrismExt 尚未掛載。',
    labTitle: '樣式與版面實驗區',
    labOverviewWidth: 'Overview 展開寬度（0 = 原生 320px）',
    labFontScale: '底欄透鏡縮放（0.85–1.25）',
    labInsightsExpanded: '首頁 Insights 卡片預設展開',
    labCustomCssToggle: '注入自訂 CSS（custom.css）',
    labCustomCssPh: '/* 在此編寫注入桌面端的自訂 CSS */',
    labBtnSave: '儲存實驗設定',
    labBtnReset: '還原預設',
    updReady: '準備就緒',
    updChecking: '正在檢查…',
    updApplying: '正在更新…',
    updFailed: '失敗：',
    updAvailable: '發現新版 ',
    updSwitch: '可切換 ',
    updUpToDate: '已是最新',
    updClickCheck: '點擊檢查',
    updBtnCheck: '立即檢查',
    updBtnApply: '一鍵更新',
    updBtnSwitch: '一鍵切換',
    msgReady: '就緒。',
    msgReinjected: '已觸發 CDP 渲染層重注。',
    msgCacheCleared: '已清空 SQLite、熱力圖與更新器快取。',
    msgRestarting: '正在重啟 Sidecar（約 2 秒後自動恢復）…',
    msgCopiedDiag: '已複製去識別化診斷 JSON。',
    msgSampleCreated: '已產生範例擴充：',
    msgSampleExists: '範例擴充已存在：',
    msgExtReloaded: '已重載使用者擴充。',
    msgJsonCopied: '已複製檢查器 JSON。',
    msgPromptCopied: '已複製 AI 開發 Prompt 至剪貼簿。',
    msgLabSaved: '已儲存實驗設定並熱同步至桌面端。',
    msgLabReset: '已還原實驗區預設設定。',
    msgActionFailed: '操作失敗，請重試或查看 Sidecar 日誌。',
  },
  ja: {
    tabDev: '開発',
    runtimeTitle: 'ランタイム診断・運用',
    sidecarLabel: 'Sidecar プロセス',
    cdpLabel: 'CDP インジェクション',
    pollerLabel: 'クォータポーラー',
    cacheLabel: 'SQLite キャッシュ',
    versionsLabel: '注入モジュール版',
    tierSyncing: '同期中',
    tierBurst: '1.5s 高負荷',
    tierErr: '3s 待機',
    tierNormal: '2s/10s 自動',
    convUnit: '会話',
    dbUnit: 'DB',
    pendingInject: '注入待ち',
    offline: '未接続',
    cdpUnknown: '不明',
    cdpMissing: 'ポート未検出',
    cdpUnreachable: '接続不可',
    cdpOk: '接続済み',
    btnReinject: 'CDP 再注入',
    btnClearCache: 'キャッシュ消去',
    btnRestart: 'Sidecar 再起動',
    btnCopyDiag: '診断をコピー',
    extTitle: '拡張マネージャー (永続スクリプト)',
    extDirLabel: '拡張フォルダ',
    extMasterToggle: 'ユーザー拡張を有効化 (__agyPrismExt)',
    extBtnSample: 'サンプル生成',
    extBtnReload: '拡張を再読込',
    extBtnRefresh: '更新',
    extEmpty: '*.js / *.mjs ファイルがありません。「サンプル生成」で hello-lens.js を作成できます。',
    extRegistryLabel: '現在のランタイム登録状況',
    extDisabled: '無効',
    extError: 'エラー',
    regUnit: '件',
    skipInvalidName: '無効なファイル名',
    skipTooLarge: '64KB 上限超過',
    skipLimit: 'ファイル数上限',
    regLenses: 'レンズ',
    regOverview: '概要カード',
    regThemes: '配色',
    regStyles: 'スタイル',
    regHooks: 'フック',
    inspectorTitle: 'ライブデータ ＆ API インスペクター',
    inspContext: '/api/context',
    inspHeatmap: '/api/heatmap',
    inspExt: '__agyPrismExt',
    inspDiag: '診断スナップショット',
    inspFilterPh: 'キーや文字列で絞り込み...',
    inspBtnRefresh: '取得',
    inspBtnCopyJson: 'JSON コピー',
    inspBtnCopyPrompt: 'AI 開発プロンプトをコピー',
    inspIncludeSchema: 'ライブ /api/context スキーマ例を添付',
    inspApiCheatTitle: 'Sidecar HTTP エンドポイント一覧 (POST は X-Sidecar-Token 必須)',
    noMatchLines: '（一致する行がありません）',
    noExtAttached: 'CDP 未接続または __agyPrismExt が未初期化です。',
    labTitle: 'スタイル・レイアウト実験室',
    labOverviewWidth: 'Overview パネル幅 (0 = 標準 320px)',
    labFontScale: 'フッターレンズ倍率 (0.85–1.25)',
    labInsightsExpanded: 'ホーム Insights カードを初期展開する',
    labCustomCssToggle: 'カスタム CSS を注入 (custom.css)',
    labCustomCssPh: '/* Antigravity デスクトップに注入するカスタム CSS */',
    labBtnSave: 'ラボ設定を保存',
    labBtnReset: '既定に戻す',
    updReady: '準備完了',
    updChecking: '確認中…',
    updApplying: '更新中…',
    updFailed: '失敗: ',
    updAvailable: '新版あり ',
    updSwitch: '切替可 ',
    updUpToDate: '最新です',
    updClickCheck: 'クリックして確認',
    updBtnCheck: '今すぐ確認',
    updBtnApply: '更新する',
    updBtnSwitch: '切り替える',
    msgReady: '準備完了。',
    msgReinjected: '接続中の全ページへ CDP 再注入を要求しました。',
    msgCacheCleared: 'SQLite・ヒートマップ・アップデーターのキャッシュを消去しました。',
    msgRestarting: 'Sidecar を再起動しています (約 2 秒で自動復旧)...',
    msgCopiedDiag: 'サニタイズ済み診断 JSON をコピーしました。',
    msgSampleCreated: 'サンプル拡張を生成しました: ',
    msgSampleExists: 'サンプルは既に存在します: ',
    msgExtReloaded: 'ユーザー拡張を再読込しました。',
    msgJsonCopied: 'インスペクター JSON をコピーしました。',
    msgPromptCopied: 'AI 開発プロンプトをコピーしました。',
    msgLabSaved: 'ラボ設定を保存しデスクトップへ同期しました。',
    msgLabReset: 'ラボ設定を既定値に戻しました。',
    msgActionFailed: '操作に失敗しました。Sidecar ログを確認してください。',
  },
});

export function buildDevConsoleStyles() {
  return `
    .dev-console { display: flex; flex-direction: column; gap: 10px; width: 100%; }
    .dev-console[hidden] { display: none; }
    .dev-card { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border, rgba(142,142,147,0.22)); background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent)); font-size: 12px; }
    .dev-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--foreground, #ebebeb); }
    .dev-kpi-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    .dev-kpi { padding: 6px 8px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.22)) 70%, transparent); background: color-mix(in srgb, var(--background, #141414) 50%, transparent); min-width: 0; }
    .dev-kpi-k { font-size: 10.5px; color: var(--muted-foreground, #8e8e93); margin-bottom: 2px; }
    .dev-kpi-v { font-size: 11.5px; font-weight: 500; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dev-pill-row { display: flex; flex-wrap: wrap; gap: 5px; }
    .dev-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.26)) 80%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 4%, transparent); }
    .dev-pill[data-tone="ok"] { border-color: rgba(34, 197, 94, 0.38); color: light-dark(#15803d, #4ade80); }
    .dev-pill[data-tone="warn"] { border-color: rgba(234, 179, 8, 0.45); color: light-dark(#b45309, #facc15); }
    .dev-pill[data-tone="err"] { border-color: rgba(239, 68, 68, 0.45); color: light-dark(#dc2626, #f87171); }
    .dev-path { font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; color: var(--muted-foreground, #8e8e93); word-break: break-all; padding: 4px 7px; border-radius: 6px; background: color-mix(in srgb, var(--background, #141414) 55%, transparent); }
    .dev-ext-list { display: flex; flex-direction: column; gap: 5px; }
    .dev-ext-item { display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.22)) 75%, transparent); }
    .dev-ext-item-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .dev-ext-name { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .dev-ext-meta { font-size: 10.5px; color: var(--muted-foreground, #8e8e93); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
    .dev-ext-err { font-size: 10.5px; color: #f87171; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; word-break: break-word; }
    .dev-seg { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
    .dev-seg button { border: 1px solid var(--border, rgba(142,142,147,0.24)); background: transparent; color: var(--muted-foreground, #8e8e93); border-radius: 7px; padding: 4px 4px; font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dev-seg button[data-active="true"] { border-color: #388bfd; color: var(--foreground, #ebebeb); background: rgba(56, 139, 253, 0.14); font-weight: 500; }
    .dev-filter { width: 100%; padding: 5px 8px; border-radius: 7px; border: 1px solid var(--border, rgba(142,142,147,0.26)); background: var(--background, transparent); color: inherit; font: inherit; font-size: 11.5px; box-sizing: border-box; }
    .dev-json { width: 100%; max-height: 220px; overflow: auto; margin: 0; padding: 8px; border-radius: 8px; border: 1px solid var(--border, rgba(142,142,147,0.22)); background: color-mix(in srgb, var(--background, #0d1117) 72%, transparent); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10.8px; line-height: 1.4; white-space: pre-wrap; word-break: break-word; box-sizing: border-box; }
    .dev-details { border-radius: 12px; border: 1px solid var(--border, rgba(142,142,147,0.22)); background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent)); padding: 9px 12px; font-size: 12px; }
    .dev-details > summary { cursor: pointer; font-size: 12.5px; font-weight: 600; list-style: none; display: flex; align-items: center; justify-content: space-between; }
    .dev-details > summary::after { content: '▸'; font-size: 11px; color: var(--muted-foreground, #8e8e93); transition: transform .15s ease; }
    .dev-details[open] > summary::after { transform: rotate(90deg); }
    .dev-details-body { display: flex; flex-direction: column; gap: 8px; margin-top: 9px; padding-top: 8px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.22)) 60%, transparent); }
    .dev-api-list { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; font-size: 10.8px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; color: var(--muted-foreground, #8e8e93); }
    .dev-btn-danger { border-color: rgba(239, 68, 68, 0.42); color: light-dark(#dc2626, #f87171); }
    .dev-btn-danger:hover { border-color: #ef4444; color: #ef4444; }
  `;
}

export function buildDevConsoleMarkup({ version = '2.1.1-pre-dev', extensionsDir = '' } = {}) {
  const esc = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const extDirText = extensionsDir || '~/.gemini/config/agy-prism-ui/extensions';
  return `
  <section class="dev-console sidebar-view" id="sidebar-dev" role="tabpanel" aria-labelledby="sidebar-tab-dev" tabindex="0" hidden>
    <div class="dev-card" data-dev-runtime>
      <div class="dev-card-head">
        <span data-dev-i18n="runtimeTitle">Runtime &amp; Diagnostics</span>
        <span class="dev-pill">v${esc(version)}</span>
      </div>
      <div class="dev-kpi-grid">
        <div class="dev-kpi"><div class="dev-kpi-k" data-dev-i18n="sidecarLabel">Sidecar</div><div class="dev-kpi-v" data-dev-kpi="sidecar">--</div></div>
        <div class="dev-kpi"><div class="dev-kpi-k" data-dev-i18n="cdpLabel">CDP Targets</div><div class="dev-kpi-v" data-dev-kpi="cdp">--</div></div>
        <div class="dev-kpi"><div class="dev-kpi-k" data-dev-i18n="pollerLabel">Quota Poller</div><div class="dev-kpi-k-wrap"><div class="dev-kpi-v" data-dev-kpi="poller">--</div></div></div>
        <div class="dev-kpi"><div class="dev-kpi-k" data-dev-i18n="cacheLabel">SQLite Cache</div><div class="dev-kpi-v" data-dev-kpi="cache">--</div></div>
      </div>
      <div class="dev-kpi-k" data-dev-i18n="versionsLabel">Injected Modules</div>
      <div class="dev-pill-row" data-dev-versions></div>
      <div class="dev-actions">
        <button type="button" class="dev-btn dev-btn-primary" data-dev-op="reinject" data-dev-i18n="btnReinject">Re-inject CDP</button>
        <button type="button" class="dev-btn" data-dev-op="clear-cache" data-dev-i18n="btnClearCache">Clear Caches</button>
        <button type="button" class="dev-btn" data-dev-op="copy-diag" data-dev-i18n="btnCopyDiag">Copy Diagnostics</button>
        <button type="button" class="dev-btn dev-btn-danger" data-dev-op="restart" data-dev-i18n="btnRestart">Restart Sidecar</button>
      </div>
      <div class="dev-msg" data-dev-runtime-msg data-dev-i18n="msgReady">Ready.</div>
    </div>

    <div class="dev-card" data-dev-extensions>
      <div class="dev-card-head">
        <span data-dev-i18n="extTitle">User Extensions Manager</span>
        <span class="dev-pill" data-dev-ext-count>0</span>
      </div>
      <div class="dev-path"><span data-dev-i18n="extDirLabel">Extensions folder</span>: <span data-dev-ext-dir>${esc(extDirText)}</span></div>
      <label class="setting-check"><input type="checkbox" data-dev-toggle="enableUserExtensions" checked /><span data-dev-i18n="extMasterToggle">Enable user extensions (__agyPrismExt)</span></label>
      <div class="dev-ext-list" data-dev-ext-list></div>
      <div class="dev-kpi-k" data-dev-i18n="extRegistryLabel">Active runtime registry</div>
      <div class="dev-pill-row" data-dev-ext-registry></div>
      <div class="dev-actions">
        <button type="button" class="dev-btn dev-btn-primary" data-dev-ext-op="sample" data-dev-i18n="extBtnSample">Generate Sample</button>
        <button type="button" class="dev-btn" data-dev-ext-op="reload" data-dev-i18n="extBtnReload">Reload Extensions</button>
        <button type="button" class="dev-btn" data-dev-ext-op="refresh" data-dev-i18n="extBtnRefresh">Refresh</button>
      </div>
      <div class="dev-msg" data-dev-ext-msg></div>
    </div>

    <div class="dev-card" data-dev-inspector>
      <div class="dev-card-head">
        <span data-dev-i18n="inspectorTitle">Live Payload &amp; API Inspector</span>
      </div>
      <div class="dev-seg">
        <button type="button" data-dev-insp="context" data-active="true" data-dev-i18n="inspContext">/api/context</button>
        <button type="button" data-dev-insp="heatmap" data-active="false" data-dev-i18n="inspHeatmap">/api/heatmap</button>
        <button type="button" data-dev-insp="ext" data-active="false" data-dev-i18n="inspExt">__agyPrismExt</button>
        <button type="button" data-dev-insp="diag" data-active="false" data-dev-i18n="inspDiag">Diagnostics</button>
      </div>
      <input type="search" class="dev-filter" data-dev-insp-filter data-dev-placeholder="inspFilterPh" placeholder="Filter keys or text..." />
      <pre class="dev-json" data-dev-insp-pre>{}</pre>
      <div class="dev-actions">
        <button type="button" class="dev-btn" data-dev-insp-op="refresh" data-dev-i18n="inspBtnRefresh">Pull</button>
        <button type="button" class="dev-btn" data-dev-insp-op="copy-json" data-dev-i18n="inspBtnCopyJson">Copy JSON</button>
        <button type="button" class="dev-btn dev-btn-primary" data-dev-insp-op="copy-prompt" data-dev-i18n="inspBtnCopyPrompt">Copy AI Dev Prompt</button>
      </div>
      <label class="setting-check"><input type="checkbox" data-dev-include-schema checked /><span data-dev-i18n="inspIncludeSchema">Include live /api/context schema</span></label>
      <details>
        <summary class="dev-kpi-k" style="cursor:pointer" data-dev-i18n="inspApiCheatTitle">Sidecar API Cheat Sheet (POST requires X-Sidecar-Token)</summary>
        <ul class="dev-api-list" style="margin-top:6px">
          <li>GET /api/context · GET /api/heatmap</li>
          <li>GET|POST /api/settings · GET /api/update/status</li>
          <li>GET /api/dev/diagnostics · POST /api/dev/reinject</li>
          <li>POST /api/dev/clear-cache · POST /api/dev/restart</li>
          <li>GET /api/dev/extensions · POST /api/dev/extensions/reload</li>
          <li>GET|POST /api/dev/config · /api/dev/custom-css · /api/dev/prompt</li>
        </ul>
      </details>
      <div class="dev-msg" data-dev-insp-msg></div>
    </div>

    <details class="dev-details" data-dev-panel>
      <summary data-dev-i18n="labTitle">Style &amp; Layout Lab</summary>
      <div class="dev-details-body">
        <div class="dev-row"><span data-dev-i18n="labOverviewWidth">Overview drawer width (0 = native 320px)</span><input class="dev-num" type="number" min="0" max="520" step="10" value="0" data-dev-input="overviewWidthPx" /></div>
        <div class="dev-row"><span data-dev-i18n="labFontScale">Footer lens scale (0.85–1.25)</span><input class="dev-num" type="number" min="0.85" max="1.25" step="0.05" value="1" data-dev-input="uiFontScale" /></div>
        <label class="setting-check"><input type="checkbox" data-dev-toggle="insightsDefaultExpanded" /><span data-dev-i18n="labInsightsExpanded">Expand Home Insights strip by default</span></label>
        <label class="setting-check"><input type="checkbox" data-dev-toggle="customCssEnabled" /><span data-dev-i18n="labCustomCssToggle">Inject custom CSS (custom.css)</span></label>
        <textarea class="dev-textarea" data-dev-css data-dev-placeholder="labCustomCssPh" placeholder="/* Custom CSS injected into Antigravity desktop */"></textarea>
        <div class="dev-actions">
          <button type="button" class="dev-btn dev-btn-primary" data-dev-btn="save" data-dev-i18n="labBtnSave">Save Lab Config</button>
          <button type="button" class="dev-btn" data-dev-btn="reset" data-dev-i18n="labBtnReset">Reset Defaults</button>
        </div>
        <div class="dev-msg" data-dev-msg></div>
      </div>
    </details>
  </section>`;
}

export function getDevConsoleClientScript() {
  return `
    const devConsole = (() => {
      const DEV_I18N = ${JSON.stringify(DEV_CONSOLE_I18N)};
      let devLang = 'zh-CN';
      let lastDiag = null;
      let lastExtData = null;
      let inspSource = 'context';
      let inspPayload = null;
      let inspEmptyNoteKey = '';
      let inspSeq = 0;
      let labDirty = false;
      const dt = (k) => (DEV_I18N[devLang] || DEV_I18N.en)[k] || DEV_I18N.en[k] || k;

      function currentConvId() {
        try {
          const p = new URLSearchParams(window.location.search || '');
          return p.get('conversationId') || window.sidecar?.conversationId || '';
        } catch {
          return '';
        }
      }

      async function fetchJson(path, init = undefined) {
        const api = apiOptions(path);
        const headers = { ...api.headers, ...(init?.headers || {}) };
        const res = await fetch(api.url, { ...init, headers });
        if (!res || !res.ok) throw new Error('HTTP ' + (res?.status || 'ERR'));
        const body = await res.json();
        if (body && typeof body === 'object' && body.ok === false) {
          throw new Error(String(body.error || 'Operation rejected'));
        }
        return body;
      }

      async function copyText(text) {
        if (typeof navigator?.clipboard?.writeText !== 'function') {
          throw new Error('Clipboard API unavailable');
        }
        await navigator.clipboard.writeText(String(text ?? ''));
      }

      function cdpLabel(state) {
        if (state === 'ok') return dt('cdpOk');
        if (state === 'missing') return dt('cdpMissing');
        if (state === 'unreachable') return dt('cdpUnreachable');
        return dt('cdpUnknown');
      }

      function skipLabel(reason) {
        if (reason === 'invalid_name') return dt('skipInvalidName');
        if (reason === 'too_large') return dt('skipTooLarge');
        if (reason === 'limit_exceeded') return dt('skipLimit');
        return String(reason || '');
      }

      function fmtUptime(sec) {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        if (s < 60) return s + 's';
        if (s < 3600) return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
        return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
      }

      function renderRuntimePanel(diag) {
        lastDiag = diag;
        const root = document.querySelector('[data-dev-runtime]');
        if (!root || !diag) return;
        const sc = diag.sidecar || {};
        const cdp = diag.cdp || {};
        const qp = diag.quotaPoller || {};
        const setKpi = (k, txt) => {
          const el = root.querySelector('[data-dev-kpi="' + k + '"]');
          if (el) el.textContent = txt;
        };
        setKpi('sidecar', 'PID ' + (sc.pid || '--') + ' · ' + fmtUptime(sc.uptimeSec) + (sc.port ? ' · :' + sc.port : ''));
        setKpi('cdp', cdpLabel(cdp.cdpState) + ' · ' + (cdp.connectedTargets ?? 0) + '/' + (cdp.totalPages ?? 0) + (cdp.port ? ' · :' + cdp.port : ''));
        const tier = qp.inFlight ? dt('tierSyncing') : (qp.activeConvCount >= 2 ? dt('tierBurst') : qp.lastAttemptOk === false ? dt('tierErr') : dt('tierNormal'));
        setKpi('poller', tier + ' · ' + (qp.activeConvCount ?? 0) + ' ' + dt('convUnit'));
        setKpi('cache', String(diag.sqliteCacheSize ?? 0) + ' ' + dt('dbUnit'));

        const verRow = root.querySelector('[data-dev-versions]');
        if (verRow) {
          const vers = cdp.versions || {};
          const entries = Object.entries(vers);
          verRow.replaceChildren();
          if (!entries.length) {
            const p = document.createElement('span');
            p.className = 'dev-pill';
            p.dataset.tone = cdp.cdpState === 'ok' ? 'warn' : 'err';
            p.textContent = cdp.cdpState === 'ok' ? dt('pendingInject') : dt('offline');
            verRow.appendChild(p);
          } else {
            for (const [k, v] of entries) {
              const p = document.createElement('span');
              p.className = 'dev-pill';
              p.dataset.tone = 'ok';
              p.textContent = k + ':' + v;
              verRow.appendChild(p);
            }
          }
        }
      }

      function renderExtensionsPanel(extData, diag) {
        lastExtData = extData;
        const root = document.querySelector('[data-dev-extensions]');
        if (!root || !extData) return;
        const dirEl = root.querySelector('[data-dev-ext-dir]');
        if (dirEl && extData?.dir) dirEl.textContent = extData.dir;
        const files = Array.isArray(extData?.files) ? extData.files : [];
        const countEl = root.querySelector('[data-dev-ext-count]');
        if (countEl) countEl.textContent = files.filter(f => f.enabled).length + '/' + files.length;

        const report = diag?.cdp?.extReport || null;
        const scriptMap = new Map();
        for (const s of (report?.scripts || [])) scriptMap.set(s.name, s);

        const listEl = root.querySelector('[data-dev-ext-list]');
        if (listEl) {
          listEl.replaceChildren();
          if (!files.length) {
            const empty = document.createElement('div');
            empty.className = 'dev-msg';
            empty.textContent = dt('extEmpty');
            listEl.appendChild(empty);
          } else {
            for (const f of files) {
              const item = document.createElement('div');
              item.className = 'dev-ext-item';
              const top = document.createElement('div');
              top.className = 'dev-ext-item-top';
              const label = document.createElement('label');
              label.className = 'setting-check';
              const cb = document.createElement('input');
              cb.type = 'checkbox';
              cb.checked = Boolean(f.enabled);
              cb.disabled = Boolean(f.skippedReason);
              cb.addEventListener('change', async () => {
                const msgEl = document.querySelector('[data-dev-ext-msg]');
                try {
                  await fetchJson('/api/dev/extensions/toggle', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: f.name, enabled: cb.checked }),
                  });
                  if (msgEl) msgEl.textContent = '';
                  await refresh();
                } catch {
                  cb.checked = !cb.checked;
                  if (msgEl) msgEl.textContent = dt('msgActionFailed');
                }
              });
              const nm = document.createElement('span');
              nm.className = 'dev-ext-name';
              nm.textContent = f.name;
              label.appendChild(cb);
              label.appendChild(nm);

              const rec = scriptMap.get(f.name);
              const badge = document.createElement('span');
              badge.className = 'dev-pill';
              if (f.skippedReason) {
                badge.dataset.tone = 'warn';
                badge.textContent = skipLabel(f.skippedReason);
              } else if (!f.enabled) {
                badge.textContent = dt('extDisabled');
              } else if (rec) {
                badge.dataset.tone = rec.ok ? 'ok' : 'err';
                badge.textContent = rec.ok ? ((rec.registered?.length || 0) + ' ' + dt('regUnit') + ' · ' + rec.durationMs + 'ms') : dt('extError');
              } else {
                badge.textContent = Math.max(1, Math.ceil((f.size || 0) / 1024)) + 'KB';
              }
              top.appendChild(label);
              top.appendChild(badge);
              item.appendChild(top);
              if (rec && !rec.ok && rec.error) {
                const errEl = document.createElement('div');
                errEl.className = 'dev-ext-err';
                errEl.textContent = rec.error;
                item.appendChild(errEl);
              }
              listEl.appendChild(item);
            }
          }
        }

        const regEl = root.querySelector('[data-dev-ext-registry]');
        if (regEl) {
          regEl.replaceChildren();
          const l = report?.list || { lenses: [], overviewSections: [], heatmapThemes: [], styles: [], snapshotListeners: 0, heatmapListeners: 0 };
          const items = [
            dt('regLenses') + ':' + (l.lenses?.length || 0),
            dt('regOverview') + ':' + (l.overviewSections?.length || 0),
            dt('regThemes') + ':' + (l.heatmapThemes?.length || 0),
            dt('regStyles') + ':' + (l.styles?.length || 0),
            dt('regHooks') + ':' + ((l.snapshotListeners || 0) + (l.heatmapListeners || 0)),
          ];
          for (const text of items) {
            const p = document.createElement('span');
            p.className = 'dev-pill';
            p.textContent = text;
            regEl.appendChild(p);
          }
        }
      }

      function renderInspectorJson() {
        const pre = document.querySelector('[data-dev-insp-pre]');
        if (!pre) return;
        const payload = inspEmptyNoteKey ? { note: dt(inspEmptyNoteKey) } : (inspPayload ?? {});
        const raw = JSON.stringify(payload, null, 2);
        const q = (document.querySelector('[data-dev-insp-filter]')?.value || '').trim().toLowerCase();
        if (!q) {
          pre.textContent = raw;
          return;
        }
        const lines = raw.split('\\n').filter(line => line.toLowerCase().includes(q));
        pre.textContent = lines.length ? lines.join('\\n') : dt('noMatchLines');
      }

      async function pullInspectorData() {
        const seq = ++inspSeq;
        const src = inspSource;
        const msgEl = document.querySelector('[data-dev-insp-msg]');
        try {
          let nextPayload = null;
          let noteKey = '';
          if (src === 'ext') {
            const freshDiag = await fetchJson('/api/dev/diagnostics');
            if (seq !== inspSeq) return;
            lastDiag = freshDiag;
            renderRuntimePanel(freshDiag);
            if (lastExtData) renderExtensionsPanel(lastExtData, freshDiag);
            if (freshDiag?.cdp?.extReport) nextPayload = freshDiag.cdp.extReport;
            else noteKey = 'noExtAttached';
          } else if (src === 'diag') {
            const freshDiag = await fetchJson('/api/dev/diagnostics');
            if (seq !== inspSeq) return;
            lastDiag = freshDiag;
            nextPayload = freshDiag;
          } else if (src === 'heatmap') {
            const hm = await fetchJson('/api/heatmap');
            if (seq !== inspSeq) return;
            nextPayload = {
              generatedAt: hm?.generatedAt,
              totals: hm?.sources?.all?.totals,
              scale: hm?.sources?.all?.weeks52?.scale,
              conversationCount: Object.keys(hm?.byConversation || {}).length,
              recentDays: (hm?.sources?.all?.last14Days || []).slice(-5),
            };
          } else {
            const cid = currentConvId();
            const path = cid ? ('/api/context?conversationId=' + encodeURIComponent(cid)) : '/api/context';
            nextPayload = await fetchJson(path);
            if (seq !== inspSeq) return;
          }
          inspPayload = nextPayload;
          inspEmptyNoteKey = noteKey;
          renderInspectorJson();
          if (msgEl) msgEl.textContent = '';
        } catch {
          if (seq !== inspSeq) return;
          if (msgEl) msgEl.textContent = dt('msgActionFailed');
        }
      }

      async function refresh() {
        try {
          const [diag, extData, cfg, cssObj] = await Promise.all([
            fetchJson('/api/dev/diagnostics'),
            fetchJson('/api/dev/extensions'),
            fetchJson('/api/dev/config'),
            fetchJson('/api/dev/custom-css'),
          ]);
          renderRuntimePanel(diag);
          renderExtensionsPanel(extData, diag);
          const masterToggle = document.querySelector('#sidebar-dev [data-dev-extensions] [data-dev-toggle="enableUserExtensions"]');
          if (masterToggle) masterToggle.checked = Boolean(cfg.enableUserExtensions);
          if (!labDirty) {
            for (const el of document.querySelectorAll('#sidebar-dev [data-dev-panel] [data-dev-toggle]')) {
              el.checked = Boolean(cfg[el.dataset.devToggle]);
            }
            for (const el of document.querySelectorAll('#sidebar-dev [data-dev-panel] [data-dev-input]')) {
              el.value = String(cfg[el.dataset.devInput] ?? '');
            }
            const area = document.querySelector('#sidebar-dev [data-dev-css]');
            if (area) area.value = String(cssObj?.css || '');
          }
          if (!inspPayload && !inspEmptyNoteKey) await pullInspectorData();
        } catch {}
      }

      function applyLocale(lang) {
        devLang = DEV_I18N[lang] ? lang : 'en';
        const root = document.getElementById('sidebar-dev');
        if (root) {
          root.lang = devLang;
          for (const el of root.querySelectorAll('[data-dev-i18n]')) {
            const k = el.getAttribute('data-dev-i18n');
            if (k) el.textContent = dt(k);
          }
          for (const el of root.querySelectorAll('[data-dev-placeholder]')) {
            const k = el.getAttribute('data-dev-placeholder');
            if (k) el.setAttribute('placeholder', dt(k));
          }
        }
        const tabDev = document.getElementById('sidebar-tab-dev');
        if (tabDev) tabDev.textContent = dt('tabDev');
        if (lastDiag) renderRuntimePanel(lastDiag);
        if (lastExtData) renderExtensionsPanel(lastExtData, lastDiag);
        if (inspPayload || inspEmptyNoteKey) renderInspectorJson();
      }

      const labPanel = document.querySelector('#sidebar-dev [data-dev-panel]');
      labPanel?.addEventListener('input', () => { labDirty = true; });
      labPanel?.addEventListener('change', () => { labDirty = true; });

      document.querySelectorAll('[data-dev-op]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const op = btn.dataset.devOp;
          const msgEl = document.querySelector('[data-dev-runtime-msg]');
          try {
            if (op === 'reinject') {
              await fetchJson('/api/dev/reinject', { method: 'POST' });
              if (msgEl) msgEl.textContent = dt('msgReinjected');
              setTimeout(() => void refresh(), 350);
            } else if (op === 'clear-cache') {
              await fetchJson('/api/dev/clear-cache', { method: 'POST' });
              if (msgEl) msgEl.textContent = dt('msgCacheCleared');
              void refresh();
            } else if (op === 'copy-diag') {
              const diag = await fetchJson('/api/dev/diagnostics');
              lastDiag = diag;
              renderRuntimePanel(diag);
              await copyText(JSON.stringify(diag, null, 2));
              if (msgEl) msgEl.textContent = dt('msgCopiedDiag');
            } else if (op === 'restart') {
              await fetchJson('/api/dev/restart', { method: 'POST' });
              if (msgEl) msgEl.textContent = dt('msgRestarting');
            }
          } catch {
            if (msgEl) msgEl.textContent = dt('msgActionFailed');
          }
        });
      });

      document.querySelector('#sidebar-dev [data-dev-toggle="enableUserExtensions"]')?.addEventListener('change', async (ev) => {
        const cb = ev.target;
        const msgEl = document.querySelector('[data-dev-ext-msg]');
        try {
          await fetchJson('/api/dev/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enableUserExtensions: Boolean(cb.checked) }),
          });
          if (msgEl) msgEl.textContent = '';
          await refresh();
        } catch {
          cb.checked = !cb.checked;
          if (msgEl) msgEl.textContent = dt('msgActionFailed');
        }
      });

      document.querySelectorAll('[data-dev-ext-op]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const op = btn.dataset.devExtOp;
          const msgEl = document.querySelector('[data-dev-ext-msg]');
          try {
            if (op === 'sample') {
              const res = await fetchJson('/api/dev/extensions/sample', { method: 'POST' });
              if (msgEl) msgEl.textContent = (res.created ? dt('msgSampleCreated') : dt('msgSampleExists')) + (res.name || 'hello-lens.js');
            } else if (op === 'reload') {
              await fetchJson('/api/dev/extensions/reload', { method: 'POST' });
              if (msgEl) msgEl.textContent = dt('msgExtReloaded');
            } else if (msgEl) {
              msgEl.textContent = '';
            }
            await refresh();
          } catch {
            if (msgEl) msgEl.textContent = dt('msgActionFailed');
          }
        });
      });

      document.querySelectorAll('[data-dev-insp]').forEach(btn => {
        btn.addEventListener('click', async () => {
          inspSource = btn.dataset.devInsp || 'context';
          document.querySelectorAll('[data-dev-insp]').forEach(b => { b.dataset.active = String(b === btn); });
          await pullInspectorData();
        });
      });
      document.querySelector('[data-dev-insp-filter]')?.addEventListener('input', renderInspectorJson);
      document.querySelectorAll('[data-dev-insp-op]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const op = btn.dataset.devInspOp;
          const msgEl = document.querySelector('[data-dev-insp-msg]');
          try {
            if (op === 'refresh') {
              await pullInspectorData();
            } else if (op === 'copy-json') {
              const text = document.querySelector('[data-dev-insp-pre]')?.textContent || '{}';
              await copyText(text);
              if (msgEl) msgEl.textContent = dt('msgJsonCopied');
            } else if (op === 'copy-prompt') {
              const inc = document.querySelector('[data-dev-include-schema]')?.checked ? '1' : '0';
              const cid = currentConvId();
              const path = '/api/dev/prompt?includeSchema=' + inc + (cid ? ('&conversationId=' + encodeURIComponent(cid)) : '');
              const obj = await fetchJson(path);
              await copyText(obj.prompt || '');
              if (msgEl) msgEl.textContent = dt('msgPromptCopied');
            }
          } catch {
            if (msgEl) msgEl.textContent = dt('msgActionFailed');
          }
        });
      });

      document.querySelector('#sidebar-dev [data-dev-btn="save"]')?.addEventListener('click', async () => {
        const panel = document.querySelector('#sidebar-dev [data-dev-panel]');
        const msgEl = panel?.querySelector('[data-dev-msg]');
        if (!panel) return;
        const patch = {};
        for (const el of panel.querySelectorAll('[data-dev-toggle]')) patch[el.dataset.devToggle] = Boolean(el.checked);
        for (const el of panel.querySelectorAll('[data-dev-input]')) patch[el.dataset.devInput] = Number(el.value);
        const css = panel.querySelector('[data-dev-css]')?.value || '';
        try {
          await fetchJson('/api/dev/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
          await fetchJson('/api/dev/custom-css', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ css }) });
          labDirty = false;
          if (msgEl) msgEl.textContent = dt('msgLabSaved');
        } catch {
          if (msgEl) msgEl.textContent = dt('msgActionFailed');
        }
      });

      document.querySelector('#sidebar-dev [data-dev-btn="reset"]')?.addEventListener('click', async () => {
        const panel = document.querySelector('#sidebar-dev [data-dev-panel]');
        const msgEl = panel?.querySelector('[data-dev-msg]');
        try {
          await fetchJson('/api/dev/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customCssEnabled: false, overviewWidthPx: 0, uiFontScale: 1, insightsDefaultExpanded: false }),
          });
          labDirty = false;
          await refresh();
          if (msgEl) msgEl.textContent = dt('msgLabReset');
        } catch {
          if (msgEl) msgEl.textContent = dt('msgActionFailed');
        }
      });

      return { applyLocale, refresh, t: dt };
    })();
  `;
}
