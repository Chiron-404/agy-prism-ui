# 更新日志 / Changelog

本文件按时间倒序记录 **Agy Prism UI (`agy-prism-ui`)** 各正式版本面向用户的功能更新、视觉优化与稳定性修复。

This file documents user-facing feature additions, visual refinements, and stability fixes for **Agy Prism UI (`agy-prism-ui`)** in reverse chronological order.

---

## [v3.0.0-pre4-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre4-dev) — 2026-12-31 (Dev Channel)

### 中文

- 同步移植 `v3.0.0-pre4` 全部侧边栏 PDF 预览卡死缓解与 Observer 性能优化，并完整保留 Dev Console 三标签页（`统计 | 设置 | 开发`）、`__agyPrismExt` 扩展总线、`custom.css` 自定义样式与 `updater.clearCache()`：
  - **侧边栏 PDF.js `measureText` 游离画布守卫（`deck/pdf_perf.mjs`、`deck/runtime.mjs`）**：针对内置 PDF.js `TextLayer` 将 `0×0` 测宽 `<canvas>` 挂载在主文档 DOM 反复触发全页 `RecalcStyle` / `Layout` 的缺陷，仅拦截同文档 `0×0` 已挂载画布与绝对 `px` 字体，转发至游离画布（零 `<iframe>`、零额外 DOM 节点、`0.0000 px` 误差），完整兼容 `save/restore/reset`、画布尺寸重置、文本状态同步、热重载待提交字体回刷与原子卸载恢复。
  - **侧栏导航缓存与预览面板 Observer 降噪（`deck/runtime.mjs`、`optical_theme.mjs`）**：为 `Insights` 侧栏导航锚点定位新增权威缓存与侧栏变更失效机制；在 `uiObserver` 与 Optical `codeObserver` 中跳过右侧辅助面板 PDF/终端等非对话预览 DOM 抖动，保留 `overview-panel`、子代理对话区与末个聊天容器卸载响应。

### English

- Losslessly ports all `v3.0.0-pre4` sidebar PDF preview freeze mitigations and observer optimizations while preserving the 3-tab Dev Console (`Statistics | Settings | Dev`), `__agyPrismExt` extension bus, `custom.css` customization, and `updater.clearCache()`:
  - **Detached-Canvas Guard for Sidebar PDF.js `measureText()` (`deck/pdf_perf.mjs`, `deck/runtime.mjs`)**: Intercepts only same-document `0×0` connected `<canvas>` elements with strict absolute `px` fonts, redirecting measurement to a detached `<canvas>` (zero `<iframe>`, zero extra DOM nodes, `0.0000 px` metric drift) with full `save/restore/reset`, dimension-reset, text-state sync, hot-reload pending font flushing, and atomic rollback support.
  - **Authoritative Nav Placement Cache & Side-Panel Observer Filtering (`deck/runtime.mjs`, `optical_theme.mjs`)**: Skips redundant `getComputedStyle()` walks when `Insights` is already anchored next to `Plugins` (invalidating on sidebar mutations) and ignores non-chat preview DOM churn inside the right side panel while preserving `overview-panel`, subagent composer, and final chat-removal detection.

---

## [v3.0.0-pre3-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre3-dev) — 2026-12-29 (Dev Channel)

### 中文

- 同步移植 `v3.0.0-pre3` 全部 Insights IDE 会话归类修复与 WSL 跨端探测修复，并完整保留 Dev Console 三标签页（`统计 | 设置 | 开发`）、`__agyPrismExt` 扩展总线、`custom.css` 自定义样式与 `updater.clearCache()`：
  - **VS Code / IDE 会话精准归入 `IDE` 标签页（`heatmap.mjs`）**：读取单会话只读 `trajectory_meta.source`（`22` VS Code / `23` Visual Studio / `20` Cider → `ide`；`17` → `cli`；其余回退目录默认来源，并透传瞬态 SQLite 锁/I/O 错误）；磁盘缓存升级至 `v4` 并校验目录键 `sourceKey` 与合法来源白名单，升级 `v3 → v4` 时保留离线跨端（如已停止 WSL）会话的临时记录并在重新上线后自动重分类。
  - **WSL `/root/.gemini` `EPERM` 探测修复（`wsl_env.mjs`）**：将多用户家目录与 `/root/.gemini` 的权限拒绝（`EPERM` / `EACCES`）视为正常的无权访问跳过（瞬态 `EIO` 仍保持非权威保护），避免运行中 WSL 发行版被误判为离线缓存或跳过已删会话清理，并修正 POSIX 路径拼接兼容 Linux CI。

### English

- Losslessly ports all `v3.0.0-pre3` Insights IDE session classification and WSL cross-boundary discovery fixes while preserving the 3-tab Dev Console (`Statistics | Settings | Dev`), `__agyPrismExt` extension bus, `custom.css` customization, and `updater.clearCache()`:
  - **Accurate `IDE` Tab Attribution for VS Code / IDE Sessions (`heatmap.mjs`)**: Reads per-conversation `trajectory_meta.source` strictly read-only (`22` VS Code / `23` Visual Studio / `20` Cider → `ide`; `17` → `cli`; others fall back to directory default while propagating transient SQLite errors); upgrades disk cache to `v4` with validated `sourceKey` and source allowlists, retaining offline cross-boundary `v3` records provisionally until their remote distro comes back online.
  - **WSL `/root/.gemini` `EPERM` Liveness Fix (`wsl_env.mjs`)**: Treats `EPERM` / `EACCES` on multi-user home and `/root/.gemini` probes as expected permission denials rather than distro failures (keeping transient `EIO` non-authoritative), and normalizes share path joining for Linux portability.

---

## [v3.0.0-pre2-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre2-dev) — 2026-12-28 (Dev Channel)

### 中文

- 同步移植 `v3.0.0-pre2` 全部 Prism Lens 跳转修复与 v3.0 生命周期加固，并完整保留 Dev Console 三标签页（`统计 | 设置 | 开发`）、`__agyPrismExt` 扩展总线、`custom.css` 自定义样式与 `updater.clearCache()`：
  - **上下文与输出速率 Prism Lens → `Overview → Telemetry` 交互修复**：新增未钉住态 10px 悬停桥接与 `pointer-events: auto`（限定 `#deck-metrics-strip:not([data-pinned])`）、双击直达 `Overview → Telemetry`、按路由自动隐藏无 Overview 页面上的 `⤢` 按钮（0 空闲 DOM 写入）。
  - **Overview 状态机、子代理分栏与传输层加固**：打开 Overview 前自动关闭 Insights 遮罩，改为基于真实面板可见性（`isOverviewPanelVisible()`）判断状态，补充跨路由异步展开防重入保护、按路径/令牌隔离的滚动队列、隐藏子代理分栏回退主会话、原地 `DECK_DOM_VERSION` 升级观察器重置与退场动画取消，以及重装/`runtimeId` 切换时的子代理缓存失效与 `navigateToConversation` 路径复核。

### English

- Losslessly ports all `v3.0.0-pre2` Prism Lens navigation fixes and v3.0 lifecycle hardening while preserving the 3-tab Dev Console (`Statistics | Settings | Dev`), `__agyPrismExt` extension bus, `custom.css` customization, and `updater.clearCache()`:
  - **Context & Speed Prism Lens → `Overview → Telemetry` Fixes**: Added a scoped 10px `::after` hover bridge and `pointer-events: auto` for unpinned hover popovers (`#deck-metrics-strip:not([data-pinned])`), double-click shortcut to open `Overview → Telemetry`, and route-aware hiding of `⤢` when Overview controls are absent (0 idle DOM mutations).
  - **Overview State Machine, Subagent Pane & Transport Hardening**: Auto-closes active Insights overlay before opening Overview, checks real panel visibility (`isOverviewPanelVisible()`), adds cross-route async-reveal protection and token/path-scoped pending scroll isolation, reverts hidden subagent panes cleanly to parent telemetry, resets observers and cancels pending leave animations on in-place `DECK_DOM_VERSION` upgrades, and invalidates subagent transport caches / revalidates `expectedPath` before `navigateToConversation`.

---

## [v3.0.0-pre-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v3.0.0-pre-dev) — 2026-12-28 (Dev Channel)

### 中文

- 同步移植 `v3.0.0-pre` 全部架构升级、现代 CSS 重构与稳定性加固，并完整保留 Dev Console 三标签页（`统计 | 设置 | 开发`）、`__agyPrismExt` 扩展总线、`custom.css` 自定义样式与 `updater.clearCache()`：
  - **5 大核心模块拆分为 26 个纯净 `.mjs` 子模块 + 纯 Node 零依赖拼装架构**（`views/`、`deck/`、`heatmap_ui/`、`ui/`、`optical/`），升级 `reload.mjs` 支持嵌套子目录递归热重载（含启动时更新中恢复）。
  - **现代原生 CSS 重构（`@layer` / `@container` / `light-dark()`）**：侧栏、Prism Lens、Insights 全页/首页卡片与 Overview Telemetry 全面引入原生级联分层、容器查询与 `light-dark()`；保留 Dev 扩展槽位与 `--hm-swatch` 自定义主题色盘。
  - **更新事务完整性与多窗口并发加固**：`updater.mjs` 新增前置并发锁、独占标记归属、`validateStagedEsmGraph()` 递归 ESM 依赖校验与逐文件保底回滚；安装脚本改为暂存校验 + 失败回滚；修复 Home 折叠态热力图宽度与 Tooltip 销毁、多窗口更新/模型串窗、后台同步误清动作与畸形缓存泄漏等问题。

### English

- Losslessly ports all `v3.0.0-pre` modularization, native CSS modernization, and concurrency hardening while preserving the 3-tab Dev Console (`Statistics | Settings | Dev`), `__agyPrismExt` extension bus, `custom.css` customization, and `updater.clearCache()`:
  - **5 Monoliths Split into 26 Zero-Dependency `.mjs` Submodules + Pure-Node Assemblers** (`views/`, `deck/`, `heatmap_ui/`, `ui/`, `optical/`), plus recursive hot-reload watching in `reload.mjs`.
  - **Modern Native CSS (`@layer` / `@container` / `light-dark()`)**: Adopted across Sidebar, Prism Lens, Insights full/Home views, and Overview Telemetry while retaining Dev extension slots and `--hm-swatch` custom theme swatches.
  - **Update Integrity & Multi-Window Hardening**: Adds immediate update concurrency lock, exclusive marker ownership, `validateStagedEsmGraph()` recursive ESM validation, per-file rollback with backup preservation, staged installer rollback, and fixes for collapsed Home heatmap sizing, Home optical tooltips, cross-window sync races, and malformed cache leaks.

---

## [v2.3.3-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.3-dev) — 2026-12-28 (Dev Channel)

### 中文

- 同步移植 `v2.3.3` 全部能力并完整保留 Dev Console 三标签页（`统计 | 设置 | 开发`）、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力：
  - **内容哈希自动版本守卫（`host_selectors.mjs` / `ui.mjs` / `optical_theme.mjs` / `overview_ui.mjs` / `heatmap_ui.mjs` / `deck_injector.mjs` / `server.mjs`）**：用 12 位 SHA-256 内容哈希与严格 `!==` 比较替代手动递增版本号。
  - **23 处 `.innerHTML =` 收口为安全模板 / DOM 构造**：引入自动转义 `html` 模板标签、`safeSvg()`、`safeCssColor()` 与 `setSafeHtml()` 统一写入入口（保留扩展插件槽位与自定义主题色盘）。
  - **关键路径静默异常可观测性（新增 `debug.mjs`）**：按 `AGY_PRISM_DEBUG` 环境变量开关诊断日志，并维护 64 键有界 LRU 错误计数器。
  - **核心跨模块 JSDoc 契约、一键选择器自检脚本（`scripts/check-host-selectors.mjs`）与生命周期防泄漏回归用例（`test/browser-regressions.mjs`）**。

### English

- Losslessly ports all `v2.3.3` improvements while preserving the 3-tab Dev Console (`Statistics | Settings | Dev`), `__agyPrismExt v3` extension bus, and `custom.css` customization:
  - **Content-Hash Automatic Version Guards**: Deterministic 12-char SHA-256 hashes with strict `!==` checks across all 7 serialized renderer/DOM/UI modules.
  - **Safer DOM Rendering & Auto-Escaping Templates**: Consolidates all 23 direct `.innerHTML =` sites into `html` tagged templates, `safeSvg()`/`safeCssColor()` validators, `setSafeHtml()`, and pure DOM construction while preserving extension slots and custom theme swatches.
  - **Opt-In Critical-Path Error Observability (`debug.mjs`)**: Adds `AGY_PRISM_DEBUG`-controlled stderr logging and bounded 64-key LRU error counters across critical fallback paths.
  - **Cross-Module JSDoc Contracts, `scripts/check-host-selectors.mjs` CDP Self-Check CLI, and Lifecycle Leak Regression Tests**.

---

## [v2.3.2-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.2-dev) — 2026-12-27 (Dev Channel)

### 中文

- 同步移植 `v2.3.2` 的全部修复并完整保留 Dev Console 三标签页、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力：
  - **跨作用域心跳租约与自动回收（`deck_injector.mjs` / `server.mjs`）**：新增 `15s` 心跳租约（`lastPingAt` / `stale_scope`）、旧版无心跳运行时活性观测、优雅退出后遗留侧栏 iframe 超时回收与安装阶段原子复验，彻底修复退出或切换 WSL 后底栏 Prism Lens 消失且 `Overview → Telemetry` 归零的问题。
  - **确定性归属裁决与零抖动交接**：引入 `evaluatePageOwnership()` 全局优先级（活跃会话 `.db` > 唯一可见插件 iframe > 存活租约让位）、跨重连持久化 `staleForeignPorts`、大写 UUID 路由规范化、按运行时实例去重更新动作、`5s` URL/标题感知退避及首页热力图刷新回调修复（`heatmapForceSeq++`）。
  - **原生 Linux 无 `DISPLAY` 作用域与诊断修复（`wsl_env.mjs`）**：`getRuntimeScope()` 与 `resolveCdpPortFile()` 均改用严格 `isSshSession()`，避免原生 Linux 桌面无 `DISPLAY` 环境变量时误判为 SSH。

### English

- Ports all `v2.3.2` fixes while preserving Dev Console (3 tabs), `__agyPrismExt v3`, and custom CSS:
  - **Cross-Scope Heartbeat Lease & Automatic Recovery (`deck_injector.mjs` / `server.mjs`)**: Adds `15s` heartbeat lease (`lastPingAt` / `stale_scope`), non-invasive legacy runtime liveness watch, cleanly disposed stale-iframe timeout reclamation, and atomic install-time revalidation so abrupt WSL exits never lock out local Prism Lens or `Overview → Telemetry`.
  - **Deterministic Ownership & Ping-Pong-Free Handoff**: Adds `evaluatePageOwnership()` with shared global precedence (owned conversation `.db` > unambiguous visible plugin iframe > live lease deferral), reconnect-persistent `staleForeignPorts`, uppercase UUID normalization, runtime-scoped update deduplication, `5s` URL/title-aware backoff, and the Home heatmap `heatmapForceSeq++` callback fix.
  - **Native Linux Without `DISPLAY` Scope & Diagnostics Fix (`wsl_env.mjs`)**: Aligns `getRuntimeScope()` and `resolveCdpPortFile()` on strict `isSshSession()` so native Linux desktops without inherited `DISPLAY` stay local scope with native missing-port diagnostics.

---

## [v2.3.1-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.1-dev) — 2026-12-27 (Dev Channel)

### 中文

- 同步移植 `v2.3.1` 的全部能力并完整保留 Dev Console 三标签页、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力：
  - **WSL 热力图冷扫描提速（~34×）与渐进式非阻塞渲染**：放行 0 字节 `-wal` 闲置库命中 Peer Cache，新增 100 字节只读 SQLite 头指纹校验（`v1:` 回滚日志漂移支持、`v2:` WAL 严格一致）、`getProgressiveSnapshotAsync()` 快通道渐进快照与指数退避轮询。
  - **Windows → WSL 首次 `settings.json` 自动迁移**：权威配置目录一次性独占迁移（`flag: 'wx'`），绝不覆盖本地已有文件。
  - **Insights 跨端聚合轻提示（`heatmap_ui.mjs` v43）**：跨端会话存在时自动显示 `只读 · Windows + WSL` 徽章与来源/缓存状态提示，扫描期间显示 `扫描中…`。
  - **Windows 安装脚本 `-SyncWsl` 开关**：支持 `install.bat -SyncWsl` / `update.bat -SyncWsl` 联动同步已安装且运行中的 WSL 发行版（兼容 PowerShell 5.1、全祖先链接防护、逐发行版错误隔离）。
  - **无界面 `Connect over SSH` 诊断与作用域加固（`ui.mjs` v85 / `server.mjs` `uiVersion: 119`）**：独立 `ssh` 作用域与四语 `ssh_headless` 提示。

### English

- Ports all `v2.3.1` improvements while preserving the 3-tab Dev Console, `__agyPrismExt v3` extension API, and custom CSS support:
  - **~34× Faster WSL Cold Scans & Progressive Non-Blocking Rendering**: Enables 0-byte `-wal` peer-cache hits, read-only 100-byte SQLite header verification (`v1:` drift support, strict `v2:` WAL stamp stability), `getProgressiveSnapshotAsync()` fast-pass progressive snapshots, and exponential backoff polling.
  - **One-Time Windows → WSL Initial `settings.json` Migration**: Exclusive atomic creation (`flag: 'wx'`) from the authoritative Windows profile without overwriting local files.
  - **Subtle Cross-Boundary Insights Indicator (`heatmap_ui.mjs` v43)**: Shows `Read-only · Windows + WSL` badge + origin breakdown tooltip when cross-boundary records exist, plus `Scanning…` live pill during scans.
  - **Optional `-SyncWsl` Switch**: `install.bat -SyncWsl` / `update.bat -SyncWsl` mirrors updates to already-installed running WSL distros safely on PowerShell 5.1.
  - **Headless `Connect over SSH` Diagnostics & Scope Isolation (`ui.mjs` v85 / `server.mjs` `uiVersion: 119`)**: Isolated `ssh` scope and 4-locale `ssh_headless` sidebar notice.

---

## [v2.3.0-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.3.0-dev) — 2026-12-27 (Dev Channel)

### 中文

- 同步移植 `v2.3.0` 的全部能力并完整保留 Dev Console 三标签页、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力：
  - **Connect to WSL 完整支持（`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v84 / `server.mjs` `uiVersion: 118`）**：WSL 下自动回退读取 Windows `%APPDATA%\Antigravity\DevToolsActivePort`（支持 `AGY_PRISM_CDP_PORT_FILE` 与 30s 负缓存）；引入 `scope`（`local` vs `wsl:<distro>`）多窗口作用域隔离、窗口切换前主动 `dispose()`、`other_scope` 30s 退避与 `navigateToConversation` 作用域复验；新增四语言 `wsl_nat` 引导提示与 `install.sh` / `manage-plugin.sh` Linux Node.js 24+ 运行时校验。
  - **Windows ↔ WSL 双向热力图跨界统计（`heatmap.mjs` / `wsl_env.mjs`）**：双向聚合运行中 WSL 发行版与 Windows 宿主的 `app`/`ide`/`cli` 会话与 `conversation_summaries.db`，升级磁盘缓存至 `v3` 保留离线/瞬态异常发行版历史记录、支持对端缓存预热与顺序无关的跨源去重，并在 `\\wsl.localhost` 上采用异步预/后校验临时快照只读。
  - **新增专项单测**：`test/wsl-compat.test.mjs`。

### English

- Ports all `v2.3.0` features while preserving the 3-tab Dev Console, `__agyPrismExt v3` extension API, and custom CSS support:
  - **Full Connect to WSL Support (`wsl_env.mjs` / `deck_injector.mjs` / `ui.mjs` v84 / `server.mjs` `uiVersion: 118`)**: Automatic Windows `%APPDATA%\Antigravity\DevToolsActivePort` fallback inside WSL (with `AGY_PRISM_CDP_PORT_FILE` override and 30s negative caching); normalized `scope` (`local` vs `wsl:<distro>`) multi-window isolation with pre-retire `dispose()` on scope transitions, 30s `other_scope` backoff, and `navigateToConversation` scope revalidation; 4-locale `wsl_nat` sidebar guidance and Linux Node.js 24+ runtime verification in `install.sh` / `manage-plugin.sh`.
  - **Bidirectional Windows ↔ WSL Cross-Boundary Insights Heatmap (`heatmap.mjs` / `wsl_env.mjs`)**: Unified `app`/`ide`/`cli` and `conversation_summaries.db` aggregation across Windows and running WSL distros, `v3` disk cache retaining offline/erroring distro history, peer cache seeding, order-independent cross-origin deduplication, and async pre/post-stamped SQLite snapshot reads over `\\wsl.localhost`.
  - **Test Coverage**: Adds `test/wsl-compat.test.mjs`.

---

## [v2.2.1-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.2.1-dev) — 2026-12-25 (Dev Channel)

### 中文

- 同步移植 `v2.2.1` 的全新 **Harmonic Z-Fold** 解析矢量图标（`agy-prism-ui/logo.svg`，`< 1.1 KB`）与 Insights 配色圆点「外圆内方」CSS 修复（`heatmap_ui.mjs` v42：移除 `border: 2px solid transparent` 并改用 `border: 0` + `--hm-swatch` + `border-box` / `no-repeat`，兼容扩展自定义纯色与渐变调色盘）；完整保留 Dev Console 三标签页、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力。

### English

- Ports `v2.2.1` redesigned **Harmonic Z-Fold** analytic vector icon (`agy-prism-ui/logo.svg`, `< 1.1 KB`) and Insights palette swatch square-inside-circle CSS fix (`heatmap_ui.mjs` v42: `border: 0` + `--hm-swatch` + `border-box` / `no-repeat`, supporting both gradient and solid custom extension palettes) while preserving the 3-tab Dev Console, `__agyPrismExt v3` extension surface, and custom CSS capabilities.

---

## [v2.2.0-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.2.0-dev) — 2026-12-24 (Dev Channel)

### 中文

- 同步移植 `v2.2.0` 的子代理模型档位显示与会话详情总览（`subagents.mjs` / `deck_injector.mjs` `data-deck-ver="135"` / `ui.mjs` v83 / `overview_ui.mjs` v11 / `server.mjs` `uiVersion: 117`）：右侧分栏与全屏子代理独立挂载 Prism Lens（展示真实模型与思考档位、子代理上下文/速度、请求参数对照与一键返回父会话，并隐藏冗余额度）、主会话 Overview/Sidebar 按需展示「子代理」区块（覆盖 `invoke_subagent`、分组折叠 `run_workflow` 与 3 层嵌套防环、原地展开完整遥测与跨窗口隔离一键跳转）、128 槽真 LRU 缓存与时间窗记忆化及多项 Protobuf/生命周期加固；完整保留 Dev Console 三标签页、`__agyPrismExt v3` 扩展接口与自定义 CSS 能力。

### English

- Ports `v2.2.0` Subagent Model Visibility & Session Details (`subagents.mjs` / `deck_injector.mjs` `data-deck-ver="135"` / `ui.mjs` v83 / `overview_ui.mjs` v11 / `server.mjs` `uiVersion: 117`): independent subagent Prism Lens for side-by-side panes and Full View (resolved model/effort, subagent context/speed, requested→actual mapping, Back to parent, hidden redundant quota pills), on-demand parent-session Subagents telemetry in Overview & Sidebar (`invoke_subagent`, collapsible `run_workflow` batches, 3-level cycle-guarded nesting, window-isolated `POST /api/navigate`), 128-entry true-LRU cache + memoization, and protobuf/lifecycle hardening while preserving the 3-tab Dev Console, `__agyPrismExt v3` extension surface, and custom CSS capabilities.

---

## [v2.1.9-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.9-dev) — 2026-12-23 (Dev Channel)

### 中文

- 同步移植 `v2.1.9` 的 Insights 按请求时间与模型版本生效的历史 API 计费校准（`heatmap.mjs`：补全 Helium / Gemini 3.8 Flash / 3.5 Flash Lite，校准 Gemini 4 全 1M 平价、Argon/Carbon 11 月优惠期切点与 `g1-pro` 别名、Claude Opus/Sonnet 分版本与时代费率、下划线版本规范化与 `modelId` 优先、最早/最晚步骤时间锚点与防 `mtimeMs` 漂移、持久化磁盘缓存升级至 `v2` 及修复 `clearCache` 同步重建竞态），完整保留 Dev Console 三标签页与 `__agyPrismExt v3` 扩展接口。

### English

- Ports `v2.1.9` time-effective & version-aware Insights API pricing calibration (`heatmap.mjs`: Gemini Helium / 3.8 Flash / 3.5 Flash Lite, flat 1M-context Gemini 4 rates, Argon/Carbon Nov promo cutoff & `g1-pro` alias, version/era-aware Claude Opus/Sonnet tiers, separator normalization & `modelId` priority, `min`/`max(stepTss)` anchoring decoupled from `mtimeMs`, `v2` disk cache migration, and `clearCache` sync-rebuild unlink race fix) while preserving the 3-tab Dev Console and `__agyPrismExt v3` extension surface.

---

## [v2.1.8-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.8-dev) — 2026-12-21 (Dev Channel)

### 中文

- 同步移植 `v2.1.8` 的新版无版本号 Gemini 元素代号精简与匹配修复（`model_routing.mjs` / `ui.mjs` v82：`Gemini Helium (High)` → `Helium`、`Gemini Neon (High)` → `Neon` 等，补充 `KNOWN_MODEL_NUMS[1556]` 与 `helium` slug 兜底，修复仅 `modelId` 兜底与括号内 `Gemini ` 前缀解析），完整保留 Dev Console 三标签页与 `__agyPrismExt v3` 扩展接口。

### English

- Ports `v2.1.8` versionless Gemini element codename streamlining (`model_routing.mjs` / `ui.mjs` v82: `Gemini Helium (High)` → `Helium`, `Gemini Neon (High)` → `Neon`, etc., `KNOWN_MODEL_NUMS[1556]` + `helium` slug fallback, and parenthesized `Gemini ` stripping in `parseComposerOrchestrator`) while preserving the 3-tab Dev Console and `__agyPrismExt v3` extension surface.

---

## [v2.1.7-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.7-dev) — 2026-12-19 (Dev Channel)

### 中文

- **同步 `v2.1.7` 正式版全部性能优化与修复**（保留 Dev 渠道 3 标签页控制台与 `__agyPrismExt` v3 扩展能力）：
  - **棱镜流光改为纯 GPU 合成旋转（`optical_theme.mjs` v25）**：移除 `@property` 60fps 主线程软件重绘，改为 `aria-hidden="true"` 合成层内 `240×240` 静态纹理 GPU 旋转（空闲释放 `will-change`、隐藏态自动休眠、排队卡片仅有效几何尺寸挂载）。
  - **观察器与指针节流 + 短代码块防回流（`optical_theme.mjs` v25 / `heatmap_ui.mjs` v41 / `deck_injector.mjs` `data-deck-ver="134"`）**：全局 `pointermove` 合帧至 `rAF`；`codeObserver` 过滤自身节点并 `rAF + 50ms` 节流、`scanStreamingInk` 增量扫描、`uiObserver` 过滤流式正文子树并增加 `visibilitychange` 恢复补偿；短 `<pre>` 用 `countLinesFast` + `WeakMap` + 共享相邻校验 `ResizeObserver` 消除无限回流。
  - **Heatmap 持久化磁盘缓存与非阻塞分片扫描（`heatmap.mjs` / `server.mjs`）**：新增结构/时区校验的磁盘记录缓存与 30s 尾部异步原子落盘、时间片让出式 `getSnapshotAsync()`（`12ms` 分片、合并并发 `force`、让出后重检 WAL）及有界零 `Map` 分配的 `readStepTimestampSec()`。

### English

- **Ports all `v2.1.7` performance optimizations while preserving Dev Console & `__agyPrismExt` v3**:
  - **GPU-Composited Prism Halo Rotation (`optical_theme.mjs` v25)**: Replaces 60fps `@property` repaints with `aria-hidden="true"` GPU transform-rotated static `240×240` conic layers (idle `will-change` release, hidden sleep, geometry-gated queued layers).
  - **Throttled Observers & Pointer Tracking + Short `<pre>` Reflow Fix (`optical_theme.mjs` v25 / `heatmap_ui.mjs` v41 / `deck_injector.mjs` `data-deck-ver="134"`)**: `rAF`-coalesced `pointermove`, `codeObserver` throttling & incremental `scanStreamingInk`, streaming-filtered `uiObserver` with `visibilitychange` recovery, and `WeakMap` + `ResizeObserver` short-`<pre>` reflow elimination.
  - **Persistent Disk Cache & Non-Blocking Chunked Heatmap Scan (`heatmap.mjs` / `server.mjs`)**: Schema/timezone-validated persistent disk cache with revision-safe trailing async persistence, time-sliced `getSnapshotAsync()`, and bounded zero-`Map` `readStepTimestampSec()`.

---

## [v2.1.6-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.6-dev) — 2026-12-13 (Dev Channel)

### 中文

- **同步 `v2.1.6` 正式版全部改进与修复**：
  - **优化额度轮询触发信号与多窗口调度（`server.mjs` / `quota_poller.mjs`）**：`totalRequestCount` 按实际请求/重试尝试次数计数（独立于 `showTurnMetrics`）、`hasActiveStep` 收紧至当前执行边界作用域、暴露 `requestErrorStepIndex`；`quota_poller.mjs` 改用 32 槽 LRU `Map` + 单调递增紧急序列（含冷启动并发记录）、所有顺序/并发窗口共享 `350ms` `inlineWaitMs` 截止时间，并增加 `minGapMs: 500ms` 防止零间隔连发。
  - **隔离 `Queued Messages` 卡片的棱镜流光渲染（`optical_theme.mjs` v23）**：在 `.hidden-if-empty` 建立 `position: relative; isolation: isolate` 包含块并将 `::after` 沉至 `z-index: -1`，按排队卡片相对父容器内边距框精确追踪 `--agy-q-top/left/width/height`（扣减边框厚度、补偿 `3.5px` 径向梯度中心，并配合 `ResizeObserver`、未就绪透明守卫、零尺寸清理与静默文本流零布局读取），防止错误横幅抢占排队流光。
- **保留 `dev` 通道全部专属能力**：完整保留三页签 Dev Console、持久化扩展管理器与 `__agyPrismExt v3`、Dev 主题注册及样式实验区（`dev_config.mjs` / `dev_console.mjs` 同步为 `2.1.6-dev`）。

### English

- **Merged all `v2.1.6` improvements & fixes**:
  - **Responsive Quota Polling Signals & Multi-Window Scheduling (`server.mjs` / `quota_poller.mjs`)**: Counts retry-aware request attempts via `totalRequestCount` independently of `showTurnMetrics`, scopes `hasActiveStep` to the current turn/executor boundary, exposes `requestErrorStepIndex`, tracks per-conversation baselines in a 32-entry LRU `Map` with monotonic urgent sequences (including cold-start loads), shares a single `350ms` `inlineWaitMs` deadline across sequential callers, and enforces `minGapMs: 500ms`.
  - **Isolated Prism Halo for `Queued Messages` Card (`optical_theme.mjs` v23)**: Establishes `position: relative; isolation: isolate` on `.hidden-if-empty` and sinks `::after` to `z-index: -1`, syncing `--agy-q-top/left/width/height` (with `clientTop`/`clientLeft` border subtraction, `3.5px` gradient compensation, `ResizeObserver` alignment, unmeasured/zero-size guards, and streaming zero-layout-read filtering).
- **Preserves all `dev`-channel capabilities**: Retains the 3-tab Dev Console, file-backed extensions manager with `__agyPrismExt v3`, dynamic theme registration, and Style & Layout Lab (`dev_config.mjs` / `dev_console.mjs` synced to `2.1.6-dev`).

---

## [v2.1.5-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.5-dev) — 2026-12-12 (Dev Channel)

### 中文

- **同步 `v2.1.5` 正式版全部改进与修复**：
  - **优化请求失败 Prism Lens 详情浮窗（`ui.mjs` `v81` / `deck_injector.mjs` Dev 通道 `data-deck-ver="133"`）**：移除报错圆角按钮上重复触发的 `.agy-opt-tip` 悬浮气泡，仅保留与其他 Prism Lens 一致的点击可固定面板 `.dk-error-pop`；将 `.dk-error-pop` 宽度放宽至 `min(340px, ...)`、缩小说明与灰色原始报错字号（`12px` / `11px`）、开启面板文字选中复制，并区分浮窗内拖选越界松手与外部/键盘触发关闭。
  - **Antigravity `2.40.0` 兼容修复（`heatmap.mjs` / `heatmap_ui.mjs` Dev `v40` / `deck_injector.mjs` / `model_routing.mjs` / `turn_ui.mjs` / `server.mjs`）**：
    - `heatmap.mjs` 解析 `parent_references.data` 长度定界字段 `6` 并逐行容错，同时在 `conversation_summaries.db` 排除自引用父 ID，防止主会话 `/compact` 后被误判为子智能体。
    - `deck_injector.mjs` 监听当前主视图 `.agy-sheet[data-sidebar-closed]` 同步 `--agy-hm-gap-left`（`8px` / `0px`），并在视图暂缺 `.agy-sheet` 时撤回内联覆盖以保留原生 `--card-gap-left` 回退。
    - `model_routing.mjs` 补全 `1530`（`gemini-4-hydrogen-tiered-high`）与 `1427`（`gemini-4-carbon`）兜底并确保显式 `modelName` / `configSlug` / `modelId` 优先；`turn_ui.mjs` 改为幂等写入并升级 Sidebar `uiVersion` 至 `116`；`heatmap_ui.mjs` 改为从 `plugin.json` 读取默认版本号。
- **保留 `dev` 通道全部专属能力**：完整保留三页签 Dev Console、持久化扩展管理器与 `__agyPrismExt v3`、Dev 主题注册及样式实验区（`dev_config.mjs` / `dev_console.mjs` 同步为 `2.1.5-dev`）。

### English

- **Merged all `v2.1.5` improvements & fixes**:
  - **Refined Request Failure Prism Lens Popover (`ui.mjs` `v81` / `deck_injector.mjs` Dev `data-deck-ver="133"`)**: Removes the duplicate `.agy-opt-tip` hover tooltip on the error pill so only the click-to-pin `.dk-error-pop` renders; widens `.dk-error-pop` to `min(340px, ...)`, shrinks muted detail and raw diagnostic font sizes (`12px` / `11px`), enables text selection & copying inside the popover, and safeguards overshoot drag-selection while keeping outside pointerdown and keyboard dismissals intact.
  - **Antigravity `2.40.0` Compatibility Fixes (`heatmap.mjs` / `heatmap_ui.mjs` Dev `v40` / `deck_injector.mjs` / `model_routing.mjs` / `turn_ui.mjs` / `server.mjs`)**:
    - `heatmap.mjs` decodes length-delimited field `6` in `parent_references.data` per row with safe malformed-row handling and excludes self-referential parent IDs in `conversation_summaries.db` so compacted main conversations are not counted as subagents.
    - `deck_injector.mjs` mirrors `.agy-sheet[data-sidebar-closed]` onto `--agy-hm-gap-left` and removes the inline override when `.agy-sheet` is absent to keep `--card-gap-left` fallback reachable.
    - `model_routing.mjs` adds `1530` and `1427` numeric fallbacks without overriding explicit `modelName` / `configSlug` / `modelId` effort; `turn_ui.mjs` guards redundant tooltip writes alongside Sidebar `uiVersion` bump to `116`; `heatmap_ui.mjs` defaults its version label to `plugin.json`.
- **Preserves all `dev`-channel capabilities**: Retains the 3-tab Dev Console, file-backed extensions manager with `__agyPrismExt v3`, dynamic theme registration, and Style & Layout Lab (`dev_config.mjs` / `dev_console.mjs` synced to `2.1.5-dev`).

---

## [v2.1.4-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.4-dev) — 2026-12-08 (Dev Channel)

### 中文

- **同步 `v2.1.4` 正式版全部改进与修复**：
  - **修复 Antigravity 2.38 侧边栏表面配色与 `New Conversation` 按钮样式**：`optical_theme.mjs`（`v21`）补全 `--shell`、`--shell-canvas` 与 `--onyx-*` 变量映射，使侧边栏与标题栏壳层正确随 Frost / Ivory / Noir / Graphite 主题切换，并为 `New Conversation` 提供克制的中性卡片浮起质感。
  - **统一侧边栏 `Insights` 导航视觉风格与对齐**：`deck_injector.mjs`（Dev 通道 `data-deck-ver="132"`）将 `#agy-heatmap-nav-btn` 对齐至原生 `gap-2 px-2.5` 与 `text-foreground` 并替换为 `16×16` 空心细线条图标，同时完整保留 Dev 扩展总线。
  - **动态缓存过期提示（纯本地只读统计）**：`heatmap.mjs` 复用现有 SQLite 只读扫描按子模型（`modelId`）结合家族先验平滑与加权 PAVA 单调回归推算存活概率，经 `server.mjs` / `deck_injector.mjs` 传入 `ui.mjs` 驱动底栏透镜告警并展示预计存活率与本地样本数。
  - **修复 `Insights` 顶部 KPI 卡片展开浮窗对齐**：`heatmap_ui.mjs`（Dev 通道 `v39`）使 `.hm-kpi-pop` 与 `.hm-card` 外边框及内边距左右齐平，并保留 Dev 主题扩展能力。
  - **一次性统一全插件悬浮详情框风格**：在 `ui.mjs`（`v79`）中实现 `OPTICAL_TOOLTIP_CSS` 与 `bindOpticalTooltips`，全面接管 Prism Lens、`Overview → Telemetry`（Dev 通道 `overview_ui.mjs` `v11` / `data-ov-ver="10"`）、`Insights` 与侧栏所有原生 `title` 提示，同步保留 Dev Console 3 页签与全部扩展能力。
  - **手动 `/compact` 后即时刷新上下文占用**：`history.mjs` 与 `server.mjs` 在最新已完成压缩检查点晚于最后一次计费步骤时即时回落当前上下文估算，并仅清理压缩前的过载报错状态。
  - **全表面上下文过载变色修复**：为侧栏光学主题补全 `color-scheme` 与 `body[data-context-tone]` 样式、修复侧栏 `uiVersion`（`115`）检查，并在 `deck_injector.mjs` 与 `overview_ui.mjs`（含折叠态徽章）同步生效 `80%` 黄 / `95%` 红告警色。
  - **消除空闲态无效 DOM 写入（修复光标抖动）**：对 `optical_theme.mjs`（`v21`）、`ui.mjs`（`v79`）、`overview_ui.mjs`（`v11`）与 `deck_injector.mjs`（Dev 通道 `data-deck-ver="132"`）的所有周期性样式/属性/布局写入加变更守卫与 `layoutSig` 缓存，使空闲态宿主文档 DOM 变更降至 `0`。
  - **全局术语与文档同步**：统一自指界面命名为 **Prism Lens / 底栏透镜**，并同步四语言 README 动态缓存过期说明。
  - **对齐 Antigravity 原生 `Plugins` 壳层与标题栏避让（`heatmap_ui.mjs` Dev `v39` / `deck_injector.mjs`）**：窗口内嵌模式下新增与侧边栏连续的 `46px` `--shell-canvas` 可拖拽标题栏条（`.hm-shell-bar`）、`12px` 圆角内嵌卡片容器（`.hm-sheet`，`margin: 0 8px 8px var(--card-gap-left, 0px)`）、`0.5px` 细灰/浅白内描边（`.hm-sheet::after`）与 `no-drag` 滚动区 `.hm-wrap`，避免标题栏拖拽区（`y <= 48`）与原生窗口控制按钮遮挡 Insights 顶栏操作区。

### English

- **Merged all `v2.1.4` changes**:
  - **Antigravity 2.38 Sidebar Shell & `New Conversation` Card Fix**: `optical_theme.mjs` (`v21`) maps `--shell`, `--shell-canvas`, and `--onyx-*` tokens cleanly and restores crisp elevated neutral card styling on `New Conversation`.
  - **Unified Sidebar `Insights` Nav Icon, Color & Alignment**: `deck_injector.mjs` (Dev `data-deck-ver="132"`) aligns `#agy-heatmap-nav-btn` to native `gap-2 px-2.5`, `text-foreground`, and a `16×16` hollow thin-stroke icon while preserving the `__agyPrismExt` extension bus.
  - **Dynamic Per-Model Cache Expiry Estimation (Local Read-Only)**: `heatmap.mjs`, `server.mjs`, `deck_injector.mjs`, and `ui.mjs` compute Beta-smoothed + weighted PAVA monotone survival estimates per `modelId` from local SQLite history and display localized survival percentages and sample counts.
  - **Aligned Insights KPI Popover Width**: `heatmap_ui.mjs` (Dev `v39`) aligns `.hm-kpi-pop` flush with `.hm-card` while preserving dynamic theme registration.
  - **Unified Optical Glass Tooltips Across All Surfaces**: `ui.mjs` (`v79`), `overview_ui.mjs` (Dev `v11` / `data-ov-ver="10"`), `deck_injector.mjs`, `heatmap_ui.mjs`, and `server.mjs` replace all OS native sharp-bordered `title` tooltips with frosted-glass rounded tooltips while keeping Dev Console & extensions intact.
  - **Immediate Context Refresh After Manual `/compact`**: `history.mjs` and `server.mjs` immediately recompute active context from the latest completed checkpoint (`step_type = 23`) when it postdates the last billed step, clearing only pre-compaction context-overflow errors.
  - **Full-Surface Context Overload Warning Colors**: Adds `color-scheme` and `body[data-context-tone]` sidebar rules, fixes sidebar `uiVersion` (`115`), and applies `80%` yellow / `95%` red warning colors consistently across Prism Lens and `Overview → Telemetry` (including the collapsed badge).
  - **Zero Idle-State DOM Mutations (Eliminating Cursor Twitching)**: Adds change guards and `layoutSig` layout caching across `optical_theme.mjs` (`v21`), `ui.mjs` (`v79`), `overview_ui.mjs` (`v11`), and `deck_injector.mjs` (Dev `data-deck-ver="132"`) so idle polling emits zero light-DOM mutations.
  - **Terminology & Docs Synchronization**: Standardizes self-referential UI naming on **Prism Lens** and updates 4-language README cache expiry docs.
  - **Native `Plugins`-Matching Insights Inset Shell & `0.5px` Hairline Border (`heatmap_ui.mjs` Dev `v39` / `deck_injector.mjs`)**: Renders a continuous `46px` `--shell-canvas` draggable titlebar strip (`.hm-shell-bar`) above a `12px`-rounded `.hm-sheet` inset card (`margin: 0 8px 8px var(--card-gap-left, 0px)`) with a fixed `0.5px` inset hairline border (`.hm-sheet::after`) and a `no-drag` `.hm-wrap` scroll surface, matching Antigravity's native `Plugins` page pixel-for-pixel and keeping top-right actions clear of the frameless drag strip.

---

## [v2.1.3-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.3-dev) — 2026-12-05 (Dev Channel)

### 中文

- **同步 `v2.1.3` 正式版全部改进与修复**：
  - **Prism Lens 浮窗居中对齐**：`deck_injector.mjs`（Dev 通道 `data-deck-ver="130"`）同步优化 `_layoutPopovers()` 定位计算，使底栏透镜触发的浮窗相对窗口宽度居中展示。
  - **配额网格对齐与 Insights 日历浮窗精简**：`server.mjs` 在窄栏统计视图（`@container stats (max-width: 419.98px)`）中通过 CSS `subgrid` 对齐配额行并左对齐 `.quota-mid`；`heatmap_ui.mjs`（Dev 通道 `v36`）精简 `buildDayPopInner()` 无活动日与零值 Cache/Cost 单元格展示。
  - **光学主题后台休眠与宿主样式兼容**：`optical_theme.mjs`（`v15`）新增隐藏窗口 `visibilitychange` `0fps` 动画休眠（`data-agy-opt-hidden="1"`）、Antigravity `2.38.0` `.agy-overlay [role="switch"]` 开关样式豁免及宽 Markdown 表格容器自动横向滚动。
  - **宿主 DOM 选择器集中管理与兼容测试**：引入 `host_selectors.mjs` 与 `test/host-compat.test.mjs`，同时保留 Dev 通道 `__agyPrismExt` 扩展总线、自定义样式/CSS 注入与 Dev Console 全部特性。
  - **更新器限流窗口持久化**：`updater.mjs` 持久化 GitHub API `403` / `429` 限流冷却窗口（`apiRateLimitUntil`），与 Dev 通道 `cacheEpoch` 并发保护共同生效。

### English

- **Merged all `v2.1.3` changes**:
  - **Centered Prism Lens Popovers**: `deck_injector.mjs` (Dev `data-deck-ver="130"`) centers footer Lens popovers within the window via `_layoutPopovers()`.
  - **Quota Subgrid Alignment & Insights Popover Cleanup**: `server.mjs` adds CSS `subgrid` alignment for `@container stats (max-width: 419.98px)` and left-aligns `.quota-mid`; `heatmap_ui.mjs` (Dev `v36`) omits empty-day breakdown bars and zero Cache/Cost cells in `buildDayPopInner()`.
  - **Optical Theme Idle Sleep & Host Compatibility**: `optical_theme.mjs` (`v15`) adds `visibilitychange` `0fps` hidden sleep (`data-agy-opt-hidden="1"`), `.agy-overlay [role="switch"]` exemption for Antigravity `2.38.0`, and horizontal scrolling on wide Markdown tables.
  - **Host Selector Registry & Compatibility Tests**: Integrates `host_selectors.mjs` and `test/host-compat.test.mjs` while preserving all Dev Console, custom styling, and `__agyPrismExt` extension bus capabilities.
  - **Persisted Updater Rate-Limit Cooldown**: `updater.mjs` persists `apiRateLimitUntil` on HTTP `403`/`429` alongside Dev's `cacheEpoch` concurrency guard.

---

## [v2.1.2-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.2-dev) — 2026-12-04 (Dev Channel)

### 中文

- **同步 `v2.1.2` 正式版全部改进与修复**：
  - **上下文横条自动压缩线红竖线标记**：底栏 Prism Lens 弹窗、`Overview → Telemetry` 与侧栏「统计」页三端进度条同步按 `compactionThresholdTokens / maxContextTokens` 绘制两端略超出横条的短红竖线。
  - **修复 Antigravity 2.38.0 侧边栏 `Insights` 导航错位与消失**：`resolveHeatmapNavPlacement` 自动爬出 `Plugins` 所在的水平 `flex-row` / 单项包裹层，锚定至垂直导航列表直接子级并改用 `shrink-0 w-full`。
  - **优化上下文与输出速率 Lens 点击及放大展开**：点击底栏上下文/速率 Lens 改为固定/取消固定小窗格，右上角新增四语言提示的放大图标按钮，点击后关闭小窗格并展开定位到 `Overview → Telemetry`。
  - **预览版更新通道兼容升级（`updater.mjs`）**：允许 `preview` 通道同时追踪更高版本的 `stable` 正式版。
- **保留 `dev` 通道全部专属能力**：完整集成三页签「开发（Dev）」控制台（`统计 | 设置 | 开发`）、`~/.gemini/config/agy-prism-ui/extensions/*.js` 持久化扩展管理器与 `__agyPrismExt v3`、实时 Payload 检查器与样式实验区。

### English

- **Includes all `v2.1.2` stable improvements & fixes**:
  - **Context Bar Auto-Compaction Red Marker**: Dynamic vertical red marker slightly extending above and below the context bar across the Prism Lens popover, `Overview → Telemetry`, and Sidebar Stats.
  - **Antigravity 2.38.0 Sidebar `Insights` Alignment Fix**: `resolveHeatmapNavPlacement` escapes horizontal `flex-row` / single-item wrappers around `Plugins` and keeps `#agy-heatmap-nav-btn` as a full-width `shrink-0` direct row in the vertical nav list.
  - **Context/Speed Lens Pin & Overview Expand Button**: Footer context/speed pill now toggles popover pinning, with a localized top-right expand button to close it and open `Overview → Telemetry`.
  - **Preview Channel Compatibility (`updater.mjs`)**: Allows the `preview` update channel to track newer `stable` releases automatically.
- **Preserves all `dev`-channel exclusive capabilities**: Retains the 3-tab Developer Console (`Stats | Settings | Dev`), file-backed `~/.gemini/config/agy-prism-ui/extensions/*.js` manager with `__agyPrismExt v3`, live Payload Inspector, and Style & Layout Lab.

---

## [v2.1.1-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.1-dev) — 2026-12-03 (Dev Channel)

### 中文

- **晋升发布至 `v2.1.1-dev`（同步 `v2.1.1` 正式版全量更新）**：
  - 集成 `v2.1.1` 正式版全部改进：上下文过载提醒对齐自动压缩线（`80%` / `95%`）、`quota_poller.mjs` 高并发四档自适应轮询、`updater.mjs` `-dev` 排序修复及四语言文档完善。
- **全新三页签「开发（Dev）」控制台（`统计 | 设置 | 开发`）与扩展引擎 `__agyPrismExt` v3**：
  - 独立四语言 `开发` 页签（`dev_console.mjs`），提供运行时诊断与一键运维（重注 CDP / 清空缓存 / 重启 Sidecar / 复制脱敏诊断报告）、实时 JSON 数据与 API 检查器、以及折叠收口的样式与布局实验区（`custom.css`、`overviewWidthPx`、`uiFontScale`、`insightsDefaultExpanded`）。
  - 持久化本地扩展管理器（`~/.gemini/config/agy-prism-ui/extensions/*.js`），将 `__agyPrismExt` 升级至 `v3`（按注册类型隔离作用域、抛错自动回滚、Shadow DOM 样式镜像），支持单文件开关、示例生成（`hello-lens.js`）与一键重载。
- **OpenAI Codex 审计加固**：修复 `UI_HTML` 启动 TDZ 竞态、补齐四语言动态状态文案、增强 Lab 草稿保护与跨脚本并发安全，新增真实 `UI_HTML` DOM-harness 端到端冒烟测试。

### English

- **Promoted to `v2.1.1-dev` (with full `v2.1.1` stable parity)**:
  - Includes all `v2.1.1` stable updates: compaction-threshold context alerts (`80%` / `95%`), adaptive 4-tier `quota_poller.mjs`, `updater.mjs` `-dev` ranking fix, and 4-language documentation refinements.
- **Redesigned 3-Tab Developer Console (`Stats | Settings | Dev`) & `__agyPrismExt` v3**:
  - Dedicated 4-locale **Dev** tab (`dev_console.mjs`) featuring Runtime & Diagnostics one-click ops (Re-inject CDP, Clear Caches, Restart Sidecar, sanitized Copy Diagnostics), live Payload & API Inspector with AI Dev Prompt builder, and collapsible Style & Layout Lab (`custom.css`, `overviewWidthPx`, `uiFontScale`, `insightsDefaultExpanded`).
  - File-backed Extensions Manager (`~/.gemini/config/agy-prism-ui/extensions/*.js`) upgrading `__agyPrismExt` to `v3` with typed per-script scoped cleanup, rollback-on-throw, Shadow DOM style mirroring, per-file toggles, `hello-lens.js` generator, and one-click reload.
- **OpenAI Codex Audit Hardening**: Resolved `UI_HTML` startup TDZ boot crash, completed 4-locale dynamic status strings, added Lab draft protection and concurrency guards, plus real `UI_HTML` DOM-harness smoke tests.

---

## v2.1.1-pre-dev (Dev Preview) — 2026-12-03

### 中文

- **全新三页签「开发（Dev）」控制台（`统计 | 设置 | 开发`）**：将原有纯个性化偏好与开发者工具彻底拆分为独立 `开发` 页签（`dev_console.mjs`，完整四语言适配）：
  - **运行时诊断与一键运维**：实时查看 Sidecar 进程与运行时长、CDP 注入目标与各模块版本、Quota Poller 实时档位与 SQLite 缓存数，支持一键 **重注渲染层 (Re-inject CDP)**、**清空全部缓存**、**重启 Sidecar** 与 **复制脱敏诊断报告**。
  - **持久化本地扩展管理器（`~/.gemini/config/agy-prism-ui/extensions/*.js`）**：升级 `__agyPrismExt` 至 `v2`（作用域隔离与重载自动清理），自动扫描执行本地 `*.js`/`*.mjs` 扩展脚本，提供单文件开关、错误详情捕获、**生成示例扩展 (`hello-lens.js`)** 与 **一键重载**。
  - **实时数据结构与 API 检查器**：内置 JSON 查看器与关键字过滤，实时查看并复制 `/api/context`、`/api/heatmap`、`__agyPrismExt` 与诊断快照，并支持附带实时字段样例的 **复制 AI 开发 Prompt**。
  - **样式与布局实验区（折叠收口）**：统一收口 `custom.css`、`overviewWidthPx`、`uiFontScale` 与 `insightsDefaultExpanded` 默认展开控制。
- **同步 `v2.1.1-pre` 全部更新**：
  - 上下文过载提醒改为按**自动压缩触发线（`compactionThresholdTokens`）的 `80%` 变黄 / `95%` 变红**（无压缩线时回退至模型上限）；
  - 底部额度 Lens 高并发自适应轮询加速（`quota_poller.mjs` 四档动态刷新 + `fs.watch` 监听）；
  - 修复 `updater.mjs` `-dev` 与 `-pre-dev` 排序优先级并补齐四语言文档更新。

### English

- **Redesigned 3-Tab Developer Console (`Stats | Settings | Dev`)**: Separated developer tooling from everyday preferences into a dedicated 4-locale **Dev** tab (`dev_console.mjs`):
  - **Runtime & Diagnostics + One-Click Ops**: Live Sidecar PID/uptime, CDP targets & injected module versions, Quota Poller tier, and SQLite cache size, with **Re-inject CDP**, **Clear Caches**, **Restart Sidecar**, and **Copy Diagnostics**.
  - **File-Backed Extensions Manager (`~/.gemini/config/agy-prism-ui/extensions/*.js`)**: Upgraded `__agyPrismExt` to `v2` with per-script scoped cleanup and error isolation, per-file enable/disable toggles, **Generate Sample (`hello-lens.js`)**, and **Reload Extensions**.
  - **Live Payload & API Inspector**: Inspect, filter, and copy live JSON from `/api/context`, `/api/heatmap`, `__agyPrismExt`, and Diagnostics directly in the sidebar, alongside an API cheat sheet and **Copy AI Dev Prompt** (with optional live schema sample).
  - **Collapsible Style & Layout Lab**: Consolidates `custom.css`, `overviewWidthPx`, `uiFontScale`, and `insightsDefaultExpanded`.
- **Includes all `v2.1.1-pre` updates**:
  - Compaction-threshold context overload alerts (**80% yellow / 95% red** of `compactionThresholdTokens`, falling back to `maxContextTokens`);
  - Adaptive high-concurrency quota polling (`quota_poller.mjs` + `.db`/`.db-wal` FS watcher);
  - Updater `-dev` vs `-pre-dev` ranking fix and 4-language documentation refinements.

---

## [v2.1.0-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.0-dev) — 2026-11-29 (Dev Channel)

### 中文

- **同步 `v2.1.0` 正式版全模块四语言 UI + 四语文档与 `dev` 扩展能力**：完整包含 `zh-CN` / `zh-TW` / `en` / `ja` 四语界面、Insights「外观」浮窗实时切语、简/繁/英/日四套 README 文档，并保留 `Plugins` 侧栏「设置」页、`globalThis.__agyPrismExt` 运行时扩展总线、`dev_config.mjs` 自定义配置/CSS 注入及 AI 开发 Prompt 一键复制能力。
- **修复 `dev` 通道版本优先级判断**：在 `updater.mjs` 中将 `-dev` 正式开发版优先级置于 `-pre-dev` 之上，确保 `dev` 通道优先匹配并升级至 `v2.1.0-dev`。

### English

- **Syncs `v2.1.0` Stable 4-Locale UI & 4-Language Docs + `dev` Extension Platform**: Combines the full `zh-CN` / `zh-TW` / `en` / `ja` localization, live Insights language switcher, and 4-language READMEs with the `dev` channel's `Plugins` Settings tab, `globalThis.__agyPrismExt` extension bus, `dev_config.mjs` customization/CSS overrides, and copy-ready AI dev prompt.
- **Fixes Dev Channel Version Ranking**: Updated `updater.mjs` `preTagRank` so `-dev` outranks `-pre-dev`, ensuring the `dev` channel resolves cleanly to `v2.1.0-dev`.

---

## v2.1.0-pre-dev (Dev Channel) — 2026-11-28

### 中文

- **融合 `v2.1.0-pre` 全模块四语言支持 + `dev` 开发者扩展能力**：完整继承 `v2.1.0-pre` 的简体中文 / 繁體中文 / English / 日本語四语适配及 Insights「外观」语言切换器，同时保留 `dev` 通道的侧栏「设置」页、`globalThis.__agyPrismExt` 运行时扩展总线、自定义 CSS/覆写开关与 AI 开发 Prompt 一键复制功能。

### English

- **Combines `v2.1.0-pre` 4-Locale UI + `dev` Extension Platform**: Includes complete Simplified Chinese, Traditional Chinese, English, and Japanese localization and the Insights Appearance language switcher alongside the `dev` channel Settings tab, `globalThis.__agyPrismExt` extension bus, custom CSS/overrides, and copy-ready AI dev prompt.

---

## [v2.1.0-pre](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.1.0-pre) (Preview) — 2026-11-28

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

## [v2.0.3-dev](https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.3-dev) — 2026-11-28 (Dev Channel)

### 中文

- **恢复并增强侧栏设置页**：在 `… → Plugins → Agy Prism UI` 中开放「统计 / 设置」双页切换，支持界面外观、上下文列排序、更新通道检测与一键热更新操作。
- **扩展总线与高可自定义性**：新增运行时扩展接口 `window.__agyPrismExt`（支持注册自定义底栏透镜、Overview 卡片、Insights 热力图色盘、受控样式与数据监听），并支持注入自定义 CSS、调整 Overview 宽度与底栏缩放比例。
- **AI 开发 Prompt 一键复制**：设置页内置「复制 AI 开发 Prompt」按钮，可携带当前安装路径、接口说明与热重载指令，方便其他 AI Agent 直接理解并二次开发插件。

### English

- **Restored & Enhanced Sidebar Settings Tab**: Re-enabled the **Statistics / Settings** switcher in `… → Plugins → Agy Prism UI` with appearance controls, context field ordering, and integrated updater controls.
- **Runtime Extension Bus & High Customizability**: Added `globalThis.__agyPrismExt` (custom lenses, Overview cards, Insights heatmap themes, managed CSS, and snapshot/heatmap hooks) alongside custom `custom.css` injection, Overview width tuning, and composer font scaling.
- **One-Click AI Agent Prompt**: Added a **Copy AI Dev Prompt** button inside Settings exporting the live install path, extension API, and hot-reload workflow for external AI coding agents.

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
