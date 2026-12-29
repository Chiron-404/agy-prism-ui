# Agy Prism UI (`agy-prism-ui` · v3.0.0-pre3-dev)

> **Provenance, Non-Originality & Credits (`IMMO-CHIRON` · `GNU GPL-3.0`)**
>
> This plugin is an **AI-assisted derivative modification** maintained by **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)). It is **NOT an original project written from scratch**, nor is it an official release of or endorsed by any upstream author below:
> - **Primary Upstream Codebase**: Built upon [@Lumidarin](https://github.com/Lumidarin)'s **[agy-capsule](https://github.com/Lumidarin/agy-capsule)** (`Copyright (c) 2026 Lumidarin`, MIT License), redistributed here under **GNU GPL-3.0**.
> - **Optical UI Design Inspiration**: Clean-room reimplemented after studying [@RMvdesi](https://github.com/RMvdesi)'s **[obsidian-prism](https://github.com/RMvdesi/obsidian-prism)** (`Copyright (C) 2026 RMvdesi`, GPL-3.0-only).
> - **Insights Heatmap Inspiration**: Clean-room reimplemented inspired by [@rayeesoft](https://github.com/rayeesoft)'s **[context-lens](https://github.com/rayeesoft/context-lens)** (`Copyright (c) 2026 rayeesoft`, MIT License).

**4-Language UI (`简体中文` / `繁體中文` / `English` / `日本語`)** — Optical UI, Prism halo marquee, Insights activity dashboard, Overview Telemetry drawer, and **Prism Lens** real-time composer-footer telemetry for Antigravity Desktop.

## Highlights

- **Optical UI**: Light (`Frost`, `Ivory`) and Dark (`Noir`, `Graphite`) optical palettes, frosted-glass surfaces, GPU-composited Gemini Prism pointer/typing/queued halo marquee (with hidden-window `0fps` idle sleep), smooth stream fade-in, and reflow-free sticky/foldable code blocks (`optical_theme.mjs`).
- **4-Locale UI & Built-in Switcher**: Complete `zh-CN` / `zh-TW` / `en` / `ja` localization across all telemetry panels, Insights dashboard, and code-folding controls, with a live **`简中 / 繁中 / EN / 日本語`** language switcher inside Insights **Appearance** and a built-in **Stable / Preview / Dev** 3-channel hot updater.
- **Insights**: Compact Home activity strip (`1×14` / `6×14` with blue default gradient), full 52-week dashboard (`Sun / Tue / Thu / Sat`), time-effective & version-aware API cost calibration, bidirectional **Windows ↔ WSL cross-boundary aggregation** (with zero cold-boot of stopped WSL distros, fast peer-cache seeding across 0-byte-WAL idle DBs, progressive non-blocking scanning, subtle cross-boundary origin tooltips, and offline cache retention), persistent disk cache (`heatmap-cache-v1.json`, `v4`) with time-sliced async scanning, daily requests/thinking/cost popover, and per-conversation token & cost breakdown in sidebar hover previews.
- **Connect to WSL & Headless SSH Polish**: Automatically resolves Windows host `DevToolsActivePort` from inside WSL (with `AGY_PRISM_CDP_PORT_FILE` override), migrates initial `settings.json` once from Windows when WSL has no local preferences, isolates multi-window scopes (`local` vs `wsl:<distro>` vs `ssh`) with 30s backoff to prevent sidecar conflicts, provides 4-locale `networkingMode=mirrored` guidance for WSL2 NAT and dedicated headless `Connect over SSH` diagnostics, and supports optional `install.bat -SyncWsl` / `update.bat -SyncWsl` syncing to already-installed running WSL distros.
- **Overview Telemetry (`Overview → Telemetry`)**: Clicking the expand icon in the Context & Speed popover toggles Antigravity's right-hand Overview panel and expands the compact `Telemetry` drawer (kept cleanly at native `320px` panel width), showing Step Model routing, spawned **Subagents** (grouped `run_workflow` batches, resolved models, telemetry & one-click navigation), context/cache breakdown, context & TPS trend charts, and click-to-expand **Turn History** and **Request History** drawers (`overview_ui.mjs`).
- **Prism Lens (Composer Footer & Popovers)**:
  - **Step Model & Subagent Lens**: Displays streamlined active model codenames (`Helium` / `Neon` / `Hydrogen` / `Carbon`, etc.), thinking effort tier (`Low` / `Medium` / `High` / `XHigh` / `auto`), step thinking tokens, and Orchestrator `Plan` / `Execute` / `Direct` routing breakdown. Inside subagent conversations (both side-by-side subagent panes and Full View), automatically mounts an independent subagent Lens showing the resolved model, effort tier, role/type, requested→actual model mapping, and subagent context/speed while hiding redundant quota pills.
  - **Context & Speed Lens**: Live context usage %, generation speed (`tok/s`), breathing speed dot, dynamic per-model cache expiry indicator (local read-only Beta + PAVA estimation, `3m` / `4m+` fallback), compaction-line red marker & overload warning (`80%` / `95%+`), click-to-pin popover, and top-right Overview Telemetry expand button.
  - **Quota Lens**: Adaptive 4-tier polled model pool quotas (`5 Hours` and `Weekly`) with reset countdowns (automatically hidden on Cloud pay-as-you-go accounts).
  - **Request Failure Lens**: Appears when a request fails, with a click-to-pin popover and selectable/copyable raw diagnostics classifying `Quota exhausted`, `Rate limited` (`429`), `Disconnected`, `Authentication error`, `Service busy`, or `Unknown reason`.
  - **4-level narrow-width fallback**: Degrades progressively on narrow composers while prioritizing speed visibility and zero overlap.

## Plugins 3-Tab Console (`… → Plugins → Agy Prism UI`)

- **Statistics**: Step Model routing, spawned **Subagents**, Context/Cache breakdown, Quotas, Compaction/TPS charts, and expandable Turn/Request history.
- **Settings**: 4-locale UI preferences, optical appearance controls, and 3-channel hot updater.
- **Dev**: Runtime diagnostics & one-click ops (`Re-inject CDP`, `Clear Caches`, `Restart Sidecar`, `Copy Diagnostics`), persistent `~/.gemini/config/agy-prism-ui/extensions/*.js` manager, live `/api/context` & `/api/heatmap` & `__agyPrismExt` payload inspector + AI Dev Prompt, and collapsible Style & Layout Lab.

## Telemetry & Metric Definitions

- **Ground-truth SQLite telemetry**: Reads exact API token counts (`uncached_input`, `cached_input`, `output_tokens`, `thinking_tokens`) from `~/.gemini/antigravity/conversations/<id>.db` (`%USERPROFILE%\.gemini\antigravity\conversations\<id>.db` on Windows) and resolves context limits dynamically from model metadata.
- **Compaction-aware breakdown**: Computes active context usage from the latest billed turn (`uncached_input + cached_input`) and resets 4-category accumulation (`Turn0`, `Read`, `Think`, `Write`) at the latest compaction checkpoint (`step_type = 23` or token-drop fallback).
- **Generation speed**: `total output ÷ (TTFT + streaming time)` for the latest completed model request (`output = reply + thinking`; excludes tool execution; missing or zero timings yield `—`).
- **Turn metrics**: Aggregates elapsed wall-clock time (including queueing, waits, and tool execution), request count (recorded retries included; pure preflight/injected responses excluded), `Write`, and `Think` tokens starting from the latest sent user message.
- **Cache expiry estimate**: Estimated locally per `modelId` from read-only 30-day SQLite history using model-family Beta prior smoothing and weighted PAVA monotone decay (<70% warning, <35% cold; falls back to 3m / 4m when unavailable); actual cache hits depend on the server.

## Install / Update / Uninstall

Run the scripts from the repository root:

| Action | Windows | macOS / Linux |
|---|---|---|
| Install | `install.bat` | `sh install.sh` |
| Update | `update.bat` *(pull latest code first)* | `sh update.sh` *(pull latest code first)* |
| Uninstall | `uninstall.bat` | `sh uninstall.sh` |

- Install and update sync this plugin directory to `~/.gemini/config/plugins/agy-prism-ui` (`%USERPROFILE%\.gemini\config\plugins\agy-prism-ui` on Windows). For Antigravity **Connect to WSL**, install Linux **Node.js 24+** inside WSL, run `sh install.sh` inside the WSL distribution (subsequent Windows updates can optionally pass `install.bat -SyncWsl` / `update.bat -SyncWsl` to sync already-installed running distros), enable `--remote-debugging-port=0` on Windows Antigravity, and set `networkingMode=mirrored` under `[wsl2]` in `%USERPROFILE%\.wslconfig`.
- **Self-reload watcher**: Polls installed runtime files every 1s (honoring `.update-in-progress` batch markers) and restarts cleanly after a 1.5s settle period.

## Credits & Upstream Notices

- **Primary Upstream Codebase — [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule)** (`Copyright (c) 2026 Lumidarin`, MIT License): Core sidecar telemetry, SQLite/protobuf parser, CDP footer injector, settings store, self-reload watcher, and install scripts are derived from `agy-capsule` and redistributed under GNU GPL-3.0. Carries forward upstream credits to [z21100644's PR #1](https://github.com/Lumidarin/agy-capsule/pull/1) and [Krwaby123's PR #2](https://github.com/Lumidarin/agy-capsule/pull/2).
- **Optical UI Inspiration — [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)** (`Copyright (C) 2026 RMvdesi`, GPL-3.0-only): Optical palettes, smoked-glass surfaces, Gemini Prism halo marquee, ink-fade motion, and foldable code blocks were clean-room implemented in `optical_theme.mjs`.
- **Insights Heatmap Inspiration — [rayeesoft/context-lens](https://github.com/rayeesoft/context-lens)** (`Copyright (c) 2026 rayeesoft`, MIT License): 52-week token activity heatmap and usage/cost breakdown were clean-room implemented in `heatmap.mjs` / `heatmap_ui.mjs`.
- **AI Assistance & Code Review**: Developed with **Google Antigravity (Gemini)** (core modifications, clean-room Optical UI / Insights / Overview Telemetry, tests), audited with **OpenAI Codex / ChatGPT** (independent code review & robustness audit), and second-opinion reviewed with **MiniMax** (static review for CSS stacking, lifecycle cleanup, and edge-case logic).

## License

**[GNU GPL-3.0](./LICENSE)** — `Copyright (C) 2026 IMMO-CHIRON`

Full upstream license texts and copyright notices are preserved in **[NOTICE](./NOTICE)** and **[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)**.
