# 更新日志 / Changelog

本文件按时间倒序记录 **Agy Prism UI (`agy-prism-ui`)** 各正式版本面向用户的功能更新、视觉优化与稳定性修复。

This file documents user-facing feature additions, visual refinements, and stability fixes for **Agy Prism UI (`agy-prism-ui`)** in reverse chronological order.

---

## [v3.0.0-pre4](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre4) — 2026-12-31 *(Preview)*

### 中文

- **缓解 Antigravity 侧边栏 PDF 预览打开/关闭时的长时间卡死与高资源占用（`deck/pdf_perf.mjs`、`deck/runtime.mjs`）**：
  - 针对内置 PDF.js `TextLayer` 将 `0×0` 测宽 `<canvas>` 挂载在主文档 DOM 上反复调用 `measureText()` 导致 Chromium 同步触发数百次全页 `RecalcStyle` / `Layout`（打开/关闭卡顿数十秒）的上游缺陷，新增轻量级游离画布测宽守卫（仅作用于同文档 `0×0` 已挂载画布与绝对 `px` 字体，零 `<iframe>`、零额外 DOM 节点、`0.0000 px` 字宽误差）。
  - 完整兼容 Canvas2D `save()` / `restore()` / `reset()`、画布尺寸重置、文本渲染属性同步、非原始参数防重入、热重载待提交字体回刷与异常原子回滚，卸载时无残留恢复原生原型。
- **优化侧边栏预览切换期间的插件 Observer 与布局开销（`deck/runtime.mjs`、`optical_theme.mjs`）**：
  - 为 `Insights` 侧栏导航锚点定位新增权威命中缓存与侧栏变更失效机制，消除重复 `getComputedStyle()` 祖先链遍历。
  - 在 `uiObserver` 与 Optical `codeObserver` 中忽略右侧辅助面板的 PDF `.textLayer` / `.pdfViewer` / `.xterm` 等非对话预览 DOM 抖动，同时保留子代理对话区、`overview-panel` 挂载及末个聊天容器卸载的即时响应。

### English

- **Mitigated Prolonged Freeze & Resource Spike When Opening/Closing Sidebar PDF Previews (`deck/pdf_perf.mjs`, `deck/runtime.mjs`)**:
  - Added a surgical detached-canvas measurement guard for Antigravity's built-in PDF.js `TextLayer` `0×0` connected `<canvas>` (`width === 0 && height === 0 && isConnected`) with strict absolute `px` fonts, preventing Blink synchronous full-document `RecalcStyle` / `Layout` storms on interleaved `span` insertion and `measureText()` calls (zero `<iframe>`, zero extra DOM nodes, `0.0000 px` metric drift).
  - Preserves native Canvas2D `save()` / `restore()` / `reset()`, canvas width/height reset semantics, text-rendering state sync, primitive-string re-entrancy guards, hot-reload pending font flushing, and atomic preflight/rollback on disposal.
- **Reduced Observer & Style-Recalc Overhead During Sidebar Preview Transitions (`deck/runtime.mjs`, `optical_theme.mjs`)**:
  - Cached authoritative `Insights` sidebar nav placement (invalidated on sidebar mutations) to avoid redundant `getComputedStyle()` ancestor walks across `readState()` and observer ticks.
  - Filtered non-chat preview DOM churn (`.textLayer`, `.annotationLayer`, `.pdfViewer`, `.xterm`, and non-chat right-pane mutations) in both `uiObserver` and `codeObserver` while still reacting immediately to `overview-panel` mounts, subagent composers, and final chat-surface removals.

---

## [v3.0.0-pre3](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre3) — 2026-12-29 *(Preview)*

### 中文

- **修复 VS Code / IDE Antigravity 对话在 Insights 中未归入 `IDE` 标签页的问题（`heatmap.mjs`）**：
  - 针对新版 VS Code Antigravity 扩展改为共用 `~/.gemini/antigravity/conversations/` 目录的场景，新增单会话只读 `trajectory_meta.source` 解析（`22` VS Code / `23` Visual Studio / `20` Cider 归类为 `ide`，`17` 归类为 `cli`，其余回退目录默认来源，并透传瞬态 SQLite 锁/I/O 错误防止误缓存回退分类）。
  - 磁盘缓存升级至 `v4` 并记录目录键 `sourceKey` 与严格来源白名单校验（防止畸形来源键触发聚合异常或跨目录 Peer Cache 错配）；从 `v3` 升级时自动保留离线跨端（如已停止 WSL）会话的临时缓存记录，待对应环境再次上线后自动重解析并刷新归类。
- **修复 Windows 跨端扫描 WSL 时 `/root/.gemini` `EPERM` 导致 `activeOrigins` 置空的问题（`wsl_env.mjs`）**：
  - 在 `discoverCrossBoundaryGeminiRootsAsync()` 中将多用户家目录与 `/root/.gemini` 的权限拒绝（`EPERM` / `EACCES`）视为正常的无权访问而非发行版异常，同时对瞬态 I/O 错误（如 `EIO`）继续保持离线保护，避免运行中的 WSL 发行版被误标为离线缓存或无法清理已删会话；同步修正跨平台路径拼接兼容 Linux CI。

### English

- **Fixed VS Code / IDE Antigravity Conversations Missing from the Insights `IDE` Tab (`heatmap.mjs`)**:
  - Updated per-conversation read-only SQLite parsing to inspect `trajectory_meta.source` (`22` VS Code / `23` Visual Studio / `20` Cider → `ide`; `17` → `cli`; others fall back to the directory default) so IDE sessions stored in shared `~/.gemini/antigravity/conversations/` directories are accurately attributed to `IDE`, while propagating transient SQLite lock/I/O errors instead of caching fallback classifications.
  - Upgraded the Insights disk cache to `v4` with persisted directory `sourceKey` and strict source validation across local and peer caches; preserves offline cross-boundary `v3` records provisionally during upgrade and automatically reclassifies them once their remote distro is back online.
- **Fixed WSL `/root/.gemini` `EPERM` Clearing `activeOrigins` on Windows (`wsl_env.mjs`)**:
  - Treated `EPERM` / `EACCES` on inaccessible multi-user home and `/root/.gemini` probes as expected permission denials rather than distro failures (while keeping transient `EIO` non-authoritative), preventing running WSL distros from being misclassified as cached/offline or skipping eviction of deleted sessions; normalized share path joining for POSIX portability.

---

## [v3.0.0-pre2](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre2) — 2026-12-28 *(Preview)*

### 中文

- **修复上下文与输出速率 Prism Lens 跳转 `Overview → Telemetry` 失效与悬停交互死区（`deck/lens_styles.mjs`、`deck/page_mount.mjs`）**：
  - 为未钉住态的底栏透镜弹窗补充作用域限定的 10px 悬停桥接（`::after`）与 `pointer-events: auto`（限定 `#deck-metrics-strip:not([data-pinned])`，不干扰已钉住的相邻透镜），修复鼠标从上下文/速率底栏移向右上角 `⤢` 展开按钮时穿过间隙触发 `mouseleave` 关闭弹窗的问题。
  - 为上下文与输出速率底栏透镜新增**双击直达 `Overview → Telemetry`** 快捷交互（保留单击钉住/收起浮窗）；仅在 `openOverviewTelemetry()` 成功后关闭弹窗，并按当前路由自动隐藏或显示无 Overview 面板页面上的 `⤢` 按钮（空闲态保持 0 DOM 写入）。
- **Overview 导航状态机、子代理分栏与 v3.0 生命周期加固（`deck/runtime.mjs`、`deck/page_mount.mjs`、`deck/transport.mjs`）**：
  - 打开 Overview 前自动关闭已展开的 Insights 遮罩，改为基于真实面板可见性（`isOverviewPanelVisible()`）判断开关状态，并补充跨路由异步展开防重入保护（`overviewOpeningAt`）与按路径/令牌隔离的滚动队列，避免快速切页或异步渲染期间误关面板或滚动串台。
  - 增强右侧子代理分栏展开 `Overview → Telemetry` 时的会话切换与隐藏分栏回退主会话逻辑；修复 `DECK_DOM_VERSION` 原地热升级时观察器未重置及退场动画卸载后残留调度问题；在传输层补全重装/`runtimeId` 切换时的子代理缓存失效与 `navigateToConversation` 路径复核。

### English

- **Fixed Context & Speed Prism Lens → `Overview → Telemetry` Navigation & Hover Dead-Zone (`deck/lens_styles.mjs`, `deck/page_mount.mjs`)**:
  - Added a scoped 10px `::after` hover bridge and `pointer-events: auto` for unpinned hover popovers (gated by `#deck-metrics-strip:not([data-pinned])` so pinned sibling lenses are never intercepted), fixing premature `mouseleave` dismissal when moving from the footer pill to the top-right `⤢` expand button.
  - Added a **double-click shortcut** on the Context & Speed footer pill to jump straight to `Overview → Telemetry` (preserving single-click pin/unpin), dismissed the popover only after `openOverviewTelemetry()` succeeds, and hid `⤢` automatically on routes without Overview controls (0 idle DOM mutations).
- **Overview State Machine, Subagent Pane & v3.0 Lifecycle Hardening (`deck/runtime.mjs`, `deck/page_mount.mjs`, `deck/transport.mjs`)**:
  - Automatically closes an active Insights overlay before opening Overview, checks real panel visibility (`isOverviewPanelVisible()`) instead of relying on stale toggle attributes, and adds cross-route async-reveal protection (`overviewOpeningAt`) plus token/path-scoped pending scroll isolation.
  - Improved subagent-pane Overview Telemetry switching and hidden-pane fallback to the parent conversation; reset observers and canceled pending leave animations cleanly on in-place `DECK_DOM_VERSION` upgrades; invalidated subagent transport caches on bundle reinstall/`runtimeId` change and unconditionally revalidated `expectedPath` before `navigateToConversation`.

---

## [v3.0.0-pre](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre) — 2026-12-28 *(Preview)*

### 中文

- **核心模块全面拆分与纯 Node 零依赖拼装架构（`views/`、`deck/`、`heatmap_ui/`、`ui/`、`optical/`、`reload.mjs`）**：
  - 将 `server.mjs` 内嵌的 `UI_HTML` / `HEATMAP_HTML` 及侧栏样式抽离为独立视图模块（`views/sidebar_view.mjs`、`views/sidebar_styles.mjs`、`views/heatmap_page.mjs`），`server.mjs` 聚焦 HTTP API、SQLite Protobuf 遥测与配额调度（`2,459 → 907` 行）。
  - 将 `deck_injector.mjs`（`3,771 → 74` 行）、`heatmap_ui.mjs`（`2,962 → 111` 行）、`ui.mjs`（`1,836 → 75` 行）与 `optical_theme.mjs`（`1,624 → 422` 行）按职责拆分为纯净 `.mjs` 子模块与纯 Node 拼装入口，保持零第三方依赖、原有顶层导出 100% 兼容、自包含浏览器注入脚本及全链路 SHA-256 内容哈希自动版本守卫。
  - 升级 `reload.mjs` 支持递归扫描嵌套子目录热重载（保留 `.update-in-progress` 原子批次保护）。
- **现代原生 CSS 重构（`@layer` / `@container` / `light-dark()`）**：
  - 在侧栏视图（`views/sidebar_styles.mjs`）、Prism Lens Shadow DOM（`deck/lens_styles.mjs`）、Insights 全页与首页卡片 Shadow DOM（`heatmap_ui/styles.mjs`）及 Overview Telemetry Shadow DOM（`overview_ui.mjs`）引入 `@layer` 级联分层与 `light-dark()`，移除上下文告警等处的冗余 `!important`。
  - Insights 全页（`@container hm-page`）与首页活动条（`@container hm-home`）改用容器查询替代视口 `@media (max-width: ...)`，在窄分栏或侧边停靠场景下实现真正的容器级自适应排版。
  - 在 `optical/styles.mjs` 中将插件自有规则（棱镜流光层、流式渐现 `::highlight` 与折叠按钮）收口至 `@layer agy-optical-own` 并使用 `light-dark()` 回退色，同时保持宿主覆盖区（含吸顶代码头与宽表横向滚动）位于未分层规则中，确保 4 套光学主题（Frost / Ivory / Noir / Graphite）跨宿主版本稳定呈现。
- **更新事务完整性与多窗口并发加固（`updater.mjs`、`scripts/`、`deck/`、`heatmap_ui/`、`optical/`、`reload.mjs`、`views/`）**：
  - `updater.mjs` 前置并发更新锁、独占 `.update-in-progress` 标记归属、引入 `validateStagedEsmGraph()` 在落盘前递归校验模块化 ESM 导入图完整性，并升级逐文件回滚（失败时保留备份目录并上报）与底向上空目录清理；安装脚本（`manage-plugin.ps1` / `manage-plugin.sh`）改为同级暂存校验 + 失败回滚。
  - 修复 Home 卡片折叠态热力图 CSS 层级覆盖与光学 Tooltip 重复销毁问题、多窗口更新按钮与 Composer 模型串窗问题、后台状态同步误清待提交操作、畸形热力图本地缓存导致运行时初始化泄漏、`authoritative_iframe` 接管路径复验、长代码块折叠按钮脱离重建，以及侧栏明暗主题优先级与响应乱序防护。

### English

- **Modular Core Architecture & Zero-Dependency Pure-Node Assembly (`views/`, `deck/`, `heatmap_ui/`, `ui/`, `optical/`, `reload.mjs`)**:
  - Extracted embedded `UI_HTML` / `HEATMAP_HTML` and sidebar stylesheets from `server.mjs` (`2,459 → 907` lines) into standalone `views/` modules (`sidebar_view.mjs`, `sidebar_styles.mjs`, `heatmap_page.mjs`).
  - Split `deck_injector.mjs` (`3,771 → 74` lines), `heatmap_ui.mjs` (`2,962 → 111` lines), `ui.mjs` (`1,836 → 75` lines), and `optical_theme.mjs` (`1,624 → 422` lines) by responsibility into clean `.mjs` submodules paired with lightweight pure-Node assemblers—preserving zero third-party dependencies, 100% top-level export compatibility, self-contained browser-injected bundles, and automatic SHA-256 content-hash version guards across all submodules.
  - Upgraded `reload.mjs` to watch nested submodule directories recursively while honoring `.update-in-progress` batch markers and recovering when started mid-update.
- **Modern Native CSS Refactoring (`@layer` / `@container` / `light-dark()`)**:
  - Adopted CSS Cascade Layers (`@layer`) and `light-dark()` across the Sidebar view (`views/sidebar_styles.mjs`), Prism Lens Shadow DOM (`deck/lens_styles.mjs`), Insights full dashboard & Home card Shadow DOMs (`heatmap_ui/styles.mjs`), and Overview Telemetry Shadow DOM (`overview_ui.mjs`), trimming redundant `!important` rules such as context overload tones.
  - Replaced viewport `@media (max-width: ...)` queries in Insights full dashboard (`@container hm-page`) and Home card (`@container hm-home`) with true CSS Container Queries for accurate layout adaptation inside narrow split panes.
  - Isolated plugin-owned Optical UI rules (prism halo layers, `::highlight` ink fade, and fold buttons) into `@layer agy-optical-own` with `light-dark()` fallbacks in `optical/styles.mjs`, while keeping unlayered host overrides (including sticky code headers and wide-table horizontal scroll) safely protected across all 4 optical palettes (Frost / Ivory / Noir / Graphite).
- **Update Integrity & Multi-Window Concurrency Hardening (`updater.mjs`, `scripts/`, `deck/`, `heatmap_ui/`, `optical/`, `reload.mjs`, `views/`)**:
  - Hardened `updater.mjs` with an immediate pre-await concurrency lock, exclusive `.update-in-progress` marker ownership, `validateStagedEsmGraph()` recursive ESM import-graph validation prior to file swap, per-file rollback with backup preservation on partial failure, and bottom-up empty-directory pruning; upgraded `manage-plugin.ps1` / `manage-plugin.sh` to validate staged directories and roll back on copy failures.
  - Fixed collapsed Home heatmap CSS layer precedence and duplicate tooltip disposal, per-target multi-window update action & composer model isolation, unsolicited sync preserving pending user actions, malformed cached heatmap validation & exception-safe runtime init rollback, `authoritative_iframe` path revalidation, folded code-block recovery when headers detach, explicit sidebar light/dark precedence, and out-of-order sidebar response protection.

---

## [v2.3.3](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.3) — 2026-12-28

### 中文

- **内容哈希自动版本守卫（`host_selectors.mjs` / `ui.mjs` / `optical_theme.mjs` / `overview_ui.mjs` / `heatmap_ui.mjs` / `deck_injector.mjs` / `server.mjs`）**：基于 `node:crypto` 对所有浏览器序列化脚本与 DOM 模板自动计算 12 位 SHA-256 哈希（`HOST_SELECTORS_VERSION`、`PRESENTATION_VERSION`、`OPTICAL_THEME_VERSION`、`OVERVIEW_UI_VERSION`、`HEATMAP_UI_VERSION`、`DECK_DOM_VERSION`、`UI_VERSION`），彻底替代手动递增版本号并统一为严格 `!==` 比较，防止漏升版本导致旧 DOM/脚本缓存残留。
- **渐进式收口 DOM 渲染安全边界（`ui.mjs` / `heatmap_ui.mjs` / `deck_injector.mjs` / `server.mjs` / `overview_ui.mjs`）**：引入默认自动转义的 `html` 模板标签、`safeSvg()` SVG 安全校验与 `setSafeHtml()` 统一写入入口（并清理 `tip`/`pop` 清空及侧栏会话 Token 悬浮行为纯 DOM 构造），全面收口原 23 处直接 `.innerHTML =` 写入，在保持亮/暗双主题图标与 SVG 完整呈现的同时消除未转义注入风险。
- **关键路径静默异常可观测性（新增 `debug.mjs`）**：为 `wsl_env.mjs`、`updater.mjs`、`deck_injector.mjs`、`heatmap.mjs`、`server.mjs`、`subagents.mjs`、`settings.mjs`、`quota_poller.mjs`、`sqlite_cache.mjs` 的关键降级路径补充轻量 `debugCatch()`，默认零输出、按 `AGY_PRISM_DEBUG` 环境变量按作用域开启诊断日志，并维护 64 键有界 LRU 错误计数器。
- **核心跨模块 JSDoc 契约注释（`settings.mjs` / `subagents.mjs` / `heatmap.mjs` / `server.mjs`）**：零构建依赖补齐 `PrismSettings`、`SubagentTree`、`HeatmapSnapshot`、`ContextSnapshot` 等 JSDoc `@typedef` 定义，提供编辑器补全与字段漂移检查。
- **开发者自检与防泄漏回归工具（`scripts/check-host-selectors.mjs` / `test/browser-regressions.mjs` / `test/debug-observability.test.mjs`）**：新增零依赖一键选择器自检脚本，读取 `DevToolsActivePort` 直连宿主窗口输出全部 `HOST_SELECTORS` 匹配数与缺失告警；在 `browser-regressions.mjs` 补充「挂载 → 刷新 → 移除 host」生命周期防泄漏回归用例（断言定时器、rAF、`MutationObserver`、`ResizeObserver` 与全局事件监听全部归零）。

### English

- **Content-Hash Automatic Version Guards (`host_selectors.mjs` / `ui.mjs` / `optical_theme.mjs` / `overview_ui.mjs` / `heatmap_ui.mjs` / `deck_injector.mjs` / `server.mjs`)**: Computes deterministic 12-char SHA-256 content hashes via `node:crypto` (`HOST_SELECTORS_VERSION`, `PRESENTATION_VERSION`, `OPTICAL_THEME_VERSION`, `OVERVIEW_UI_VERSION`, `HEATMAP_UI_VERSION`, `DECK_DOM_VERSION`, `UI_VERSION`) to replace manual version bumps across all serialized renderers and templates using strict `!==` comparisons.
- **Safer DOM Rendering & Auto-Escaping Templates (`ui.mjs` / `heatmap_ui.mjs` / `deck_injector.mjs` / `server.mjs` / `overview_ui.mjs`)**: Introduces an auto-escaping `html` tagged template, `safeSvg()` validator, and `setSafeHtml()` sink (plus pure DOM construction for hover-card rows and `replaceChildren()` clearing), consolidating all 23 legacy `.innerHTML =` assignments while preserving light/dark SVGs and icons.
- **Opt-In Critical-Path Error Observability (New `debug.mjs`)**: Instruments bug-prone fallback paths across `wsl_env.mjs`, `updater.mjs`, `deck_injector.mjs`, `heatmap.mjs`, `server.mjs`, `subagents.mjs`, `settings.mjs`, `quota_poller.mjs`, and `sqlite_cache.mjs` with `debugCatch()`—silent by default, toggleable per scope via `AGY_PRISM_DEBUG`, and backed by a bounded 64-key LRU counter.
- **Cross-Module JSDoc Contracts (`settings.mjs` / `subagents.mjs` / `heatmap.mjs` / `server.mjs`)**: Adds comprehensive `@typedef` contracts (`PrismSettings`, `SubagentTree`, `HeatmapSnapshot`, `ContextSnapshot`) with zero build tooling or runtime overhead.
- **Host Selector Self-Check & Lifecycle Leak Regressions (`scripts/check-host-selectors.mjs` / `test/browser-regressions.mjs` / `test/debug-observability.test.mjs`)**: Adds a zero-dependency CLI script that connects via `DevToolsActivePort` to report live match counts for every `HOST_SELECTORS` entry, and adds a Playwright mount → refresh → teardown leak regression asserting zero residual intervals, timeouts, rAFs, `MutationObserver`s, `ResizeObserver`s, and global listeners.

---

## [v2.3.2](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.2) — 2026-12-27

### 中文

- **修复退出或切换 WSL 后底栏 Prism Lens 消失且 `Overview → Telemetry` 归零的问题（`deck_injector.mjs` / `server.mjs`）**：
  - **跨作用域心跳租约与自动回收**：为页面注入运行时 `globalThis.__agyPrismDeck` 新增心跳时间戳（`lastPingAt`）与 `15s` 租约超时（`stale_scope`），并对已残留的旧版（`v2.3.0`/`v2.3.1`）无心跳运行时与优雅 `dispose()` 后遗留的外部侧栏 iframe 实施非侵入活性观测与超时回收；安装阶段原子复验租约与归属条件，杜绝 TOCTOU 误踢活连接。
  - **权威归属裁决与跨端零抖动交接**：新增 `evaluatePageOwnership()`，建立全局一致优先级（活跃本地会话 `.db` 归属 > 唯一可见 `plugin://agy-prism-ui--agy_prism_ui-<port>/` iframe 端口 > 存活租约让位），消除双端共存或多 iframe 场景下的互抢循环；按 `targetId` 持久化 `staleForeignPorts` 跨越 WebSocket 重连，修正大写 UUID 路由匹配与接管后 `updateActionSeq` 去重，将 `other_scope` 退避缩短为 `5s` 并在 URL/标题变化时即时清理。
  - **修复首页热力图卡片强制刷新回调笔误**：将首页 `onOpenFull` / `onOpenUpdate` 中的残留 `heatmapForceRefresh = true` 统一修正为 `heatmapForceSeq++`。
- **修复原生 Linux 桌面无 `DISPLAY` 环境变量时的作用域与诊断误判（`wsl_env.mjs`）**：拆分为严格的 `isSshSession()` 与 `isHeadlessSshEnvironment()`，`getRuntimeScope()` 与 `resolveCdpPortFile()` 均仅在存在显式 SSH 会话环境变量（`SSH_CONNECTION` / `SSH_CLIENT` / `SSH_TTY`）时归为 `ssh` / `ssh-headless`，避免原生 Linux 桌面 Sidecar（未继承 `DISPLAY`）被误判为远程 SSH 会话。

### English

- **Fixed Missing Bottom Prism Lens & Zeroed `Overview → Telemetry` After Disconnecting or Switching from WSL (`deck_injector.mjs` / `server.mjs`)**:
  - **Cross-Scope Heartbeat Lease & Automatic Recovery**: Added a `lastPingAt` heartbeat timestamp and `15s` lease timeout (`stale_scope`) to the in-page `globalThis.__agyPrismDeck` runtime, plus non-invasive liveness observation for orphaned legacy (`v2.3.0`/`v2.3.1`) runtimes and timeout reclamation for cleanly disposed lingering sidebar iframes; install-time guards atomically revalidate lease and ownership conditions to prevent TOCTOU eviction of active runtimes.
  - **Deterministic Page Ownership & Ping-Pong-Free Handoff**: Added `evaluatePageOwnership()` with a shared global precedence rule (active owned conversation `.db` > single unambiguous visible `plugin://agy-prism-ui--agy_prism_ui-<port>/` iframe > live lease deferral), preventing dual-sidecar takeover loops; persists `staleForeignPorts` per `targetId` across socket reconnects, normalizes uppercase `/c/<UUID>` paths, scopes update-action deduplication per runtime instance (`runtimeId`), shortens `other_scope` backoff (`30s → 5s`), and immediately clears backoff when the target URL or title changes.
  - **Fixed Home Heatmap Refresh Callback Typo**: Updated `onOpenFull` / `onOpenUpdate` on the Home heatmap card to increment `heatmapForceSeq++` instead of assigning the removed `heatmapForceRefresh` variable.
- **Fixed Runtime Scope & Missing-Port Diagnostics on Native Linux Without `DISPLAY` (`wsl_env.mjs`)**: Separates strict `isSshSession()` from `isHeadlessSshEnvironment()` so both `getRuntimeScope()` and `resolveCdpPortFile()` only classify explicit SSH sessions (`SSH_CONNECTION` / `SSH_CLIENT` / `SSH_TTY`) as `'ssh'` / `'ssh-headless'`, preventing native Linux desktop sidecars (without inherited `DISPLAY`) from skipping local window attachment or showing SSH setup instructions.

---

## [v2.3.1](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.1) — 2026-12-27

### 中文

- **WSL 热力图冷扫描提速（~34×）与渐进式非阻塞渲染（`heatmap.mjs` / `wsl_env.mjs` / `deck_injector.mjs` / `server.mjs` `uiVersion: 119`）**：
  - **0 字节 WAL 精准放行与 SQLite 头指纹校验**：修复闲置 Antigravity 库普遍保留 0 字节 `-wal` 文件导致 Peer Cache 无法命中的问题（实测 WSL 冷扫 835 个 Windows 库从 ~113s 降至 ~3.3s）；新增严格只读的 100 字节 SQLite 头校验 `readSqliteHeaderFingerprint()`（校验页大小与格式版本，仅对回滚日志 `v1:` 库启用头漂移复用，WAL `v2:` 库严格要求 `mtimeMs` + `size` 一致与前后快照稳定，杜绝陈旧命中），并按 `origin + rootDir` 隔离多用户 Peer 缓存键与持久化负缓存标记。
  - **渐进式快照与退避轮询**：新增 `getProgressiveSnapshotAsync()` 并优先执行本地/已缓存/Peer 命中快通道，冷扫期间 Insights 立即渲染已有缓存且不阻塞 `deck_injector` 1s 主循环；扫描期轮询加入 `2s → 4s → 8s → 15s` 退避、无变更轻量确认（`ackHeatmapPoll`）、单调递增刷新序号与完成时间基准的 TTL 判定，杜绝竞态覆盖或永久「扫描中」状态。
- **Windows → WSL 首次 `settings.json` 自动迁移（`settings.mjs` / `wsl_env.mjs`）**：WSL 侧尚无本地配置（且无本地旧版配置）时，按权威 Windows 配置目录一次性原子独占创建（`flag: 'wx'`）并归一化迁移；多用户配置歧义时绝不盲目导入他人配置，写入权限异常时在内存中保留并重试持久化，绝不覆盖已有（含损坏）本地文件。
- **Insights 跨端聚合轻提示（`heatmap.mjs` / `heatmap_ui.mjs` v41）**：仅存在跨端会话记录时将 Insights 顶栏只读徽章平滑升级为 `只读 · Windows + WSL`（四语），悬停展示各来源会话数、Token 与实时/离线缓存状态（含读取失败回退的 `cached` 标注），单端用户零侵入；扫描期间状态透镜同步显示 `扫描中…`。
- **Windows 安装脚本新增 `-SyncWsl` 联动开关（`scripts/manage-plugin.ps1`）**：支持 `.\install.bat -SyncWsl` / `.\update.bat -SyncWsl`（及 `-WslDistros` 指定发行版），仅同步更新**运行中且已安装**的 WSL 发行版（绝不唤醒已停止 VM，保留 WSL 干净 `node` 清单）；兼容 Windows PowerShell 5.1 NUL/BOM 解析、逐级拒绝符号链接/联接点祖先路径并实现逐发行版错误隔离与汇总。
- **无界面 `Connect over SSH` 诊断与作用域加固（`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v85 / `server.mjs`）**：自动识别无界面远程 SSH 会话并分配独立 `ssh` 作用域（杜绝劫持本地桌面窗口），侧栏以四语展示 `ssh_headless` 提示说明桌面窗口位于本地、侧栏统计仍正常工作，不再误弹 Windows `enable-cdp.ps1` 指引。

### English

- **~34× Faster WSL Heatmap Cold Scans & Progressive Non-Blocking Rendering (`heatmap.mjs` / `wsl_env.mjs` / `deck_injector.mjs` / `server.mjs` `uiVersion: 119`)**:
  - **0-Byte WAL Peer-Cache Seeding & SQLite Header Fingerprinting**: Recognizes idle 0-byte `-wal` files as carrying zero uncommitted frames so WSL first-run scans reuse Windows's peer cache directly (cutting an 835-DB Windows archive cold scan inside WSL from ~113s to ~3.3s). Adds strictly read-only 100-byte SQLite header verification (`readSqliteHeaderFingerprint()` with page-size and format-version validation—allowing mtime-drift hits only on rollback-journal `v1:` DBs while enforcing exact `mtimeMs` + `size` + pre/post stamp stability on WAL `v2:` DBs), keys peer cache entries by `origin + rootDir`, and persists negative header-check markers.
  - **Progressive Snapshots & Backoff Polling**: Introduces `getProgressiveSnapshotAsync()` with fast-pass ordering (local / cached / peer-cached items before uncached remote parses) so Insights displays immediately without stalling `deck_injector`'s 1s loop. Uses exponential scanning poll backoff (`2s → 4s → 8s → 15s`), lightweight `ackHeatmapPoll` acknowledgements when unchanged, monotonic refresh sequence numbers, and completion-anchored TTLs to prevent refresh races or stuck `Scanning…` states.
- **One-Time Windows → WSL Initial `settings.json` Migration (`settings.mjs` / `wsl_env.mjs`)**: When WSL has no local preferences (and no local legacy file), migrates normalized settings once from the authoritative Windows profile using exclusive atomic creation (`flag: 'wx'`), refuses ambiguous multi-profile guesses, preserves in-memory migrated state across transient write errors, and never overwrites existing (even corrupt) local files.
- **Subtle Cross-Boundary Insights Indicator (`heatmap.mjs` / `heatmap_ui.mjs` v41)**: Automatically upgrades the topbar badge to `Read-only · Windows + WSL` (4 locales) only when cross-boundary records are present, with a hover tooltip detailing per-origin conversation counts, tokens, and live vs. offline-cached status (zero UI change for single-host users), plus a `Scanning…` live pill during active scans.
- **Optional `-SyncWsl` Switch in `scripts/manage-plugin.ps1`**: Supports `install.bat -SyncWsl` / `update.bat -SyncWsl` (and optional `-WslDistros`) to mirror updates to already-installed running WSL distros without waking stopped VMs while keeping WSL's clean `node` sidecar manifest, with Windows PowerShell 5.1 NUL/BOM parsing, full ancestor reparse-point rejection, and per-distro error isolation.
- **Headless `Connect over SSH` Diagnostics & Scope Isolation (`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v85 / `server.mjs`)**: Detects headless remote SSH sessions into an isolated `ssh` scope (never hijacking local desktop windows) and displays a dedicated 4-locale `ssh_headless` sidebar notice instead of misleading Windows shortcut instructions.

---

## [v2.3.0](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.0) — 2026-12-27

### 中文

- **Connect to WSL 完整支持（`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v84 / `server.mjs` `uiVersion: 118`）**：
  - **跨边界 CDP 自动发现**：在 WSL 中运行且本地无原生 Linux 调试端口文件时，自动通过 WSL 互操作回退读取 Windows 侧 `%APPDATA%\Antigravity\DevToolsActivePort`（支持 `AGY_PRISM_CDP_PORT_FILE` 环境变量覆盖，缺失时保持 30s 负缓存避免高频扫描），在 WSL2 `networkingMode=mirrored` 下完整恢复 **Optical UI、Prism Lens 底栏透镜、Overview Telemetry 与 Insights 面板**。
  - **多窗口作用域隔离**：为注入运行时引入 `scope`（`local` vs `wsl:<distro>`）与目标窗口过滤（Windows 本地 Sidecar 跳过 `(WSL: ...)` / `(SSH: ...)` 窗口，WSL Sidecar 精准匹配对应发行版），不同作用域遇到彼此返回 `'other_scope'` 并执行 30s 退避，避免同时开启 Windows 与 WSL 窗口时互相 `superseded` 顶掉进程或产生 1Hz 重连抖动。
  - **WSL2 NAT 模式四语诊断与安装提示**：当 WSL 侧已找到 Windows 调试端口文件但因默认 NAT 模式连不通 `127.0.0.1` 时，侧栏顶部展示四语言（`en` / `zh-CN` / `zh-TW` / `ja`）`wsl_nat` 引导提示（配置 `%USERPROFILE%\.wslconfig` 中的 `networkingMode=mirrored`）；`install.sh` 与 `scripts/manage-plugin.sh` 新增 WSL 自动识别与 Linux **Node.js 24+** 环境检查提示。
- **Windows ↔ WSL 双向热力图跨界统计（`heatmap.mjs` / `wsl_env.mjs`）**：
  - **统一跨界总账**：Windows 侧自动发现并聚合所有**正在运行**的 WSL 发行版中的 `app` / `ide` / `cli` 会话库及 `conversation_summaries.db`；WSL 侧同步聚合 Windows 宿主的 `%USERPROFILE%\.gemini\...` 全量历史，并支持从对端 `heatmap-cache-v1.json` 预热缓存，两端呈现一致的活动热力图与用量统计。
  - **避免冷启动与离线缓存保留**：Windows 侧每次探测发行版前通过 `wsl.exe --list --running --quiet` 实时复核运行状态以尽量避免唤醒已停止的 WSL 虚拟机；将持久化磁盘缓存升级为 `v3`（记录每条记录的 `origin`），WSL 离线或目录瞬态报错时自动保留其历史缓存记录不被误删，并按 UUID+origin 顺序无关地完成跨源去重（保留同源多目录原有口径）。
  - **跨文件系统安全只读 SQLite**：WSL 读 `/mnt/*` 优先零拷贝直连只读（锁冲突时回退快照），Windows 读 `\\wsl.localhost`（绕开 9P 缺乏 Win32 字节范围锁导致的 `SQLITE_BUSY`）采用异步临时快照拷贝（`withReadOnlySqliteAsync`）并校验拷贝前后 `.db` + `-wal` 联合指纹一致性，兼顾数据完整性与事件循环非阻塞。
- **新增专项单测**：新增 `test/wsl-compat.test.mjs` 覆盖 WSL 环境识别、CDP 端口回退、多作用域隔离与退避、跨界 WAL 快照只读、离线发行版缓存保留与跨源去重。

### English

- **Full Connect to WSL Support (`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v84 / `server.mjs` `uiVersion: 118`)**:
  - **Cross-Boundary CDP Port Discovery**: When running inside WSL without a native Linux `DevToolsActivePort`, automatically falls back to Windows `%APPDATA%\Antigravity\DevToolsActivePort` (honoring `AGY_PRISM_CDP_PORT_FILE` overrides and 30s negative caching when absent), restoring **Optical UI, Prism Lens, Overview Telemetry, and Insights** seamlessly under WSL2 `networkingMode=mirrored`.
  - **Multi-Window Scope Isolation**: Tags injected runtimes with `scope` (`local` vs `wsl:<distro>`) and filters CDP page targets cleanly (Windows local sidecars skip `(WSL: ...)` / `(SSH: ...)` windows; WSL sidecars target matching distro windows). Cross-scope encounters return `'other_scope'` with a 30s per-target backoff instead of triggering `superseded` shutdowns or 1Hz reconnect loops.
  - **4-Locale WSL2 NAT Diagnostics & Installer Guardrails**: Reports a dedicated `wsl_nat` status when Windows's port file is present but unreachable over WSL2 NAT, showing localized (`en` / `zh-CN` / `zh-TW` / `ja`) `.wslconfig` `networkingMode=mirrored` instructions in the sidebar; `install.sh` and `scripts/manage-plugin.sh` detect WSL and warn if Linux **Node.js 24+** is missing.
- **Bidirectional Windows ↔ WSL Cross-Boundary Insights Heatmap (`heatmap.mjs` / `wsl_env.mjs`)**:
  - **Unified Activity Totals**: On Windows, aggregates `app` / `ide` / `cli` conversations and `conversation_summaries.db` from all **currently running** WSL distributions; inside WSL, aggregates the Windows host's `%USERPROFILE%\.gemini\...` history and seeds unchanged entries from the peer `heatmap-cache-v1.json`.
  - **Cold-Boot Avoidance & Offline Distro Retention**: Revalidates `wsl.exe --list --running --quiet` before probing each distribution to avoid waking stopped WSL VMs; upgrades persistent disk cache to `v3` (tracking per-entry `origin`) to retain cached records for offline distros or transient directory errors, and performs order-independent cross-origin deduplication while preserving same-origin per-source counts.
  - **Safe Cross-Filesystem Read-Only SQLite**: Uses zero-copy direct `readOnly` first on WSL `/mnt/*` (with fallback) and non-blocking async disposable snapshots (`withReadOnlySqliteAsync`) with pre/post `.db` + `-wal` stamp verification on Windows `\\wsl.localhost` Plan 9 paths to avoid `SQLITE_BUSY` locking errors and event-loop stalls.
- **Test Coverage**: Adds `test/wsl-compat.test.mjs` covering WSL detection, CDP fallback & negative caching, multi-scope isolation & backoff, WAL snapshot reads, offline distro cache retention, and cross-origin deduplication.

---

## [v2.2.1](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.2.1) — 2026-12-25

### 中文

- **全新插件图标（`agy-prism-ui/logo.svg`）**：告别传统圆角矩形外框，改用 **Harmonic Z-Fold** 纯平涂不规则几何图标（`180°` 中心对称双折面 + 斯涅尔折射光缝 + Cobalt 三阶钴蓝配色），以极简解析矢量弧线构建（`< 1.1 KB`），在浅色/深色主题及 `16px–128px` 多尺寸插件列表中均清晰锐利。
- **修复 Insights 配色圆点「外圆内方」渲染异常（`heatmap_ui.mjs` v40）**：移除 `.hm-swatch` 上导致线性渐变沿 `padding-box` 尺寸在透明边框内平铺回绕的 `border: 2px solid transparent`，改为无边框 `border: 0` 搭配 `background-image`、`background-origin: border-box` 与 `background-repeat: no-repeat`，消除 6 个热力图配色圆点边缘的方形重影。
- **文档完善**：在四语言 README 的「报错提示」章节补充 `429 限流` 与 `额度耗尽` 报错透镜及钉选详情浮窗实景截图。

### English

- **Redesigned Plugin Icon (`agy-prism-ui/logo.svg`)**: Replaces the boxed squircle icon with the frameless **Harmonic Z-Fold** flat-vector brand mark (`180°` centrosymmetric folded facets, Snell-refracted light gap, Cobalt three-tone palette) authored with clean analytic circular arcs (`< 1.1 KB`) for crisp legibility across Light/Dark themes and `16px–128px` sizes.
- **Fixed Insights Palette Swatch Square-Inside-Circle Artifact (`heatmap_ui.mjs` v40)**: Replaces `border: 2px solid transparent` (which caused CSS `linear-gradient` backgrounds to tile from `padding-box` into the 2px transparent border) with `border: 0`, `background-image`, `background-origin: border-box`, and `background-repeat: no-repeat` across all 6 heatmap palette swatches.
- **Documentation**: Adds pinned Error Lens popover screenshots (`429 Rate Limited` and `Quota Exhausted`) to all 4 localized READMEs.

---

## [v2.2.0](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.2.0) — 2026-12-24

### 中文

- **子代理模型档位显示与会话详情总览（`subagents.mjs` / `deck_injector.mjs` `data-deck-ver="135"` / `ui.mjs` v83 / `overview_ui.mjs` v11 / `server.mjs` `uiVersion: 117`）**：
  - **子代理独立 Prism Lens（支持右侧分栏与 Full View 全屏）**：自动区分主会话输入框与右侧子代理分栏输入框（按激活标签、`Full View` 标题行及占位属性精准匹配对应子会话 UUID，避免草稿文本误判与非激活标签干扰），在子代理底栏独立展示**真实解析模型与思考档位**（含首条 `gen_metadata` 写入前的 `configuredModelNum` 兜底）及子代理自身的上下文与速度，并自动隐藏冗余额度透镜；悬浮/点击模型透镜可查看角色、类型、请求参数→真实模型对照（如 `flash → Hydrogen · High`）并一键返回父会话。
  - **主会话「子代理」遥测区块（Overview → Telemetry 与插件 Sidebar）**：在派生过子代理的主会话中自动按需展示（普通无子代理主会话零侵入），覆盖 `invoke_subagent`（直出列表）、`run_workflow`（按工作流分组折叠汇总模型与数量）及最深 3 层嵌套子代理（含防环与上限截断 `+` 提示）；点击条目可原地展开模型/档位/Slug、状态/耗时、上下文与缓存命中、均速/请求数、累计读写思考 Token 及报错详情，支持跨窗口精准隔离的一键跳转（`POST /api/navigate`）。
  - **性能、缓存与生命周期加固**：新增 128 槽真 LRU 子库摘要缓存与 2.5s/4s 时间窗记忆化防止 2Hz 轮询阻塞主线程；运行中子代理耗时与速度采用原地文本更新避免 1Hz `innerHTML` 重建吞点击；加固畸形 Protobuf / 缺失 `step_payload` / 排队输入 / 未确认 `kill` / 延迟子响应覆盖 / 无底栏路由切回与 Overview Tooltip 销毁清理；补齐四语言（`en` / `zh-CN` / `zh-TW` / `ja`）文案与 8 组回归单测。

### English

- **Subagent Model Visibility & Session Details (`subagents.mjs` / `deck_injector.mjs` `data-deck-ver="135"` / `ui.mjs` v83 / `overview_ui.mjs` v11 / `server.mjs` `uiVersion: 117`)**:
  - **Independent Subagent Prism Lens (Side-by-Side Pane & Full View)**: Separates main and side-pane subagent composers cleanly (matching the active subagent tab and `Full View` header row while guarding against draft text false positives and inactive-tab UUIDs). Automatically renders the subagent's resolved model and thinking effort tier (including `configuredModelNum` fallback before the first `gen_metadata` row) alongside its own context/speed metrics, hides redundant quota pills inside subagent sessions, and shows role, type, requested→actual model mapping (e.g. `flash → Hydrogen · High`), and a **Back to parent** shortcut in the popover.
  - **Parent-Session "Subagents" Telemetry Section (Overview → Telemetry & Plugin Sidebar)**: Appears automatically only on conversations with spawned subagents (zero clutter on standalone chats), covering direct `invoke_subagent` sessions, collapsible `run_workflow` batches with aggregated model summaries, and bounded recursive nesting (up to depth 3 with cycle protection and `+` truncation indicator). Expanding any item reveals full telemetry (resolved model & slug, status/duration, context/cache, average TPS, requests, cumulative read/think/write tokens, and errors) plus window-isolated one-click navigation (`POST /api/navigate`).
  - **Performance, Caching & Lifecycle Hardening**: Adds a 128-entry true-LRU child summary cache with 2.5s/4s tree memoization to keep 2Hz polling off the main thread; patches volatile running duration/speed in-place to avoid 1Hz `innerHTML` click-swallowing; hardens malformed protobuf rows, optional `step_payload` columns, queued inputs, unconfirmed kill steps, stale delayed child acknowledgements, footerless route recovery, and Overview tooltip listener disposal; ships complete 4-locale (`en` / `zh-CN` / `zh-TW` / `ja`) strings and 8 regression test suites.

---

## [v2.1.9](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.9) — 2026-12-23

### 中文

- **按请求时间与模型版本生效的 Insights 历史 API 计费校准（`heatmap.mjs`）**：
  - 补全 **Gemini Helium**（`$1.50 / $0.075 / $7.50`）与 **Gemini 3.8 Flash**（2026-12-31 前优惠价 `$0.75 / $0.075 / $3.75`，2027-01-01 起 `$1.50 / $0.15 / $7.50`）、**Gemini 3.5 Flash Lite**（`$0.30 / $0.03 / $2.50`）独立计价规则，并校准 **Gemini 4 Neon**（`$3.00 / $0.15 / $15.00`）、**Hydrogen**（`$1.50 / $0.075 / $7.50`）、**Carbon / Argon**（2026-11-30 前优惠价 `$2.00 / $0.10 / $10.00`，2026-12-01 起 `$4.00 / $0.20 / $20.00`，含 `g1-pro` 别名）全 1M 上下文平价及 **Claude Opus / Sonnet** 4.x / 5.0 / 5.5–5.6 分版本与时代费率，便于按当时单价更准确估算周配额消耗。
  - 优化模型匹配与时间锚点健壮性：统一规范分隔符修复下划线版本匹配、优先使用 `modelId` 避免显示名冲突、过滤非有限 Token（`Infinity`/`NaN`）；单次请求按最早步骤时间戳计价、后续无时间戳请求沿用上一请求最晚步骤时间，且绝不使用可变文件 `mtimeMs` 判定计费时代。
  - 将 Heatmap 持久化磁盘缓存版本升级为 `v2`（`HEATMAP_DISK_CACHE_VERSION = 2`），升级后自动作废旧 `v1` 缓存并按历史单价重算；同时修复 `clearCache()` 后立即同步 `getSnapshot()` 时延迟异步删文件的竞态。

### English

- **Time-Effective & Version-Aware API Pricing Calibration for Insights (`heatmap.mjs`)**:
  - Adds dedicated pricing for **Gemini Helium** (`$1.50 / $0.075 / $7.50`), **Gemini 3.8 Flash** (`$0.75 / $0.075 / $3.75` intro through 2026-12-31 UTC; `$1.50 / $0.15 / $7.50` from 2027-01-01 UTC), and **Gemini 3.5 Flash Lite** (`$0.30 / $0.03 / $2.50`), and calibrates **Gemini 4 Neon** (`$3.00 / $0.15 / $15.00`), **Hydrogen** (`$1.50 / $0.075 / $7.50`), **Carbon / Argon** (`$2.00 / $0.10 / $10.00` intro through 2026-11-30 UTC; `$4.00 / $0.20 / $20.00` from 2026-12-01 UTC, including the `g1-pro` alias) as flat 1M-context rates alongside version- and era-aware **Claude Opus / Sonnet** (4.x / 5.0 / 5.5–5.6) tiers for accurate weekly quota estimation.
  - Hardens model matching and timestamp anchoring: normalizes underscore/dot/space separators, prioritizes `modelId` over conflicting `modelName`, guards against non-finite token counts (`Infinity`/`NaN`), anchors each request's pricing era on `min(stepTss)` while inheriting `max(stepTss)` for untimed follow-ups, and decouples pricing era from mutable file `mtimeMs`.
  - Bumps the persistent Heatmap disk cache schema to `v2` (`HEATMAP_DISK_CACHE_VERSION = 2`) so stale `v1` cost totals recalculate automatically on upgrade, and fixes a delayed async `unlink` race when `clearCache()` is immediately followed by a synchronous `getSnapshot()`.

---

## [v2.1.8](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.8) — 2026-12-21

### 中文

- **简化 Orchestrator 与底栏透镜的新版 Gemini 元素代号（`model_routing.mjs` / `ui.mjs` v82）**：
  - 将显示名前缀清理规则从 `^Gemini 4 ` 放宽为 `^Gemini (?:4 )?(?=[A-Za-z])`，使 Antigravity 新版去掉版本号的元素命名（如 `Gemini Helium (High)`、`Gemini Neon (High)`、`Gemini Hydrogen (High)`、`Gemini Carbon (High)`）在底栏透镜与模型分工中统一精简显示为 `Helium` / `Neon` / `Hydrogen` / `Carbon`（同时保留 `3.8 Flash` 与裸 `Gemini` 不受影响）。
  - 新增 `KNOWN_MODEL_NUMS[1556]`（`gemini-4-helium`）与 `helium` slug 兜底，拆分 `explicitName` / `resolvedName` 修复仅含 `modelId` 时 slug 兜底失效的问题，并同步增强 `parseComposerOrchestrator` 对括号内 `Gemini ` 前缀与 `Helium` 的识别，确保 Orchestrator 规划/执行阶段精准匹配。

### English

- **Streamlined Versionless Gemini Element Codenames in Orchestrator & Prism Lens (`model_routing.mjs` / `ui.mjs` v82)**:
  - Broadens prefix stripping from `^Gemini 4 ` to `^Gemini (?:4 )?(?=[A-Za-z])` so versionless Antigravity display names (`Gemini Helium (High)`, `Gemini Neon (High)`, `Gemini Hydrogen (High)`, `Gemini Carbon (High)`) render concisely as `Helium` / `Neon` / `Hydrogen` / `Carbon` in the Orchestrator pill and routing breakdown while keeping `3.8 Flash` and bare `Gemini` intact.
  - Adds `KNOWN_MODEL_NUMS[1556]` (`gemini-4-helium`) and `helium` slug fallback, separates `explicitName` from `resolvedName` so `modelId`-only fallback works reliably, and strips `Gemini ` inside `parseComposerOrchestrator` parenthesized planner labels for accurate active-step matching.

---

## [v2.1.7](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.7) — 2026-12-19

### 中文

- **棱镜流光改为纯 GPU 合成旋转（`optical_theme.mjs` v25）**：
  - 移除触发 60fps 主线程软件重绘的 `@property --agy-prism-angle` 与 `@keyframes agy-opt-prism-spin`，改为 `aria-hidden="true"` 独立合成层内的 `240×240` 静态 `conic-gradient` 纹理配合 GPU 合成 `transform: translate3d(-50%, -50%, 0) scale(6.5) rotate(...)` 旋转；空闲时释放 `will-change` 与动画，窗口隐藏自动休眠，读屏（`screenReaderMode`）开启下显著降低主线程与核显负担。
  - 排队卡片外圈流光层仅在有效几何尺寸时挂载并在移除时立即清理，保持 `.hidden-if-empty:empty` 原生语义且消除零尺寸反复重建。
- **全面节流观察器与指针追踪、修复短代码块无限回流（`optical_theme.mjs` v25 / `heatmap_ui.mjs` v39 / `deck_injector.mjs` `data-deck-ver="133"`）**：
  - `optical_theme.mjs`、`heatmap_ui.mjs` 与 Prism Lens 浮层的 `pointermove` 全部合帧至 `requestAnimationFrame`（每帧最多一次布局读取，离开/失焦/销毁自动取消）。
  - `codeObserver` 过滤自身注入节点、`rAF + 50ms` 节流并支持窗口隐藏暂停与恢复重同步；`scanStreamingInk` 改为仅扫描变更节点的增量模式（溢出 128 自动回退全量一次、释放断连引用、`inkWaves` 限流 ≤ 48）；`deck_injector.mjs` 的 `uiObserver` 过滤流式正文子树并增加 `100ms + rAF` 节流与可见恢复补偿。
  - 短代码块（`<36` 行 `<pre>`）使用无数组分配的 `countLinesFast` 并记入 `WeakMap`，跳过语义非表头兄弟节点，候选表头改由共享 `ResizeObserver` 按需提升（自动校验相邻关系与回收），彻底消除定时轮询强制同步回流。
- **Heatmap 持久化磁盘缓存与非阻塞分片扫描（`heatmap.mjs` / `server.mjs`）**：
  - 新增带结构校验、时区失效校验、30s 尾部节流异步原子落盘及代际/修订号防竞态的磁盘记录缓存（`~/.gemini/config/agy-prism-ui/heatmap-cache-v1.json`），重启冷扫百倍级提速。
  - 新增时间片让出式 `getSnapshotAsync()`（每 `12ms` 让出事件循环、合并并发 `force` 请求、让出后重检新增 `-wal`），`/api/heatmap`、Injector 与启动预热全链路改为非阻塞异步扫描；`steps` 时间戳解码升级为有界零 `Map` 分配的 `readStepTimestampSec()` + 流式 `.iterate()`。

### English

- **GPU-Composited Prism Halo Rotation (`optical_theme.mjs` v25)**:
  - Replaces main-thread 60fps `@property --agy-prism-angle` conic-gradient repaints with `aria-hidden="true"` composited marquee layers rotating a static `240×240` `conic-gradient` texture via GPU `transform: translate3d(-50%, -50%, 0) scale(6.5) rotate(...)`, releasing `will-change` when idle and pausing when hidden for substantially lower renderer/GPU CPU usage—especially with `screenReaderMode` enabled.
  - Gates queued-card prism layers on valid geometry and removes them immediately on card removal so `.hidden-if-empty:empty` stays intact with zero repeated rebuilds.
- **Throttled Observers & Pointer Tracking + Short Code Block Reflow Fix (`optical_theme.mjs` v25 / `heatmap_ui.mjs` v39 / `deck_injector.mjs` `data-deck-ver="133"`)**:
  - Coalesces `pointermove` listeners across `optical_theme.mjs`, `heatmap_ui.mjs`, and Prism Lens popovers into `requestAnimationFrame` (canceling cleanly on leave/blur/dispose).
  - Throttles `codeObserver` (`rAF + 50ms`), skips self-injected mutations, switches `scanStreamingInk` to incremental mutated-node scanning (with overflow full-scan fallback, detached-root release, and 48-wave cap), and pauses/resyncs across hidden tabs; filters streaming prose mutations in `deck_injector.mjs`'s `uiObserver` with `100ms + rAF` throttling and `visibilitychange` recovery.
  - Eliminates repeated forced synchronous reflows on short (`<36`-line) `<pre>` blocks via allocation-free `countLinesFast`, `WeakMap` caching, non-header tag skipping, and a shared adjacency-verified `ResizeObserver` for candidate headers.
- **Persistent Disk Cache & Non-Blocking Chunked Heatmap Scanning (`heatmap.mjs` / `server.mjs`)**:
  - Adds a schema- and timezone-validated persistent disk record cache (`~/.gemini/config/agy-prism-ui/heatmap-cache-v1.json`) with revision-safe trailing async atomic persistence, dramatically accelerating post-restart cold scans.
  - Introduces time-sliced `getSnapshotAsync()` (`12ms` slices, coalesced concurrent `force` refreshes, post-yield WAL rechecks) across `/api/heatmap`, deck injection, and startup warmup, alongside a bounded zero-`Map` protobuf timestamp reader (`readStepTimestampSec`) and streaming `steps` iteration.

---

## [v2.1.6](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.6) — 2026-12-13

### 中文

- **优化额度轮询触发信号与多窗口调度（`server.mjs` / `quota_poller.mjs`）**：
  - 修复传入 `fetchQuota` 的状态字段：`totalRequestCount` 按实际请求/重试尝试次数计数（不受 `showTurnMetrics` 开关影响），`hasActiveStep` 改为基于当前执行边界作用域统计以避免历史遗留步骤锁死 `2s` 活跃轮询，并暴露 `requestErrorStepIndex` 作为错误变更标识。
  - 将紧急状态基线改为按 `convId` 隔离的 32 槽 LRU `Map`（含冷启动并发期记录）与单调递增序列比较，避免多窗口交替轮询互冲信号；将 `inlineWaitMs` 调整为所有并发/顺序窗口共享 `350ms` 截止时间（避免多窗口串口阻塞 `1s` Injector 周期），在慢 RPC 按发起时刻计算 TTL 的同时增加 `minGapMs: 500ms` 下限防止零间隔连发。
- **隔离排队消息卡片（`Queued Messages`）的棱镜流光渲染（`optical_theme.mjs` v23）**：
  - 修复错误/额度耗尽横幅与 `[data-testid="queued-messages-card"]` 同处于 `.hidden-if-empty` 容器时外圈流光错扩至上方错误横幅的问题：改在父容器建立 `position: relative; isolation: isolate` 包含块，将 `::after` 沉至 `z-index: -1`（不覆写兄弟元素定位），并按排队卡片相对父容器内边距框精确追踪 `--agy-q-top` / `--agy-q-left` / `--agy-q-width` / `--agy-q-height`（扣减 `clientTop` / `clientLeft` 边框厚度、补偿 `3.5px` 径向梯度中心，并配合 `ResizeObserver`、未就绪透明守卫及零尺寸自动清理与静默字符流零额外布局读取）。

### English

- **Responsive Quota Polling Signals & Multi-Window Scheduling (`server.mjs` / `quota_poller.mjs`)**:
  - Fixes stale signals passed into `fetchQuota`: counts retry-aware recorded request attempts via `totalRequestCount` (independently of `showTurnMetrics`), scopes `hasActiveStep` to the active user/executor turn boundary so orphaned historical steps cannot lock idle sessions in `2s` polling, and exposes `requestErrorStepIndex` for error transition keys.
  - Tracks urgent per-conversation baselines in a 32-entry LRU `Map` (including during cold-start loads) with monotonic sequence comparison, shares a single `350ms` `inlineWaitMs` deadline across sequential callers so multi-window ticks are never overrun, and enforces a `minGapMs: 500ms` completion floor alongside start-relative TTL calculation.
- **Isolated Prism Halo for `Queued Messages` Card (`optical_theme.mjs` v23)**:
  - Prevents error/quota banners sharing `.hidden-if-empty` with `[data-testid="queued-messages-card"]` from hijacking the outer prism bloom: establishes a guaranteed `position: relative; isolation: isolate` containing block on `.hidden-if-empty` and sinks `::after` to `z-index: -1` (preserving native sibling positioning), while syncing exact card bounds (`--agy-q-top/left/width/height`, subtracting `clientTop`/`clientLeft`, compensating the `3.5px` gradient center, gating unmeasured states, keeping stationary pointers aligned via `ResizeObserver`, and avoiding layout reads during unrelated text streaming).

---

## [v2.1.5](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.5) — 2026-12-12

### 中文

- **优化请求失败 Prism Lens 详情浮窗（`ui.mjs` v81 / `deck_injector.mjs` `data-deck-ver="132"`）**：移除报错圆角按钮上重复触发的 `.agy-opt-tip` 悬浮气泡，仅保留与其他 Prism Lens 一致的点击固定面板；将 `.dk-error-pop` 宽度放宽至 `min(340px, ...)`、缩小说明与原始报错细节字号（`12px` / `11px`）、开启面板文字选中复制，并在固定浮窗内拖选越界时防误关。
- **Antigravity 2.40.0 兼容修复**：
  - **Insights 子智能体计数去误判（`heatmap.mjs`）**：解析 `parent_references.data` 中的 `cascade_id`（字段 6），排除主会话在 `/compact` 后写入的自引用记录，保留无 `data` 列的旧库兜底。
  - **收起侧边栏时同步 Insights 左侧留白（`heatmap_ui.mjs` v38 / `deck_injector.mjs`）**：监听 `.agy-sheet[data-sidebar-closed]` 并通过继承变量 `--agy-hm-gap-left` 同步 `8px` 左边距。
  - **补充 2.40.0 模型编号与消除静默刷新冗余写入（`model_routing.mjs` / `turn_ui.mjs`）**：补全 `1530`（`gemini-4-hydrogen-tiered-high`）与 `1427`（`gemini-4-carbon`）兜底映射，并将 `renderTurnMetrics` 改为幂等更新（跳过未变化的 `data-agy-tip` 重写）。
- **版本收口**：包含此前覆盖合入 `v2.1.4` 的 `Insights` 原生 `Plugins` 壳层与 `0.5px` 描边对齐、即时 `/compact` 刷新、全表面过载变色及静默零 DOM 变更修复，方便已安装早期 `v2.1.4` 的用户统一自动升级。

### English

- **Refined Request Failure Prism Lens Popover (`ui.mjs` v81 / `deck_injector.mjs` `data-deck-ver="132"`)**: Removes the duplicate `.agy-opt-tip` hover tooltip on the error pill so only the click-to-pin `.dk-error-pop` appears; widens the popover to `min(340px, ...)`, shrinks muted detail and raw diagnostic font sizes (`12px` / `11px`), enables text selection & copying inside the popover, and prevents overshoot drag-selection from dismissing a pinned popover.
- **Antigravity 2.40.0 Compatibility Fixes**:
  - **Accurate Subagent Detection in Insights (`heatmap.mjs`)**: Decodes `parent_references.data` cascade IDs (field 6) so self-referencing entries written after `/compact` on main conversations are no longer counted as subagents, while preserving legacy schema fallback.
  - **Collapsed-Sidebar Left Gap Parity for Insights (`heatmap_ui.mjs` v38 / `deck_injector.mjs`)**: Mirrors `.agy-sheet[data-sidebar-closed]` onto `--agy-hm-gap-left` (`8px`) so the Insights inset card matches native spacing when the sidebar collapses.
  - **New Model ID Fallbacks & Idempotent Turn Tooltip Updates (`model_routing.mjs` / `turn_ui.mjs`)**: Adds `1530` (`gemini-4-hydrogen-tiered-high`) and `1427` (`gemini-4-carbon`) fallback mappings and makes `renderTurnMetrics` skip redundant `title` writes when `data-agy-tip` already matches.
- **v2.1.4 Post-Release Rollup**: Incorporates all fixes previously rolled into `v2.1.4` (native `Plugins`-matching Insights inset shell & `0.5px` border, immediate post-`/compact` refresh, full-surface overload colors, and zero idle DOM mutations) so early `v2.1.4` users upgrade cleanly.

---

## [v2.1.4](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.4) — 2026-12-08

### 中文

- **修复 Antigravity 2.38 侧边栏表面配色与 `New Conversation` 按钮样式**：`optical_theme.mjs`（v21）补全 `--shell`、`--shell-canvas` 与 `--onyx-*` 变量映射，使侧边栏与标题栏壳层正确随 Frost / Ivory / Noir / Graphite 主题切换，并为 `New Conversation` 提供克制的中性卡片浮起质感与主/次层级。
- **统一侧边栏 `Insights` 导航视觉风格与对齐**：`deck_injector.mjs`（`data-deck-ver="130"`）将 `#agy-heatmap-nav-btn` 对齐至原生 `gap-2 px-2.5` 与 `text-foreground`，并将图标更换为与 `Plugins` / `Automations` 一致的 `16×16` 空心细线条图标。
- **动态缓存过期提示（纯本地只读统计）**：`heatmap.mjs` 复用现有 SQLite 只读扫描按具体子模型（`modelId`）统计近 30 天未压缩请求间隔命中率，结合家族先验平滑与加权单调递减回归（PAVA）动态推算存活概率，经 `server.mjs` / `deck_injector.mjs` 传入 `ui.mjs` 驱动底栏透镜告警并在 Tooltip 展示预计存活率与本地样本数。
- **修复 `Insights` 顶部 KPI 卡片展开浮窗对齐**：`heatmap_ui.mjs`（v37）调整 `.hm-kpi-pop` 为 `left: -1px`、`min-width: calc(100% + 2px)` 与匹配内边距，使展开详情浮窗与上方 KPI 卡片左右对齐。
- **一次性统一全插件悬浮详情框风格**：在 `ui.mjs`（v79）中实现 `OPTICAL_TOOLTIP_CSS` 与 `bindOpticalTooltips`，全面接管 Prism Lens、`Overview → Telemetry`（`overview_ui.mjs` v10）、`Insights` 与侧栏统计/设置页（含 `.metric-help`）的所有悬浮详情，彻底消除系统原生尖角黑边 `title` 提示框。
- **手动 `/compact` 后即时刷新上下文占用**：`history.mjs`（`requestBoundaryStep` + 单调去重压缩计数）与 `server.mjs` 在最新已完成压缩检查点（`step_type = 23`）晚于最后一次计费步骤时即时回落当前上下文估算，并仅清理压缩前的过载报错状态。
- **全表面上下文过载变色修复**：为侧栏光学主题补全 `color-scheme` 与 `body[data-context-tone]` 样式、修复侧栏 `uiVersion`（`115`）检查，并在 `deck_injector.mjs` 与 `overview_ui.mjs`（含折叠态徽章）同步生效 `80%` 黄 / `95%` 红告警色。
- **消除空闲态无效 DOM 写入（修复光标抖动）**：对 `optical_theme.mjs`（v21）、`ui.mjs`（v79）、`overview_ui.mjs`（v10）与 `deck_injector.mjs`（`data-deck-ver="130"`）的所有周期性样式/属性/布局写入加变更守卫与 `layoutSig` 缓存，使空闲态宿主文档 DOM 变更降至 `0`。
- **全局术语与文档同步**：将更新日志、四语言 README、脚本与说明中插件自身界面统一规范为 **Prism Lens / 底栏透镜**，并将四语言 README 缓存过期说明同步为动态概率估算口径。
- **对齐 Antigravity 原生 `Plugins` 壳层与标题栏避让（`heatmap_ui.mjs` v37 / `deck_injector.mjs`）**：窗口内嵌模式下新增与侧边栏连续的 `46px` `--shell-canvas` 可拖拽标题栏条（`.hm-shell-bar`）、`12px` 圆角内嵌卡片容器（`.hm-sheet`，`margin: 0 8px 8px var(--card-gap-left, 0px)`）、`0.5px` 细灰/浅白内描边（`.hm-sheet::after`）与 `no-drag` 滚动区 `.hm-wrap`，避免标题栏拖拽区（`y <= 48`）与原生窗口控制按钮遮挡 Insights 顶栏操作区。

### English

- **Antigravity 2.38 Sidebar Shell & `New Conversation` Card Fix**: `optical_theme.mjs` (v21) maps `--shell`, `--shell-canvas`, and `--onyx-*` tokens cleanly across Frost / Ivory / Noir / Graphite palettes and restores crisp elevated neutral card styling on `New Conversation`.
- **Unified Sidebar `Insights` Nav Icon, Color & Alignment**: `deck_injector.mjs` (`data-deck-ver="130"`) aligns `#agy-heatmap-nav-btn` to native `gap-2 px-2.5` and `text-foreground` with a `16×16` hollow thin-stroke analytics icon matching `Plugins` and `Automations`.
- **Dynamic Per-Model Cache Expiry Estimation (Local Read-Only)**: `heatmap.mjs` piggybacks on its read-only SQLite scan to aggregate 30-day same-model request interval survival per `modelId` using Beta prior smoothing and weighted PAVA monotonic decay, wiring localized survival estimates and sample counts through `server.mjs` and `deck_injector.mjs` into `ui.mjs`.
- **Aligned Insights KPI Popover Width**: `heatmap_ui.mjs` (v37) aligns `.hm-kpi-pop` flush with `.hm-card` outer borders and horizontal padding.
- **Unified Optical Glass Tooltips Across All Surfaces**: `ui.mjs` (v79) introduces `OPTICAL_TOOLTIP_CSS` and `bindOpticalTooltips`, replacing native OS sharp-bordered `title` boxes with frosted-glass rounded tooltips across Prism Lens, `Overview → Telemetry` (`overview_ui.mjs` v10), `Insights` (`heatmap_ui.mjs` v37), and Sidebar Stats (`server.mjs`, including `.metric-help`).
- **Immediate Context Refresh After Manual `/compact`**: `history.mjs` (`requestBoundaryStep` + monotonic deduplicated compaction tracking) and `server.mjs` immediately recompute active context from the latest completed checkpoint (`step_type = 23`) when it postdates the last billed step, clearing only pre-compaction context-overflow errors.
- **Full-Surface Context Overload Warning Colors**: Adds `color-scheme` and `body[data-context-tone]` sidebar rules, fixes sidebar `uiVersion` (`115`), and applies `80%` yellow / `95%` red warning colors consistently across Prism Lens (`deck_injector.mjs`) and `Overview → Telemetry` (`overview_ui.mjs`, including the collapsed badge).
- **Zero Idle-State DOM Mutations (Eliminating Cursor Twitching)**: Adds change guards and `layoutSig` layout caching across `optical_theme.mjs` (v21), `ui.mjs` (v79), `overview_ui.mjs` (v10), and `deck_injector.mjs` (`data-deck-ver="130"`) so idle polling produces zero light-DOM mutations.
- **Terminology & Docs Synchronization**: Standardizes all self-referential UI naming on **Prism Lens** and updates 4-language README cache expiry descriptions to reflect per-model dynamic survival estimation.
- **Native `Plugins`-Matching Insights Inset Shell & `0.5px` Hairline Border (`heatmap_ui.mjs` v37 / `deck_injector.mjs`)**: Renders a continuous `46px` `--shell-canvas` draggable titlebar strip (`.hm-shell-bar`) above a `12px`-rounded `.hm-sheet` inset card (`margin: 0 8px 8px var(--card-gap-left, 0px)`) with a fixed `0.5px` inset hairline border (`.hm-sheet::after`) and a `no-drag` `.hm-wrap` scroll surface, matching Antigravity's native `Plugins` page pixel-for-pixel and keeping top-right actions clear of the frameless drag strip.

---

## [v2.1.3](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.3) — 2026-12-05

### 中文

- **Prism Lens 浮窗居中对齐**：`deck_injector.mjs`（`data-deck-ver="127"`）优化 `_layoutPopovers()` 定位计算，使底栏透镜触发的 Insights / Overview / Prism Lens 浮窗相对窗口宽度居中展示。
- **配额网格对齐与 Insights 日历浮窗精简**：
  - `server.mjs` 在窄栏统计视图（`@container stats (max-width: 419.98px)`）中通过 CSS `subgrid` 统一各分组配额行三列对齐，并将 `.quota-mid` 调整为左对齐。
  - `heatmap_ui.mjs`（v33）精简 `buildDayPopInner()`：无活动日省略 4 格统计与堆叠条，零值时隐藏 Cache / Cost 格并让相邻奇数格占满整行宽度。
- **光学主题后台休眠与宿主样式兼容**：`optical_theme.mjs`（v15）新增隐藏窗口 `visibilitychange` 触发 `0fps` 动画休眠（`data-agy-opt-hidden="1"`）、Antigravity `2.38.0` `.agy-overlay [role="switch"]` 开关样式豁免，以及宽 Markdown 表格容器自动横向滚动（`overflow-x: auto`）。
- **宿主 DOM 选择器集中管理与兼容测试**：新增 `host_selectors.mjs` 统一维护 Antigravity 宿主 DOM 选择器，并在 `deck_injector.mjs` / `optical_theme.mjs` 与 `test/host-compat.test.mjs` 中补充 `2.37` / `2.38` 夹具校验。
- **更新器限流窗口持久化**：`updater.mjs` 持久化 GitHub API `403` / `429` 限流冷却窗口（`apiRateLimitUntil`），冷却期内自动跳过冗余 API 请求并在恢复 `200`/`304` 后清除标记。

### English

- **Centered Prism Lens Popovers**: `deck_injector.mjs` (`data-deck-ver="127"`) updates `_layoutPopovers()` positioning so footer Lens popovers (Insights / Overview / Prism Lens) center cleanly within the window.
- **Quota Subgrid Alignment & Insights Popover Cleanup**:
  - `server.mjs` aligns quota rows across groups via CSS `subgrid` in narrow `@container stats (max-width: 419.98px)` sidebars and left-aligns `.quota-mid`.
  - `heatmap_ui.mjs` (v33) simplifies `buildDayPopInner()`: omits the 4-cell stat grid and breakdown bar on zero-activity days, hides zero Cache / Cost cells, and lets an odd trailing cell span the full row.
- **Optical Theme Idle Sleep & Host Style Compatibility**: `optical_theme.mjs` (v15) adds `visibilitychange`-driven `0fps` animation sleep (`data-agy-opt-hidden="1"`) when hidden, exempts Antigravity `2.38.0` `.agy-overlay [role="switch"]` controls from button pill overrides, and enables `overflow-x: auto` on wide Markdown tables.
- **Centralized Host Selector Registry & Fixture Tests**: Adds `host_selectors.mjs` as the single registry for host DOM selectors across `deck_injector.mjs` and `optical_theme.mjs`, backed by Antigravity `2.37` / `2.38` DOM compatibility tests in `test/host-compat.test.mjs`.
- **Persisted Updater Rate-Limit Cooldown**: `updater.mjs` persists `apiRateLimitUntil` across GitHub API `403`/`429` responses to skip redundant API checks until the reset window passes, clearing it upon `200`/`304`.

---

## [v2.1.2](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.2) — 2026-12-04

### 中文

- **上下文横条自动压缩线红竖线标记**：在底栏 Prism Lens 弹窗、`Overview → Telemetry` 与侧栏「统计」页的上下文分段进度条上，根据 `compactionThresholdTokens / maxContextTokens`（如 `512K / 1.0M`）动态绘制两端略超出横条的短红竖线标记。
- **修复 Antigravity 2.38.0 侧边栏 `Insights` 导航错位与消失**：`resolveHeatmapNavPlacement` 自动爬出 `Plugins` 所在的水平 `flex-row` / 单项包裹层，将 `#agy-heatmap-nav-btn` 锚定在垂直导航列表直接子级并改用 `shrink-0 w-full`，恢复整行对齐与重渲染稳定性。
- **优化上下文与输出速率 Lens 点击及放大展开**：点击底栏上下文/速率 Lens 改为固定或取消固定小窗格；小窗格右上角新增放大图标按钮（四语言提示），点击后关闭小窗格并展开定位到右侧 `Overview → Telemetry`。
- **预览版更新通道向下兼容更高正式版（`updater.mjs`）**：`preview` 通道同时追踪 `preview` 与更高版本的 `stable` 正式版，确保后续跳过 `-pre` 直接发布正式版时预览通道用户也能无感升级。

### English

- **Context Bar Auto-Compaction Red Marker**: Added a vertical red tick mark slightly extending above and below the segmented context bar across the Prism Lens popover, `Overview → Telemetry`, and Sidebar Stats, positioned dynamically by `compactionThresholdTokens / maxContextTokens` (e.g., `512K / 1.0M`).
- **Antigravity 2.38.0 Sidebar `Insights` Alignment Fix**: Added `resolveHeatmapNavPlacement` to escape horizontal `flex-row` / single-item wrappers around `Plugins`, keeping `#agy-heatmap-nav-btn` as a full-width `shrink-0` direct row in the vertical navigation list without jumping or disappearing.
- **Context/Speed Lens Pin & Overview Expand Button**: Clicking the footer context/speed pill now toggles pinning of its popover; added a localized top-right expand icon button inside the popover to close it and open `Overview → Telemetry`.
- **Preview Update Channel Compatibility (`updater.mjs`)**: Allowed the `preview` release channel to also track newer `stable` releases as normal upgrades without switch loops, so preview users receive future stable-only releases automatically.

---

## [v2.1.1](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.1) — 2026-12-03

### 中文

- **上下文过载提醒对齐自动压缩线（80% / 95%）**：底栏与侧栏上下文提醒调整为按自动压缩触发线（`compactionThresholdTokens`）的 **`80%` 变黄 / `95%` 变红**（未获取到压缩线时回退至模型上下文上限），并更新四语言提醒提示语。
- **底部额度 Lens 高并发自适应轮询加速（`quota_poller.mjs`）**：由固定 `10s` 缓存升级为四档自适应轮询（`1s` 紧急触发、`1.5s` 多对话并发突发、`2s` 单会话活跃、`10s` 闲置回落、`3s` 失败退避），通过 `fs.watch` 监听 `.db`/`.db-wal` 写入并结合 `150ms` 内联竞速与并发去重，不阻塞 1 秒刷新的底栏动效。
- **修复更新器 `dev` 通道版本排序**：修正 `preTagRank`，确保 `-dev`（`10`）优先于 `-pre-dev`（`8`）。
- **四语言 README 与文档完善**：同步四语言文档、通道徽章与引导、外观/热更新指南及 `… → Plugins → Agy Prism UI` 菜单路径修正。

### English

- **Compaction-Threshold Context Overload Alerts (`80%` / `95%`)**: Context warnings now trigger at **80% (yellow)** and **95% (red)** of the session's auto-compaction threshold (`compactionThresholdTokens`, falling back to `maxContextTokens` if unavailable), with updated 4-locale tooltips.
- **Adaptive High-Concurrency Quota Polling (`quota_poller.mjs`)**: Replaced the fixed `10s` cache with 4-tier adaptive polling (`1s` urgent cooldown, `1.5s` multi-session burst via `.db`/`.db-wal` file watcher, `2s` active session, `10s` idle, `3s` error backoff) plus `150ms` inline racing and deduplication without blocking the 1s footer marquee.
- **Updater `dev` Channel Version Ranking Fix**: Updated `preTagRank` so `-dev` (`10`) outranks `-pre-dev` (`8`).
- **4-Language README & Docs Refinements**: Synced 4-locale documentation, channel badges, appearance/updater guides, and corrected the menu path to `… → Plugins → Agy Prism UI`.

---

## [v2.1.0](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.0) — 2026-11-29

### 中文

- **全模块四语言适配（`zh-CN` / `zh-TW` / `en` / `ja`）**：为 `settings.mjs`、`ui.mjs`、`turn_ui.mjs`、`heatmap_ui.mjs`（Insights 52 周看板、首页卡片、更新与外观浮窗）及 `optical_theme.mjs`（长代码块折叠按钮）完整补齐 **简体中文、繁體中文、English、日本語** 四套语言支持，彻底移除 Insights 中的硬编码简体中文。
- **Insights「外观」浮窗内置语言切换器**：在 Insights 顶部「外观」浮窗新增轻量语言切换行（`简中` / `繁中` / `EN` / `日本語`），切换后实时同步更新 Prism Lens、Overview Telemetry、Insights 看板、首页活动卡片与代码块按钮文案。
- **窄宽与长文案多语言防溢出优化**：针对英文与日文文案宽度调优 `Overview → Telemetry`（锁定原生 `320px`）、上下文与速率浮窗、外观浮窗与更新浮窗布局，确保四语言均无换行错位或文字遮挡。
- **三通道更新器增强**：完善 `*-dev` 与 `-pre-dev` 预发布标签分类，保持 `ETag` (`304`) 缓存与无限流限制的 `releases.atom` 自动回退。

### English

- **Full 4-Locale Multilingual Support (`zh-CN` / `zh-TW` / `en` / `ja`)**: Added complete **Simplified Chinese, Traditional Chinese, English, and Japanese** dictionaries across `settings.mjs`, `ui.mjs`, `turn_ui.mjs`, `heatmap_ui.mjs` (Insights 52-week dashboard, Home card, Appearance & Update popovers), and `optical_theme.mjs` (code block fold controls), eliminating all hardcoded Simplified Chinese strings from Insights.
- **In-Popover Language Switcher in Insights Appearance**: Added a compact language selector (`简中` / `繁中` / `EN` / `日本語`) inside the Insights **Appearance** popover that updates Prism Lens, Overview Telemetry, Insights, Home card, and code-folding labels live.
- **Multilingual Layout Hardening**: Tuned popover and `320px` `Overview → Telemetry` spacing/wrapping across compact (`zh-*`) and wide (`en`, `ja`) locales for zero text overlap or horizontal clipping.
- **Updater Channel Refinements**: Improved `-pre` and `-pre-dev` tag classification across the 3 update channels, retaining `ETag` (`304`) caching and automatic `releases.atom` fallback.

---

## [v2.0.3](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.3) — 2026-11-28

### 中文

- **Overview Telemetry 悬停与箭头动效对齐原生**：对齐 Antigravity 原生 `Subagents` / `Artifacts` 交互风格，悬停时取消灰底并提亮标题与状态为黑色实显，折叠箭头紧跟在徽章右侧、平时隐藏并在悬停/聚焦时渐显及旋转 `90°`。
- **修复上下文与速率浮窗文字挤占**：适当放宽浮窗宽度（并针对英文等长文本语言自动预留宽度），精简浮窗内重复会话前缀、改用弹性换行排版，解决长耗时与均速（`tok/s`）重叠问题，同时为 `v2.1.0` 多语言适配预留布局与词典基础。
- **内置三通道更新器与一键热更新**：
  - 在 Insights 顶栏新增独立 **「更新」** 按钮与毛玻璃浮窗（检测到新版本时在首页卡片与顶栏显示轻提示），支持 **正式版（`stable`）**、**预览版（`preview`）** 与 **开发版（`dev`）** 三条通道切换；
  - 支持每日 **09:00 / 19:00** 定时自动检查（含休眠/重启错过时段补检，可随时开关），也可点击「立即检查」手动检查；
  - 发现新版或跨通道切换时提供 **「一键更新 / 一键切换」**，校验 SHA-256 后自动下载、安全替换并热重载（保留非 ASCII 路径兼容与异常自动回滚）；
  - 更新检测支持 `ETag` (`If-None-Match` / `304`) 缓存及无 API 限流限制的 `releases.atom` 自动回退，切换通道优先复用已缓存结果，避免触发 GitHub API `403` 限流。
- **新增开发者架构指南**：新增 [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md)，梳理模块结构、运行约束与常用开发命令。

### English

- **Native `Subagents`/`Artifacts`-Style Hover & Chevron on Overview Telemetry**: Removed the hover gray background, sharpened the title/badge hover contrast to full opacity, and moved the chevron inline right next to the badge so it stays hidden at rest and fades in + rotates `90°` on hover/focus/expand.
- **Fixed Context & Speed Popover Text Overlap (+ v2.1.0 i18n Headroom)**: Widened the popover (`264px` / `278px` for wider languages), hid the redundant session label prefix inside the compact summary row, and switched the request/session speed row to flex-wrap with ellipsis clamping to eliminate overlaps and prepare layout headroom for upcoming `v2.1.0` multilingual support.
- **Built-in 3-Channel Updater & One-Click Hot Update**:
  - Added an **Update** button and frosted-glass popover in the Insights topbar (plus a subtle Home banner pill when an upgrade is ready), supporting **Stable**, **Preview**, and **Dev** channels;
  - Supports scheduled daily checks at **09:00 & 19:00** (including startup catch-up if missed, toggleable) as well as manual checks;
  - Provides **One-Click Update / Switch** with SHA-256 verification, pure-Node ZIP extraction, automatic non-ASCII Windows sidecar preservation, rollback protection, and instant hot-reload;
  - Uses `ETag` (`If-None-Match` / `304`) caching, avoids redundant checks when switching channels, and automatically falls back to GitHub's zero-rate-limit `releases.atom` feed if the REST API returns `403`/`429`.
- **Added Developer Guide**: Added [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md) documenting the architecture, serialization invariants, and development workflow.

---

## [v2.0.2](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.2) — 2026-11-28

### 中文

- **Insights 热力图动态颜色分级**：根据实际每日用量上下限自动划分 4–8 档色阶，并在深浅色全部 6 套主题配色中平滑插值，解决高用量日与次高日相差悬殊却显示相同颜色的问题。
- **图例区间悬停提示**：将鼠标移到热力图 `少 … 多` 图例的任意色块上，即可查看该档位对应的精确 Token 范围。
- **极端值与刷新体验优化**：单日极高用量不再压平其余普通日期的色阶层次，相近用量日期也不会被过度拉开反差；后台数据刷新与首页卡片同步更加稳健。

### English

- **Dynamic Range-Adaptive Insights Heatmap Grading**: Automatically chooses 4–8 active intensity tiers based on your actual `[min, max]` daily token range and smoothly interpolates colors across all 6 light/dark themes, ensuring high-usage days and secondary peaks remain visually distinct.
- **Exact Range Tooltips on Legends**: Hover any swatch in the `Less … More` heatmap legend to inspect the exact token interval for that tier.
- **Outlier Balance & Refresh Stability**: Single extreme-usage days no longer flatten the contrast of normal days, near-equal days are not exaggerated, and background refreshes stay smoothly in sync on both Home and Dashboard views.

---

## [v2.0.1](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.1) — 2026-11-27

### 中文

- **主页 Insights 展开/收起体验优化**：修复展开或收起时棱镜流光跳变的问题，改为平滑高度过渡并与下方输入框的光效坐标实时联动。
- **交互与稳定性加固**：后台数据轮询刷新时保持主页卡片当前的展开状态、按钮焦点与动画不中断；优化日期浮层点击关闭与 `Esc` 退出清理，并修复部分环境下的本地存储与缓存命中率边界问题。

### English

- **Smooth Home Insights Prism-Glow & Expand/Collapse**: Eliminated pointer-glow jumps during Home Insights expand/collapse transitions with an in-place smooth height transition synchronized frame-by-frame with the composer halo below.
- **Lifecycle & Robustness Hardening**: Preserved live Home card state, keyboard focus, and ongoing animations across background polling updates; improved popover dismissal (`Esc` / outside click) and edge-case resilience for storage and cache metrics.

---

## [v2.0.0](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.0) — 2026-11-27

### 中文

- **Optical UI 光学界面**：提供白昼（`Frost`）/ 晨光（`Ivory`）浅色与午夜（`Noir`）/ 暮色（`Graphite`）深色光学配色、通透玻璃质感、Gemini 棱镜流光边框、流式输出渐现动效与长代码块折叠/吸顶工具栏。
- **Insights 活动热力图**：首页紧凑 14 天 / 12 周活动卡片、完整 52 周热力图看板（周日置顶、6 套主题色盘、累计 Token 悬停明细、单日用量/请求/思考/估算费用浮窗）以及侧边栏会话悬停用量预览。
- **Overview Telemetry 面板**：点击底栏上下文透镜即可一键开关右侧 `Overview → Telemetry` 抽屉（保持原生 `320px` 宽度），查看模型路由分工、上下文明细、压缩与速度曲线及可展开的轮次/请求历史。
- **Prism Lens 底栏透镜**：包含模型路由、上下文与速度、配额与报错四类透镜，支持 4 级窄宽自适应降级；支持 Windows / macOS / Linux 一键安装与自动热重载更新。

### English

- **Optical UI**: Light (`Frost`, `Ivory`) and Dark (`Noir`, `Graphite`) optical palettes, frosted-glass surfaces, Gemini Prism pointer/typing/queued halo marquee, smooth stream fade-in, and collapsible/sticky code blocks.
- **Insights Dashboard**: Compact Home 14-day / 12-week activity strip, full 52-week heatmap dashboard (Sunday-aligned, 6 themes, total-token hover breakdown, daily requests/thinking/cost popover), and sidebar conversation token hover previews.
- **Overview Telemetry Drawer**: Click the composer Context & Speed Lens to toggle Antigravity's right-hand `Overview → Telemetry` drawer (kept at native `320px` width) with Step Model routing, context/cache breakdown, compaction/TPS charts, and expandable Turn & Request History.
- **Prism Lens (Composer Footer Telemetry)**: Step Model, Context & Speed, Quota, and Request Failure Lenses with 4-level narrow-width fallback, plus one-click install and automatic hot-reload updates on Windows, macOS, and Linux.
