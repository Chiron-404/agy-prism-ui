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
    ├── server.mjs                           # HTTP APIs, SQLite protobuf telemetry, LS quota
    ├── views/                               # Standalone HTML/CSS view builders (sidebar_view, sidebar_styles, heatmap_page)
    ├── deck_injector.mjs                    # Pure-Node CDP runtime assembler & public barrel
    ├── deck/                                # Modular deck submodules (constants, lens_styles, subagent_pane, view_model, page_mount, runtime, ownership, transport)
    ├── host_selectors.mjs                   # Centralized Antigravity Desktop host DOM selector registry
    ├── optical_theme.mjs                    # Pure-Node Optical UI assembler & MutationObserver lifecycle
    ├── optical/                             # Optical submodules (palettes, styles, halo, stream_code)
    ├── overview_ui.mjs                      # Right-hand Overview -> Telemetry drawer (Shadow DOM)
    ├── subagents.mjs                        # Subagent metadata decoder, 3-level tree & LRU DB cache
    ├── heatmap.mjs                          # Read-only SQLite aggregator, time-effective pricing & disk cache
    ├── heatmap_ui.mjs                       # Pure-Node Insights UI assembler
    ├── heatmap_ui/                          # Insights submodules (themes_i18n, helpers, styles, day_popover, full_view, home_card)
    ├── quota_poller.mjs                     # 4-tier adaptive quota poller (.db/-wal watch, shared deadline)
    ├── updater.mjs                          # 3-channel GitHub Releases checker & transactional hot-updater
    ├── ui.mjs                               # Pure-Node shared presentation assembler
    ├── ui/                                  # Presentation submodules (locales, core, history_view, models_subagents_view, tooltips)
    ├── settings.mjs                         # Atomic settings store (~/.gemini/config/agy-prism-ui/settings.json)
    ├── model_routing.mjs                    # Orchestrator Plan/Execute/Direct routing & element codename parser
    ├── history.mjs / metrics.mjs / turn_metrics.mjs / turn_ui.mjs / errors.mjs
    ├── host_bridge.mjs                      # Async /_sidecar/* wrapper & EPIPE guard
    ├── wsl_env.mjs                          # WSL detection, Windows CDP fallback, live-distro discovery & snapshot SQLite
    ├── sqlite_cache.mjs                     # Read-only .db + -wal joint stat cache
    ├── debug.mjs                            # Opt-in AGY_PRISM_DEBUG logger & bounded error counters
    └── reload.mjs                           # Recursive self-reload watcher (.update-in-progress aware)
```

---

## 2. Runtime Invariants

1. **Modular Pure-Node Assembly & Browser-Serialized Functions (`toString()`)**:
   - `ui.mjs`, `optical_theme.mjs`, `heatmap_ui.mjs`, and `deck_injector.mjs` compose modular `.mjs` submodules (`ui/`, `optical/`, `heatmap_ui/`, `deck/`) for direct ESM execution in Node while assembling self-contained zero-import browser scripts (`getPresentationScript()`, `getOpticalThemeScript()`, `getHeatmapRendererScript()`, `buildRuntimeBundle()`) for Electron CDP injection.
   - Keep serialized submodule factories self-contained (pass data/dependencies explicitly via factory parameters or assembled IIFE scope, with zero browser-side imports).
   - Serialized version guards (`HOST_SELECTORS_VERSION`, `PRESENTATION_VERSION`, `OPTICAL_THEME_VERSION`, `OVERVIEW_UI_VERSION`, `HEATMAP_UI_VERSION`, `DECK_DOM_VERSION`, `UI_VERSION`) are derived automatically as 12-char SHA-256 content hashes over the full assembled bundle/template via `node:crypto` and checked with strict `!==` (no manual integer bumping).
   - `reload.mjs` recursively watches nested submodule directories (up to depth 5) while honoring `.update-in-progress`.
2. **Shadow DOM, Modern Native CSS (`@layer` / `@container` / `light-dark()`), Performance & Host Lifecycle**:
   - All injected panels (`#agy-prism-host`, `#agy-prism-subagent-host`, `#agy-heatmap-home-host`, `#agy-heatmap-page-host`, `#agy-overview-telemetry-host`) use Shadow DOM (`mode: 'open'`) with CSS Cascade Layers (`@layer`), Container Queries (`@container`), and `light-dark()` to keep cascade order predictable without unnecessary `!important`.
   - Host light-DOM overrides in `optical/styles.mjs` keep `!important` where Antigravity's unlayered host styles compete, while plugin-owned optical rules (`.agy-opt-prism-*`, `.agy-opt-fold-*`, `::highlight`, sticky headers) live cleanly inside `@layer agy-optical-own`.
   - Always detach `document`/`window` listeners and observers when `host.isConnected === false` or `dispose()` runs, and pause animations/observers on `visibilitychange` when hidden.
   - Keep idle polling at **zero light-DOM mutations** (guard attribute/style writes and cache layout signatures). Patch volatile running fields (elapsed time, live TPS) in-place rather than replacing `innerHTML` so click targets are not swallowed.
   - Coalesce `pointermove` tracking to `requestAnimationFrame` and keep prism halo rotation GPU-composited (`transform`, no `@property` conic-gradient software repaints).
   - `Overview → Telemetry` must keep `contain: inline-size` and respect Antigravity's native `320px` overview panel width.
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
   - `settings.mjs` tracks `lastRaw` to avoid same-byte cache races on Windows. On `main`, `#sidebar-settings` remains hidden while `settings.mjs`, `server.mjs`, `ui.mjs`, and `test/display-settings.test.mjs` stay synchronized.
   - Update `test/display-settings.test.mjs` if the number of `.setting-help-dot` spans in `#sidebar-settings` changes (currently asserts exact count `3`).
6. **Release Channels (`updater.mjs`)**:
   - `stable`: GitHub Release with `prerelease: false` & tag `vX.Y.Z` (published as `Latest`).
   - `preview`: GitHub Release with `prerelease: true` & tag `vX.Y.Z-pre` / `-beta.N` / `-rc.N`, and automatically tracks newer `stable` releases when no prerelease is published.
   - `dev`: GitHub Release with `prerelease: true` & tag `vX.Y.Z-dev` / `-dev.N` (built from the `develop` branch).
   - Update checks use `ETag` (`304`), persisted `apiRateLimitUntil` cooldowns, rate-limit-free `releases.atom` fallback, and mandatory SHA-256 verification before atomic swap.
7. **Component Naming & Legacy Compatibility**:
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
