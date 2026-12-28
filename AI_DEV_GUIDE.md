# Agy Prism UI — Developer & Architecture Guide (`AI_DEV_GUIDE.md`)

> Architecture overview, runtime invariants, and development workflow for contributors modifying or extending **Agy Prism UI (`agy-prism-ui`)**.

---

## 1. Architecture & Runtime Overview

Zero third-party dependencies (`node_modules` free). Pure Node.js ESM targeting **Node 24+** (`node:sqlite`, `node:test`, `node:crypto`, `node:zlib`).

```text
agy-prism-ui/
├── plugin.json                              # Plugin manifest & current version
└── sidecars/agy_prism_ui/
    ├── sidecar.json                         # Sidecar entrypoint & restart_policy: "always"
    ├── server.mjs                           # HTTP pages/APIs, Dev Console endpoints, SQLite telemetry & LS quota
    ├── views/                               # Sidebar HTML/CSS views & standalone Insights page (sidebar_view, sidebar_styles, heatmap_page)
    ├── deck_injector.mjs                    # Pure-Node CDP runtime bundler & public deck entrypoint
    ├── deck/                                # Modular deck submodules (constants, lens_styles, subagent_pane, view_model, page_mount, runtime, ownership, transport)
    ├── host_selectors.mjs                   # Centralized Antigravity Desktop host DOM selector registry
    ├── optical_theme.mjs                    # Optical UI assembler (composes optical/: palettes, styles, halo, stream_code)
    ├── overview_ui.mjs                      # Right-hand Overview -> Telemetry drawer (Shadow DOM + __agyPrismExt slots)
    ├── subagents.mjs                        # Subagent metadata decoder, 3-level tree & LRU DB cache
    ├── heatmap.mjs                          # Read-only SQLite aggregator, time-effective pricing & disk cache
    ├── heatmap_ui.mjs                       # Insights renderer assembler (composes heatmap_ui/: themes_i18n, helpers, styles, day_popover, full_view, home_card)
    ├── quota_poller.mjs                     # 4-tier adaptive quota poller (.db/-wal watch, shared deadline)
    ├── updater.mjs                          # 3-channel GitHub Releases checker, ESM import-graph validator & transactional hot-updater
    ├── extensions.mjs                       # Dev channel runtime extension bus (globalThis.__agyPrismExt, v3)
    ├── dev_config.mjs                       # Dev custom config, CSS sanitizer & AI prompt generator
    ├── dev_console.mjs                      # 3-tab Dev Console UI, file-backed extension manager & diagnostics
    ├── ui.mjs                               # Presentation assembler (composes ui/: locales, core, history_view, models_subagents_view, tooltips)
    ├── settings.mjs                         # Atomic settings store (~/.gemini/config/agy-prism-ui/settings.json)
    ├── model_routing.mjs                    # Orchestrator Plan/Execute/Direct routing & element codename parser
    ├── history.mjs / metrics.mjs / turn_metrics.mjs / turn_ui.mjs / errors.mjs
    ├── host_bridge.mjs                      # Async /_sidecar/* wrapper & EPIPE guard
    ├── wsl_env.mjs                          # WSL detection, Windows CDP fallback, live-distro discovery & snapshot SQLite
    ├── sqlite_cache.mjs                     # Read-only .db + -wal joint stat cache
    ├── debug.mjs                            # Opt-in AGY_PRISM_DEBUG logger & bounded error counters
    └── reload.mjs                           # Recursive self-reload watcher (depth <= 5, .update-in-progress aware)
```

---

## 2. Runtime Invariants

1. **Browser-Serialized Functions (`toString()`)**:
   - `getPresentationScript()`, `getOpticalThemeScript()`, `getOverviewRendererScript()`, and `getHeatmapRendererScript()` serialize factory functions via `.toString()` into the Electron renderer.
   - Keep all helpers strictly inside each factory body (`createPresentation`, `createOpticalThemeEngine`, `createOverviewRenderer`, `createHeatmapRenderer`) without module-scope imports or variables.
   - Serialized version guards (`HOST_SELECTORS_VERSION`, `PRESENTATION_VERSION`, `OPTICAL_THEME_VERSION`, `OVERVIEW_UI_VERSION`, `HEATMAP_UI_VERSION`, `DECK_DOM_VERSION`, `UI_VERSION`) are derived automatically as 12-char SHA-256 content hashes via `node:crypto` and checked with strict `!==` (no manual integer bumping).
2. **Shadow DOM, Performance & Host Lifecycle**:
   - All injected panels (`#agy-prism-host`, `#agy-prism-subagent-host`, `#agy-heatmap-home-host`, `#agy-heatmap-page-host`, `#agy-overview-telemetry-host`) use Shadow DOM (`mode: 'open'`).
   - Always detach `document`/`window` listeners and observers when `host.isConnected === false` or `dispose()` runs, and pause animations/observers on `visibilitychange` when hidden.
   - Keep idle polling at **zero light-DOM mutations** (guard attribute/style writes and cache layout signatures). Patch volatile running fields (elapsed time, live TPS) in-place rather than replacing `innerHTML` so click targets are not swallowed.
   - Coalesce `pointermove` tracking to `requestAnimationFrame` and keep prism halo rotation GPU-composited (`transform`, no `@property` conic-gradient software repaints).
   - `Overview → Telemetry` must keep `contain: inline-size` and respect Antigravity's native `320px` overview panel width (unless overridden via `dev_config.mjs` `overviewWidthPx`).
3. **Subagent Telemetry & Sidecar HTTP APIs**:
   - Core Sidecar routes in `server.mjs`: `GET /api/context`, `GET /api/heatmap`, `GET/POST /api/settings`, `POST /api/navigate` (window-isolated parent/subagent switching), `GET /api/update/status`, `POST /api/update/check`, and `POST /api/update/apply`.
   - `subagents.mjs` bounds recursive trees to depth 3 with cycle guards, 128-entry true-LRU child DB summary caching, and short-window tree memoization so 2Hz polling does not block the event loop.
   - Main and side-pane subagent composers mount independent hosts (`#agy-prism-host` vs. `#agy-prism-subagent-host`); subagent sessions hide redundant quota pills, and standalone main sessions omit the **Subagents** section entirely.
4. **Telemetry, Pricing & Context Threshold Rules**:
   - All Antigravity `.db` reads are strictly read-only and keyed on joint `.db` + `-wal` stat fingerprints (`sqlite_cache.mjs`).
   - `compactionThresholdTokens` (e.g. `512K`) marks the auto-compaction threshold rather than model max context: render the red vertical bar marker at that ratio and trigger overload tones at `80%` (yellow) / `95%` (red).
   - `heatmap.mjs` historical API pricing must anchor on request `step` timestamps (never mutable file `mtimeMs`); bump `HEATMAP_DISK_CACHE_VERSION` whenever cached schema or pricing logic changes, and keep `/api/heatmap` and warmup paths on time-sliced `getSnapshotAsync()`.
   - Cross-boundary WSL aggregation (`wsl_env.mjs` + `heatmap.mjs`) revalidates `wsl.exe --list --running --quiet` before probing each distro to avoid waking stopped WSL VMs, retains offline/erroring distro entries from the `v3` disk cache, and uses async pre/post-stamped temp snapshots for Windows `\\wsl.localhost` SQLite reads.
5. **Settings & Test Sync (`test/display-settings.test.mjs`)**:
   - Every key in `settings.mjs` (`DEFAULT_SETTINGS` / `choices`) must have a matching control in `server.mjs` (`UI_HTML` `#sidebar-settings`), and every `data-i18n` key must exist identically in all dictionaries (`en`, `zh-CN`, `zh-TW`, `ja`) in `ui.mjs`.
   - `settings.mjs` tracks `lastRaw` to avoid same-byte cache races on Windows.
   - Update `test/display-settings.test.mjs` if the number of `.setting-help-dot` spans in `#sidebar-settings` changes (currently asserts exact count `3`).
6. **Release Channels (`updater.mjs`)**:
   - `stable`: GitHub Release with `prerelease: false` & tag `vX.Y.Z` (published as `Latest`).
   - `preview`: GitHub Release with `prerelease: true` & tag `vX.Y.Z-pre` / `-beta.N` / `-rc.N`, and automatically tracks newer `stable` releases when no prerelease is published.
   - `dev`: GitHub Release with `prerelease: true` & tag `vX.Y.Z-dev` / `-dev.N` (built from the `develop` branch).
   - Update checks use `ETag` (`304`), persisted `apiRateLimitUntil` cooldowns, rate-limit-free `releases.atom` fallback, and mandatory SHA-256 verification before atomic swap.
7. **Dev Extension Bus (`extensions.mjs`, `globalThis.__agyPrismExt`, `version: 2`) & Dev Console (`dev_console.mjs`, `dev_config.mjs`)**:
   - `registerLens(id, { render(data, ctx), order, position })`: add a custom pill inside the composer footer strip (`position`: `'start' | 'end'`).
   - `registerOverviewSection(id, { title, render(data, ctx), order })`: append a custom section card inside `Overview -> Telemetry` (`#ov-ext-root`).
   - `registerHeatmapTheme(id, { label, light: [6 hexes], dark: [6 hexes], ... })`: register a dynamic Insights heatmap palette.
   - `registerStyle(id, cssText)`: inject managed `<style data-agy-ext-style="...">` cleaned up on `unregister(id)` / `dispose()`.
   - `onSnapshot(fn)` / `onHeatmap(fn)`: subscribe to live telemetry/heatmap updates (returns unsubscribe callback).
   - `runUserExtensions(payload)` / `getReport()` / `unregister(id)` / `list()` / `dispose()`.
   - Persistent user extensions: drop `*.js` / `*.mjs` scripts in `~/.gemini/config/agy-prism-ui/extensions/` (up to 20 files, 64 KB each); Sidecar executes enabled scripts with `ext`/`api` scoped lifecycle tracking via CDP.
   - Dev Sidecar endpoints (`POST` requires `X-Sidecar-Token` header or `token` query): `GET/POST /api/dev/config` (`overviewWidthPx` `0` or `320..520`, `uiFontScale` `0.85..1.25`, `customCssEnabled`, `insightsDefaultExpanded`, `enableUserExtensions`, `disabledExtensions`), `GET/POST /api/dev/custom-css`, `GET /api/dev/prompt` (`?includeSchema=1`), `GET /api/dev/diagnostics`, `POST /api/dev/reinject`, `POST /api/dev/clear-cache`, `POST /api/dev/restart`, `GET /api/dev/extensions`, `POST /api/dev/extensions/toggle`, `POST /api/dev/extensions/sample`, `POST /api/dev/extensions/reload`.
8. **Component Naming & Legacy Compatibility**:
   - Composer-footer telemetry controls are named **`Prism Lens`** (`zh-CN`: `底栏透镜` / `Prism Lens`; `zh-TW`: `底欄透鏡` / `Prism Lens`; `en`: `Prism Lens` / `Lens`; `ja`: `Prism Lens` / `レンズ`).
   - Retain `Lumidarin/agy-capsule` in upstream provenance/license notices (`NOTICE`, `THIRD_PARTY_NOTICES.md`, README Credits) and keep legacy migration/cleanup keys (`agy-capsule`, `__agyCapsule*`, `agyCapsule.hmCacheV1`, `AGY_CAPSULE_PLUGINS_DIR`) intact in code for backward compatibility.

---

## 3. Common Development Commands

```powershell
# Run full Node test suite (must stay 0 failures)
node --test "test/*.test.mjs"

# Syntax check & whitespace check
node --check agy-prism-ui/sidecars/agy_prism_ui/server.mjs
git diff --check

# Sync local edits into ~/.gemini/config/plugins/agy-prism-ui (auto hot-reloads Antigravity)
.\install.bat          # Windows
# sh install.sh        # macOS / Linux

# Check live Antigravity host DOM selector matches via CDP
node scripts/check-host-selectors.mjs

# Optional Playwright browser regressions (requires Playwright + Chromium)
node test/browser-regressions.mjs
```
