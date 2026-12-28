# Agy Prism UI (`agy-prism-ui` · Preview)

<p align="left">
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases"><img src="https://img.shields.io/badge/Channel-Preview-d97706?style=flat-square" alt="Channel: Preview" /></a>
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases/latest"><img src="https://img.shields.io/github/v/release/Chiron-404/agy-prism-ui?style=flat-square&color=2563eb&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/UI%20Languages-%E7%AE%80%E4%B8%AD%20%C2%B7%20%E7%B9%81%E4%B8%AD%20%C2%B7%20EN%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E-6366f1?style=flat-square" alt="UI Languages: Simplified Chinese, Traditional Chinese, English, Japanese" />
  <a href="https://github.com/Chiron-404/agy-prism-ui/actions/workflows/test.yml?query=branch%3Apreview"><img src="https://img.shields.io/github/actions/workflow/status/Chiron-404/agy-prism-ui/test.yml?branch=preview&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0f172a?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | **English** | [日本語](./README.ja.md) | [Changelog](./CHANGELOG.md)

> [!IMPORTANT]
> **Branch Notice: Preview Channel (`preview` · `v3.0.0-pre2`)**
> This branch carries pre-release candidates for early testing before graduating to `main` (default updater channel: `preview`).
> - Switch to stable releases: **[`main` (Stable)](https://github.com/Chiron-404/agy-prism-ui/tree/main)**
> - Explore extension APIs & deep customization: **[`develop` (Dev Channel)](https://github.com/Chiron-404/agy-prism-ui/tree/develop)**
> - Installed users can switch between all 3 release channels inside Antigravity via **Insights → Update**.

> [!NOTE]
> **Provenance & Notice (IMMO-CHIRON · GPL-3.0)**: This is an **AI-assisted derivative modification** maintained by **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)), **not** built from scratch and **not** an official release of any upstream project. Primary codebase built upon [agy-capsule](https://github.com/Lumidarin/agy-capsule) (MIT), with Optical UI & heatmap design inspired by [obsidian-prism](https://github.com/RMvdesi/obsidian-prism) (GPL-3.0) and [context-lens](https://github.com/rayeesoft/context-lens) (MIT). Distributed as a whole under **[GNU GPL-3.0](./LICENSE)**; see [Notices & Credits](#notices--credits), [NOTICE](./NOTICE), and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

**Optical UI** (`Frost` / `Ivory` / `Noir` / `Graphite` palettes, frosted-glass surfaces, GPU-composited Gemini Prism halo marquee, and smooth stream fade-in), **Insights** (compact Home activity strip + 52-week dashboard & time-effective API cost analytics), **Overview Telemetry & Subagents** panel, and **Prism Lens** (real-time context usage, model routing breakdown, resolved subagent models, multi-model quotas, cache status, and generation speed across both main and subagent composer footers). Hover any Lens for details; click the Context Lens to pin its popover and click its top-right expand icon to jump into Overview Telemetry.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light-en.png" />
    <img src="./docs/assets/hero-light-en.png" alt="Agy Prism UI overview showing Optical UI, Prism Lens footer bar, and Overview Telemetry drawer" width="100%" />
  </picture>
  <br />
  <sub>Automatically adapts to Light (<code>Frost</code>) and Dark (<code>Noir</code>) themes on GitHub: Optical UI conversation area, Prism Lens footer telemetry, and Overview Telemetry drawer.</sub>
</p>

## Highlights

- **Optical UI**: Light (`Frost`, `Ivory`) and Dark (`Noir`, `Graphite`) optical palettes, frosted-glass surfaces, GPU-composited Gemini Prism halo marquee (with an isolated `Queued Messages` halo and hidden-window `0fps` idle sleep), smooth stream fade-in, and reflow-free collapsible/sticky code blocks.
- **Insights Dashboard**: Compact Home 14-day / 84-day activity strip, native `Plugins`-matching 52-week heatmap dashboard (6 palettes, time-effective & version-aware API cost calibration, persistent disk cache for fast startup), and sidebar conversation token hover previews.
- **Overview Telemetry (`Overview → Telemetry`)**: Click the top-right expand icon inside the Context & Speed popover to open Antigravity's right-hand Overview panel and expand the compact `Telemetry` drawer (kept at native `320px` width) with Step Model routing, spawned **Subagents**, context/cache breakdown, compaction and speed charts, and click-to-expand **Turn History** and **Request History**.
- **Subagent Model Visibility & Independent Prism Lens**: Automatically mounts an independent subagent Prism Lens in both side-by-side subagent panes and `Full View`, showing the **resolved model & thinking effort tier** (e.g. `flash → Hydrogen · High`), role/type, subagent context/speed, and a **Back to parent** shortcut while hiding redundant quota pills. Parent sessions automatically display a **Subagents** section in Overview & Sidebar (zero clutter on standalone chats) covering direct `invoke_subagent` sessions, collapsible `run_workflow` batches, and up to 3-level nesting with full expandable telemetry and one-click jump.
- **Prism Lens (Footer Telemetry Lenses)**: Includes Step Model, Context & Speed, Quota, and Error Lenses; the Step Model Lens displays streamlined model codenames (`Helium` / `Neon` / `Hydrogen` / `Carbon`, etc.), thinking effort tier (`Low` / `Medium` / `High` / `XHigh` / `auto`), step thinking tokens, and Orchestrator `Plan` / `Execute` / `Direct` routing breakdown.
- **4-Locale UI & 3-Channel Hot Updater**: Full **Simplified Chinese / Traditional Chinese / English / Japanese** support with an instant language switcher inside Insights **Appearance**, alongside the built-in **Stable / Preview / Dev** 3-channel auto and one-click hot updater.

## Appearance, Languages & Hot Updates

- **Appearance & 4-Language Switcher**: Click **Appearance** in the Insights top bar to customize the UI live without restarting:
  - **Language**: Switch instantaneously between `简中` / `繁中` / `EN` / `日本語`, updating Prism Lens, Overview Telemetry, the Insights dashboard, the compact Home strip, and code-block fold controls together.
  - **Optical Palettes**: Independently pick Light (`Frost` / `Ivory` / `Native`) and Dark (`Noir` / `Graphite` / `Native`) themes.
  - **Visual Switches**: Toggle `Prism rim`, `Frosted glass`, `Stream fade`, and `Code fold`, or click `Reset native` to restore defaults in one click.
- **3-Channel Built-in Hot Updater**: Click **Updates** in the Insights top bar to switch release channels, toggle **daily `09:00` / `19:00` auto-checks**, and apply one-click in-place hot updates (verified via SHA-256, using `ETag` `304` caching with a rate-limit-free `releases.atom` fallback).

<div align="center">

| Four Optical Palettes (`Frost` / `Ivory` / `Noir` / `Graphite`) | Appearance & 4-Language Popover |
| :---: | :---: |
| <img src="./docs/assets/optical-palettes-grid.png" alt="Comparison of the four Optical UI palettes: Light Frost, Light Ivory, Dark Noir, and Dark Graphite" width="480" /> | <img src="./docs/assets/appearance-popover-zh.png" alt="Insights top bar Appearance and 4-language live switcher popover" width="310" /> |

</div>

<p align="center">
  <img src="./docs/assets/demo-i18n-optical-switch.gif" alt="Live switching across 4 languages (Simplified Chinese, Traditional Chinese, English, Japanese) and Optical palettes without restarting" width="820" />
  <br />
  <sub>Instant reload-free switching across <code>简中 / 繁中 / EN / 日本語</code> and Light palettes (<code>Frost</code> / <code>Ivory</code>) synced across Prism Lens and Insights.</sub>
</p>

| Channel | Branch / Tag | Audience & Scope |
|---|---|---|
| `stable` | [`main`](https://github.com/Chiron-404/agy-prism-ui/tree/main) · `v2.x.x` | **Recommended default**: Verified stable releases with a clean UI for everyday use. |
| `preview` | [`preview`](https://github.com/Chiron-404/agy-prism-ui/tree/preview) · `v2.x.x-pre` | **Early adopters**: Pre-release candidates tested before graduating to `main`; seamlessly tracks newer `stable` releases when no `-pre` build is cut. |
| `dev` | [`develop`](https://github.com/Chiron-404/agy-prism-ui/tree/develop) · `v2.x.x-dev` | **Power users & extension devs**: Unlocks the sidebar **Settings** tab, custom CSS / layout overrides, and the `globalThis.__agyPrismExt` runtime extension bus. |

## Insights Dashboard & Home Strip

Local read-only log analytics (backed by time-sliced async scanning and a persistent disk cache for near-instant cold starts) powering a full 52-week dashboard (total tokens, cache hit rate, active streak, time-effective & version-aware API cost breakdown, 6 heatmap palettes, daily cell popovers, and 14-day / monthly charts) plus a compact 14-day / 84-day strip embedded on the Home screen.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/insights-dashboard-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/insights-dashboard-light-en.png" />
    <img src="./docs/assets/insights-dashboard-light-en.png" alt="Insights 52-week activity dashboard with Total tokens breakdown hover popover" width="860" />
  </picture>
</p>

<details>
<summary>Watch interactive Insights dashboard demo (KPI popover, daily cell pin & 6-palette live switching)</summary>

<p align="center">
  <img src="./docs/assets/demo-insights-interactive.gif" alt="Interactive Insights dashboard demo showing KPI hover breakdown, pinned daily cell details, and heatmap color swatches" width="860" />
</p>

</details>

<p align="center">
  <img src="./docs/assets/demo-home-card-expand.gif" alt="Home screen Insights activity strip smoothly toggling between 14-day and 84-day views" width="760" />
  <br />
  <sub>One-click toggle between the compact 14-day strip and expanded 84-day heatmap directly on the Home view with live daily tooltips.</sub>
</p>

<details>
<summary>Compare Home 14-day vs. 84-day expanded views</summary>

<p align="center">
  <img src="./docs/assets/insights-home-card-en.png" alt="Static comparison of the Home Insights card in collapsed 14-day and expanded 84-day states" width="760" />
</p>

</details>

## Context & Speed

Shows context usage percentage, cache hit rate, and cache status (limits are read live for the current session and model).

- **Dynamic cache expiry alert**: Uses local read-only SQLite history to estimate per-model cache survival over the past 30 days (falling back to all-time history when sparse, smoothed with a model-family Beta prior and weighted PAVA monotone decay). The Lens icon turns yellow below 70% estimated survival (or at the model's warning threshold) and red below 35% (or at the cold threshold), syncing the panel's Cache row and showing estimated survival % and local sample count in the tooltip (falls back to 3m yellow / 4m red if no local estimate is available).
- **Context overload alert & compaction marker**: Renders a vertical red auto-compaction tick mark on the segmented context bar; the Lens percentage turns yellow at 80% and red at 95% of the compaction threshold (falling back to model max context if unavailable), refreshing immediately after manual `/compact`.
- **Generation speed & indicator**: Shows the speed (`tok/s`) of the latest completed request; a breathing dot shifts color while generating (red below 10 tok/s, yellow from 10 to under 25, green at 25 and above) and holds its color for 15 seconds after stopping before turning gray.
- **Context breakdown, last request & turn metrics**: Splits context into `turn0`, `read`, `think`, and `write` with token counts and shares, alongside latest request duration (e.g. `4.5s–8.6s`) and cumulative turn stats.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/prism-lens-popovers-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/prism-lens-popovers-light-en.png" />
    <img src="./docs/assets/prism-lens-popovers-light-en.png" alt="Prism Lens composer footer bar and pinned frosted-glass Context & Speed popover" width="760" />
  </picture>
</p>

<p align="center">
  <img src="./docs/assets/demo-prism-lens-flow.gif" alt="Prism Lens interactive flow: Quota hover, Context popover pin, and one-click expand to Overview Telemetry" width="760" />
  <br />
  <sub>Hover any Prism Lens pill for live Quota and Context breakdowns (including the red auto-compact threshold marker), or click to jump into Overview Telemetry.</sub>
</p>

## Quota

Uses 4-tier adaptive polling (`10s` idle, `2s` active session, `1.5s` multi-session burst, `1s` urgent transitions without blocking UI rendering) to display remaining 5-hour and weekly quotas and reset countdowns across matched model pools, automatically highlighting the active pool and hiding absent windows.

**Vertex AI (Google Cloud pay-as-you-go):** When no subscription quota is returned and Antigravity confirms the account uses Cloud pay-as-you-go billing, the entire Quota Lens is hidden.

## Error alerts

An Error Lens appears automatically only when a request fails; click it to pin a frosted-glass popover (with selectable, copyable raw diagnostics) showing the raw error and classification (quota exhausted, rate limited `429`, disconnected, authentication error, service busy, or unknown reason).

<div align="center">

| Rate Limited (`429`) Popover | Quota Exhausted Popover |
| :---: | :---: |
| <img src="./docs/assets/error-lens-429-zh.png" alt="Prism Lens Error alert showing pinned frosted-glass 429 rate-limited diagnostics popover" width="460" /> | <img src="./docs/assets/error-lens-quota-zh.png" alt="Prism Lens Error alert showing pinned frosted-glass quota exhausted diagnostics popover" width="460" /> |

</div>

## Subagent Visibility & Telemetry

- **Independent Subagent Prism Lens (Side-by-Side Pane & `Full View`)**: Cleanly separates main and side-pane subagent composers, rendering each subagent's resolved model, thinking effort tier, and own context/speed while hiding redundant quota pills. Hover or click the model pill to inspect role, type, requested→actual model mapping (e.g. `flash → Hydrogen · High`), and a one-click **Back to parent** shortcut.
- **Parent-Session "Subagents" Section (Overview & Sidebar)**: Appears automatically only on conversations that spawned subagents (zero clutter on standalone chats), covering direct `invoke_subagent` calls, collapsible `run_workflow` batches with aggregated model summaries, and up to 3-level recursive nesting. Click any item to expand full telemetry (model/effort, status/duration, context/cache, avg TPS, requests, cumulative read/think/write tokens, and errors) and jump directly to that conversation.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-lens-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-lens-light-en.png" />
    <img src="./docs/assets/subagent-lens-light-en.png" alt="Independent Subagent Prism Lens and pinned model popover showing resolved model, effort tier, requested-to-actual mapping, and Back to parent button" width="760" />
  </picture>
  <br />
  <sub>Independent subagent Prism Lens showing the resolved model (<code>flash → Hydrogen · High</code>), role/type, effort tier, and <strong>Back to parent</strong> shortcut while hiding redundant quota pills.</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-overview-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-overview-light-en.png" />
    <img src="./docs/assets/subagent-overview-light-en.png" alt="Parent-session Overview Telemetry Subagents section showing expanded direct subagent metrics and grouped run_workflow workers" width="340" />
  </picture>
  <br />
  <sub>Parent-session <code>Overview → Telemetry</code> automatically reveals the <strong>Subagents</strong> section with expandable per-subagent telemetry, grouped <code>run_workflow</code> batches, and one-click session jump.</sub>
</p>

## Overview Telemetry

Embeds a compact `Telemetry` drawer directly inside Antigravity's native `320px` right-hand Overview panel—surfacing turn and session metrics, spawned subagent trees, context/speed trend charts, and click-to-expand **Turn History** and **Request History** without crowding the conversation pane.

<div align="center">

| Static Telemetry Drawer (Auto Light/Dark) | Interactive Collapse, Tooltips & History |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/overview-telemetry-dark-en.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/overview-telemetry-light-en.png" /><img src="./docs/assets/overview-telemetry-light-en.png" alt="Overview Telemetry right-hand drawer with trend sparklines and Turn/Request history" width="340" /></picture> | <img src="./docs/assets/demo-overview-telemetry.gif" alt="Interactive Overview Telemetry drawer: expand/collapse, chart tooltips, and Turn/Request history inspection" width="340" /> |

</div>

## Sidebar Statistics

Open **… → Plugins → Agy Prism UI** from the conversation header to view the full **Statistics** pane.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/sidebar-stats-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/sidebar-stats-light-en.png" />
    <img src="./docs/assets/sidebar-stats-light-en.png" alt="Agy Prism UI full Sidebar Statistics view with cache status, dual-column quotas, sparklines, and turn history" width="540" />
  </picture>
</p>

## Installation

- **Requirements**: Supports Antigravity Desktop on **Windows / macOS / Linux**. **Windows** automatically reuses Antigravity's built-in Node runtime (no separate Node.js installation needed for everyday use); **macOS / Linux** (or running local tests) requires **Node.js 24+**.

1. Get the package and run the matching script:
   - **Recommended (most users, no Git required)**: Download the pre-packaged `agy-prism-ui-v*.zip` archive from [GitHub Releases](https://github.com/Chiron-404/agy-prism-ui/releases/latest) and extract it.
   - **For developers**: `git clone` this repository.

   | Action | Windows | macOS / Linux |
   |---|---|---|
   | Install | `install.bat` | `sh install.sh` |
   | Manual Update *(only for manual / Git updates)* | `update.bat` *(extract new release or pull first)* | `sh update.sh` *(extract new release or pull first)* |
   | Uninstall | `uninstall.bat` | `sh uninstall.sh` |

   Install and update sync the plugin to `~/.gemini/config/plugins/agy-prism-ui` (`%USERPROFILE%\.gemini\config\plugins\agy-prism-ui` on Windows). Uninstall removes the plugin directory.
2. Enable **Agy Prism UI** in Antigravity's **Plugins** panel.
3. Open **… → Plugins → Agy Prism UI** from the conversation header.

> **Everyday updates (built-in hot updater recommended)**: Once installed, future upgrades do not require re-downloading archives or re-running scripts — click **Updates** in the Insights top bar for a one-click hot update, after which the plugin restarts and reconnects the sidebar automatically.

### Enable the Debugging Port (UI Injection & Prism Lens)

**Optical UI, Insights, Overview Telemetry, and Prism Lens** attach to Antigravity through its local remote debugging port (CDP). Antigravity does not enable this port by default; without it, only the **Sidebar Statistics** pane is available and the sidebar shows a notice at the top. To enable it:

- **Windows installer prompt**: When running `install.bat` or `update.bat`, press Enter if prompted to add the debugging flag to your Antigravity shortcuts.
- **Windows one-step script**: Run the command below from the repository root to add `--remote-debugging-port=0` to Antigravity shortcuts on your desktop, Start menu, and taskbar (pass `-Undo` to revert):

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\enable-cdp.ps1
  ```
- **Manual setup**: On Windows, append ` --remote-debugging-port=0` to the shortcut's **Properties → Target**; on macOS, launch with `open -a Antigravity --args --remote-debugging-port=0`; on Linux, launch with `antigravity --remote-debugging-port=0` (or append `--remote-debugging-port=0` to the `Exec=` line in your `.desktop` entry).
- **Connect to WSL on Windows Antigravity**: Install Linux **Node.js 24+** inside your WSL distribution and run `sh install.sh` there (Windows `node.exe` cannot run the WSL sidecar; subsequent Windows updates can optionally pass `update.bat -SyncWsl` to sync already-installed running WSL distros), enable `--remote-debugging-port=0` on Windows Antigravity, and set `networkingMode=mirrored` under `[wsl2]` in `%USERPROFILE%\.wslconfig` (run `wsl --shutdown` to apply) for full Prism Lens, Optical UI, and bidirectional Windows ↔ WSL cross-boundary Insights heatmap support.

> **Security note**: This port listens only on localhost (`127.0.0.1`) and is not exposed to the network. While open, other local programs on your computer can also inspect or control Antigravity windows through it.

### Privacy & Local-Only Operation

- **Local read-only SQLite parsing**: Reads Antigravity's local state database in read-only mode to compute context, quota, and Insights heatmap stats without mutating conversation data.
- **Zero telemetry upload**: Never collects or transmits conversations, prompts, code, or usage metrics to any third-party server.
- **Minimal network requests**: Network traffic occurs only when manually checking/applying updates or during optional `09:00` / `19:00` auto-checks, strictly targeting official GitHub Releases endpoints (`api.github.com`, `github.com`, and GitHub release asset hosts) with mandatory SHA-256 verification before applying updates.

### Troubleshooting

- **UI changes or Prism Lens still don't appear**: **Quit Antigravity completely** and relaunch it from an updated shortcut. Launches that bypass the shortcut will not carry the flag (for example: opening an `antigravity://` link or Explorer's "Open with Antigravity" when no window is running, self-restarts after an Antigravity auto-update, or an installer recreating shortcuts — re-run `enable-cdp.ps1` in that case).
- **Moved Antigravity on Windows**: Launch Antigravity once from its new location, then run `update.bat` so the plugin records the new path (no separate Node installation required). If the plugin still fails to start, quit Antigravity completely and reopen it.

## Metric definitions

- **Generation speed** = total output ÷ (TTFT + streaming time). It includes the wait for the first token.
- **Last request** covers only the most recent model request, not the whole turn; missing values show `—`.
- **Turn metrics** start at your latest message; elapsed time includes queueing, waiting and tool execution.
- **Cache expiry alerts are only a guide**: cache status is estimated locally per model from read-only 30-day history (with family Beta prior + weighted PAVA smoothing, falling back to 3m / 4m when unavailable); actual cache hits depend on the server.

<details>
<summary>Details</summary>

**Last request**

- The speed's numerator is total output: response (including tool-call instructions) plus thinking. Incomplete or zero timings produce no speed.
- TTFT and streaming time come from Antigravity's records, and request duration is their sum, excluding tool execution. TTFT's timer start and first-token boundary are unverified, so it is not a prefill-only measurement.

**Turn metrics**

- Starts at the latest sent user message, including queueing; each new message resets the totals.
- Elapsed time uses wall-clock boundaries, including waits and tools. It advances locally while running and freezes at a known end; if a cancellation has no clear timestamp it shows unknown.
- Requests include recorded retries, excluding pure preflight and injected responses; unrecorded backend calls are not guaranteed to be covered.

</details>

## Development tests

Run the Node tests from the repository root. Playwright is not required:

```sh
node --test "test/*.test.mjs"
```

Browser regression tests are optional. With Playwright and Chromium installed, run `node test/browser-regressions.mjs` separately. For architecture notes and runtime invariants, see [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md).

## Modification, Forking & Redistribution

### Local Editing & Hot-Reload Guide

- **Source layout**: Core logic lives under `agy-prism-ui/sidecars/agy_prism_ui/` (zero-dependency pure Node.js 24+ ESM). After making edits, run `node --test "test/*.test.mjs"` in the repository root, then run `.\install.bat` (or `./install.sh` on macOS/Linux) to sync to the local plugin directory; the running sidecar automatically hot-reloads within ~2–3 seconds.
- **Serialization invariants**: Factory functions in `ui.mjs`, `optical_theme.mjs`, `overview_ui.mjs`, and `heatmap_ui.mjs` are serialized via `.toString()` into the Electron renderer. Keep all helpers strictly self-contained inside each factory (no module-scope references) and bump both its `version` property and `get*Script()` guard when modified. See [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md) for the full architecture overview and runtime invariants.
- **Non-invasive extension path**: If you prefer extending the UI without modifying core source files directly, switch to the **`dev` release channel (`v2.x.x-dev`)** via the Insights **Update** popover to unlock the runtime extension bus (`globalThis.__agyPrismExt`) and custom CSS/override controls.

### Redistribution & Derivative Licensing (GNU GPL-3.0)

- **Explicit authorization**: This project is licensed under **[GNU GPL-3.0](./LICENSE)**. Provided you comply with the license terms, you are explicitly permitted—**without needing additional permission**—to copy, modify, fork, use personally or commercially, and redistribute modified or packaged derivative versions.
- **Conditions for redistribution**:
  1. **Copyleft (Same License)**: Any derivative work, modified version, or redistributed bundle containing code from this project must be licensed as a whole under **GNU GPL-3.0**, with complete corresponding source code made available to recipients.
  2. **Preserve Notices & Attributions**: Do not remove or alter [LICENSE](./LICENSE), [NOTICE](./NOTICE), or [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md). You must retain all upstream notices (including the MIT copyright for `Lumidarin/agy-capsule`) as well as attribution to **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)).
  3. **Document Changes & Avoid Endorsement Misuse**: Prominently state what you changed relative to this repository, and do not imply official status or endorsement by this project or any upstream author. If distributing an independent fork, update `name` / `displayName` in `agy-prism-ui/plugin.json` and `DEFAULT_REPO` in `updater.mjs` so your builds do not collide with this repository's update channels.
  4. **No Warranty**: Provided "AS IS" without warranty of any kind; redistributors assume responsibility for their own modifications and releases.

## Contributing

Issues and pull requests are welcome. See the [contribution guide](./CONTRIBUTING.md#english).

## Notices & Credits

1. **Provenance & Non-Originality Notice (`IMMO-CHIRON`)**: `Agy Prism UI` is an **AI-assisted derivative modification** maintained by **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)). It is not an original codebase written from scratch, and is neither affiliated with nor endorsed by any upstream author.
2. **Primary Upstream Codebase — [@Lumidarin](https://github.com/Lumidarin) ([agy-capsule](https://github.com/Lumidarin/agy-capsule), MIT License)**: The sidecar server, SQLite/protobuf conversation reader, CDP composer-footer injector, quota/cache monitors, settings/reload infrastructure, and install scripts are directly built upon and modified from `agy-capsule`. Per MIT terms, the original copyright (`Copyright (c) 2026 Lumidarin`) and license text are preserved in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md), alongside credits carried from upstream:
   - **Inspired by @z21100644 ([PR #1](https://github.com/Lumidarin/agy-capsule/pull/1))**: Multilingual support, panel visuals, click-to-pin, generation speed/effects, cache & quota tooltips, overload alerts, error classification, and engineering architecture.
   - **Inspired by @Krwaby123 ([PR #2](https://github.com/Lumidarin/agy-capsule/pull/2))**: Quota column alignment and page-translation overflow prevention.
3. **Optical UI Design Inspiration — [@RMvdesi](https://github.com/RMvdesi) ([obsidian-prism](https://github.com/RMvdesi/obsidian-prism), GPL-3.0-only)**: Palettes, smoked-glass surfaces, Gemini prism halo marquee, ink-fade motion, and foldable code blocks were clean-room implemented in [optical_theme.mjs](./agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs) inspired by Obsidian Prism.
4. **Insights Heatmap Inspiration — [@rayeesoft](https://github.com/rayeesoft) ([context-lens](https://github.com/rayeesoft/context-lens), MIT License)**: The 52-week token activity heatmap and usage breakdown design were clean-room implemented in [heatmap.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs) and [heatmap_ui.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs) inspired by Context Lens.
5. **AI Assistance & Code Review**:
   - **Google Antigravity (Gemini)**: Assisted with core modifications, clean-room implementation of Optical UI, Insights, and Overview Telemetry, testing, and repository tooling.
   - **OpenAI Codex / ChatGPT**: Provided independent code review for redundancy, race conditions, and edge-case robustness.
   - **MiniMax**: Provided static second-opinion code review for CSS stacking/layout details, lifecycle cleanup, and edge-case logic.

## License

[GNU GPL-3.0](./LICENSE) — `Copyright (C) 2026 IMMO-CHIRON`

This derivative work as a whole is licensed under the **GNU General Public License v3.0 (GPL-3.0)**, incorporating modified MIT-licensed source code from `Lumidarin/agy-capsule`. Full upstream notices and license texts are preserved in [NOTICE](./NOTICE) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
