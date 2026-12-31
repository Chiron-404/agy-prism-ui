# Agy Prism UI (`agy-prism-ui` · Preview)

<p align="left">
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases"><img src="https://img.shields.io/badge/Channel-Preview-d97706?style=flat-square" alt="Channel: Preview" /></a>
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases/latest"><img src="https://img.shields.io/github/v/release/Chiron-404/agy-prism-ui?style=flat-square&color=2563eb&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/UI%20Languages-%E7%AE%80%E4%B8%AD%20%C2%B7%20%E7%B9%81%E4%B8%AD%20%C2%B7%20EN%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E-6366f1?style=flat-square" alt="UI Languages: Simplified Chinese, Traditional Chinese, English, Japanese" />
  <a href="https://github.com/Chiron-404/agy-prism-ui/actions/workflows/test.yml?query=branch%3Apreview"><img src="https://img.shields.io/github/actions/workflow/status/Chiron-404/agy-prism-ui/test.yml?branch=preview&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0f172a?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

[简体中文](./README.md) | **繁體中文** | [English](./README.en.md) | [日本語](./README.ja.md) | [更新日誌](./CHANGELOG.md)

> [!IMPORTANT]
> **目前所在分支：預覽版通道（`preview` · `v3.0.0-pre4`）**
> 本分支用於搶先體驗並驗證即將合入正式版的最新介面功能與多語言最佳化（預設更新通道為 `preview`）。
> - 切換至穩定發行版：**[`main`（正式版 `stable`）](https://github.com/Chiron-404/agy-prism-ui/tree/main)**
> - 探索擴充介面與高度自訂版：**[`develop`（開發版 `dev`）](https://github.com/Chiron-404/agy-prism-ui/tree/develop)**
> - 已安裝外掛使用者可直接於 Antigravity 的 **Insights → 更新** 浮窗內一鍵切換三條更新通道。

> [!NOTE]
> **來源與聲明（IMMO-CHIRON · GPL-3.0）**：本專案由 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 借助 AI 輔助二次開發，非從零原創，亦非任何原專案官方版本。核心底座基於 [agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT），視覺與熱力圖靈感參考 [obsidian-prism](https://github.com/RMvdesi/obsidian-prism)（GPL-3.0）與 [context-lens](https://github.com/rayeesoft/context-lens)（MIT）；整體遵循 **[GNU GPL-3.0](./LICENSE)** 發布，完整溯源與版權詳見文末 [聲明與致謝](#聲明與致謝)、[NOTICE](./NOTICE) 與 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

為 Antigravity 桌面端提供 **Optical UI（白晝／午夜光學配色、通透玻璃質感、GPU 合成 Gemini 稜鏡流光與串流漸現動效）**、**Insights（首頁近 14 天活動條、52 週熱力圖與依時代校準的用量費用統計）**、**Overview 工作階段遙測與子代理總覽面板** 以及 **Prism Lens（主工作階段與子代理輸入框底欄即時遙測透鏡）**（上下文佔用、模型路由分工、子代理真實模型檔位、多模型配額、快取狀態與生成速度）。懸停透鏡即可檢視面板詳情，點擊上下文透鏡可釘選浮窗並透過右上角展開按鈕直達右側 Overview Telemetry 面板。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light-zh.png" />
    <img src="./docs/assets/hero-light-zh.png" alt="Agy Prism UI 全景預覽（Optical UI、Prism Lens 底欄透鏡與 Overview Telemetry 面板）" width="100%" />
  </picture>
  <br />
  <sub>隨系統自動適配深淺色模式（Dark <code>Noir</code> / Light <code>Frost</code>）：Optical UI 對話區、Prism Lens 底欄透鏡與右側 Overview Telemetry 抽屜。</sub>
</p>

## 核心特性

- **Optical UI**：淺色（`Frost` 白晝 / `Ivory` 晨光）與深色（`Noir` 午夜 / `Graphite` 暮色）光學配色、通透玻璃質感、GPU 合成 Gemini 稜鏡流光（含獨立隔離的 `Queued Messages` 排隊卡片流光與背景 `0fps` 休眠）、串流輸出漸現動效與零回流長程式碼區塊摺疊／吸頂工具列。
- **Insights 活動熱力圖**：首頁緊湊 14 天 / 84 天活動條、原生 `Plugins` 殼層對齊的 52 週熱力圖面板（含 6 套調色盤、依請求時間戳與模型版本校準的歷史 API 估算費用、持久化磁碟快取極速冷啟）與工作階段清單懸停用量預覽。
- **Overview 工作階段遙測（`Overview → Telemetry`）**：點擊上下文／速度透鏡浮窗右上角展開圖示直達右側 Overview 面板的緊湊 `Telemetry` 抽屜（鎖定原生 `320px` 寬度），內含模型路由分工、衍生**子代理總覽**、上下文／快取明細、自動壓縮線與速度趨勢圖，以及可點擊展開／摺疊的「輪次歷史」與「請求歷史」。
- **子代理模型可見性與獨立 Prism Lens**：於右側子代理分欄與 `Full View` 全螢幕工作階段中自動掛載獨立的子代理底欄透鏡，即時顯示**真實解析模型與思考檔位**（如 `flash → Hydrogen · High`）、角色／類型、子代理自身上下文與速度並一鍵返回父工作階段（自動隱藏冗餘額度透鏡）；主工作階段 Overview 與側欄統計依需求展示 `invoke_subagent` 與摺疊分組的 `run_workflow` 子代理樹（最深 3 層），支援展開完整遙測明細與一鍵跳轉。
- **Prism Lens（底欄遙測透鏡）**：由模型路由（Step Model）、上下文與速度、額度、報錯四類透鏡組成；模型路由透鏡即時顯示精簡模型代號（`Helium` / `Neon` / `Hydrogen` / `Carbon` 等）、思考強度檔位（`Low` / `Medium` / `High` / `XHigh` / `auto`）、單步思考 token 與 Orchestrator 的 `Plan` / `Execute` / `Direct` 路由佔比。
- **四語本地化與三通道熱更新**：完整支援 **简体中文 / 繁體中文 / English / 日本語**，可在 Insights 頂部「外觀」浮窗內即時切換語言；內建 **正式版 (`stable`) / 預覽版 (`preview`) / 開發版 (`dev`)** 三通道自動與一鍵熱更新。

## 外觀、多語言與熱更新

- **外觀與四語言切換入口**：點擊 Insights 頂欄右側的 **「外觀」** 按鈕，即可在不重啟的前提下即時調整介面外觀：
  - **語言（`語言`）**：在 `简中` / `繁中` / `EN` / `日本語` 間即時切換，同步重新整理 Prism Lens、Overview Telemetry、Insights 熱力圖看板、首頁活動條與程式碼區塊摺疊按鈕。
  - **光學配色**：支援獨立選擇淺色配色（`白晝 Frost` / `晨光 Ivory` / `原生 Native`）與深色配色（`午夜 Noir` / `暮色 Graphite` / `原生 Native`）。
  - **視覺與動效開關**：依需求切換 `稜鏡流光`、`玻璃質感`、`漸現動效` 與 `程式碼摺疊`，並可透過 `還原原生` 一鍵恢復預設視覺。
- **三通道內建熱更新**：點擊 Insights 頂欄的 **「更新」** 按鈕，可切換發行通道、開啟或關閉 **每日 `09:00` / `19:00` 自動檢查**，並一鍵原地熱更新（更新檔經 SHA-256 校驗，檢查採用 `ETag` `304` 快取與無限流限制的 `releases.atom` 自動回退）。

<div align="center">

| 四套光學配色（`Frost` / `Ivory` / `Noir` / `Graphite`） | 外觀與四語言懸浮視窗 |
| :---: | :---: |
| <img src="./docs/assets/optical-palettes-grid.png" alt="Optical UI 四套光學配色對比（Light Frost、Light Ivory、Dark Noir、Dark Graphite）" width="480" /> | <img src="./docs/assets/appearance-popover-zh.png" alt="Insights 頂欄外觀與四語言切換浮窗" width="310" /> |

</div>

<p align="center">
  <img src="./docs/assets/demo-i18n-optical-switch.gif" alt="四語言（簡中 / 繁中 / EN / 日本語）與光學配色即時無重新整理切換示範" width="820" />
  <br />
  <sub>即時切換 <code>簡中 / 繁中 / EN / 日本語</code> 與淺色光學配色（<code>Frost</code> 白晝 / <code>Ivory</code> 晨光），Prism Lens 與 Insights 同步即時生效。</sub>
</p>

| 通道 | 分支 / 版本標籤 | 適用族群與特性 |
|---|---|---|
| `stable` | [`main`](https://github.com/Chiron-404/agy-prism-ui/tree/main) · `v2.x.x` | **預設推薦**：日常使用首選，包含經過驗證的穩定功能與簡潔介面。 |
| `preview` | [`preview`](https://github.com/Chiron-404/agy-prism-ui/tree/preview) · `v2.x.x-pre` | **搶先體驗**：即將併入正式版的新功能預覽；未發布 `-pre` 版本時會自動追蹤並平滑升級至更新的正式版。 |
| `dev` | [`develop`](https://github.com/Chiron-404/agy-prism-ui/tree/develop) · `v2.x.x-dev` | **進階自訂與擴充開發**：額外開放側欄「設定」頁、自訂 CSS／版面覆寫與 `globalThis.__agyPrismExt` 擴充匯流排。 |

## Insights 洞察看板與首頁活動條

純本機唯讀解析歷史工作階段日誌（搭配非阻塞分片掃描與持久化磁碟快取實現重啟秒開），提供涵蓋全年的 52 週洞察看板（總 Token / 快取命中 / 活躍連續天數 / 依請求時間戳與模型版本校準的 API 估算費用拆解、6 套熱力圖調色盤、日曆單日明細與近 14 天 / 月度趨勢）以及嵌入首頁的緊湊 14 天 / 84 天活動條。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/insights-dashboard-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/insights-dashboard-light-zh.png" />
    <img src="./docs/assets/insights-dashboard-light-zh.png" alt="Insights 52 週活動洞察看板與累計總 Token 懸浮拆解明細" width="860" />
  </picture>
</p>

<details>
<summary>檢視 Insights 看板互動動圖（KPI 拆解、單日格子釘選與 6 色熱力圖即時換膚）</summary>

<p align="center">
  <img src="./docs/assets/demo-insights-interactive.gif" alt="Insights 看板互動示範：懸停總用量 KPI、檢視單日詳細用量與切換熱力圖配色" width="860" />
</p>

</details>

<p align="center">
  <img src="./docs/assets/demo-home-card-expand.gif" alt="首頁嵌入式 Insights 活動熱力圖卡片 14 天與 84 天檢視平滑展開收合示範" width="760" />
  <br />
  <sub>首頁活動熱力圖支援一鍵在緊湊 14 天與展開 84 天檢視間平滑切換，並即時顯示單日 Token 與工作階段數提示。</sub>
</p>

<details>
<summary>對比首頁 14 天 / 84 天靜態展開形態</summary>

<p align="center">
  <img src="./docs/assets/insights-home-card-zh.png" alt="首頁活動熱力圖卡片 14 天收合態與 84 天展開態靜態對比" width="760" />
</p>

</details>

## 上下文與速度

顯示上下文佔用百分比、快取命中率與快取狀態（上限依目前工作階段與模型即時讀取）。

- **動態快取過期提醒**：基於純本機唯讀 SQLite 歷史按具體子模型統計近 30 天未壓縮請求間隔的快取存活率（樣本不足時自動回退全量歷史，並結合模型家族先驗平滑與加權單調遞減回歸 PAVA）；預計存活率低於 70%（或到達模型估算警告線）時透鏡圖示變黃，低於 35%（或到達冷卻線）時變紅並同步更新面板 Cache 列，懸浮詳情同時顯示預計存活率與本機樣本數（無本機估算時回退至 3 分鐘變黃 / 4 分鐘變紅）。
- **上下文過載提醒與壓縮線標記**：上下文進度條於自動壓縮線處繪製紅豎線刻度；佔用達到自動壓縮線（未識別壓縮線時依模型上限）80% 時透鏡數字變黃，95% 時變紅，手動 `/compact` 後即時回落重新整理。
- **生成速度與速度動效**：顯示最近一次已完成請求的速度（`tok/s`）；模型生成時呼吸圓點依速度變色（低於 10 tok/s 紅色，10 至低於 25 黃色，25 及以上綠色），結束後保留顏色 15 秒再變灰。
- **上下文明細、最近請求與本輪統計**：將上下文拆分為首輪、讀取、思考、寫入四部分顯示數值與佔比，並顯示最近一次請求耗時（如 `4.5s–8.6s`）及本輪累計指標。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/prism-lens-popovers-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/prism-lens-popovers-light-zh.png" />
    <img src="./docs/assets/prism-lens-popovers-light-zh.png" alt="Prism Lens 底欄透鏡與釘選的上下文／速度毛玻璃懸浮面板" width="760" />
  </picture>
</p>

<p align="center">
  <img src="./docs/assets/demo-prism-lens-flow.gif" alt="Prism Lens 底欄透鏡互動流程：配額懸停、上下文面板釘選與一鍵展開 Overview Telemetry" width="760" />
  <br />
  <sub>懸停 Prism Lens 即刻檢視配額與上下文明細（含紅線自動壓縮刻度），點擊透鏡或右上角展開圖示直達右側 Overview Telemetry 抽屜。</sub>
</p>

## 額度

採用多檔自適應輪詢（閒置 `10s`、單工作階段活躍 `2s`、多工作階段並行 `1.5s`、關鍵狀態變更 `1s` 急刷，不阻塞介面渲染），顯示匹配模型池的 5 小時與每週剩餘額度及重置倒數，自動高光目前所選模型池並隱藏不存在的配額視窗。

**Vertex AI（Google Cloud 按量計費）**：當未回傳方案額度且 Antigravity 確認帳號使用 Cloud 按量計費時，自動隱藏整個額度透鏡。

## 報錯提示

僅在請求失敗時自動彈出報錯透鏡，點擊即可釘選毛玻璃詳情面板（支援選取複製原始報錯），檢視原始診斷資訊與分類說明（額度耗盡、限流 429、斷線、驗證異常、服務繁忙、未知原因）。

<div align="center">

| 429 限流詳情浮窗 | 額度耗盡詳情浮窗 |
| :---: | :---: |
| <img src="./docs/assets/error-lens-429-zh.png" alt="Prism Lens 報錯提示：429 限流釘選毛玻璃詳情面板" width="460" /> | <img src="./docs/assets/error-lens-quota-zh.png" alt="Prism Lens 報錯提示：額度耗盡釘選毛玻璃詳情面板" width="460" /> |

</div>

## 子代理遙測與模型可見性

- **子代理獨立 Prism Lens（右側分欄 & `Full View` 全螢幕）**：自動識別主工作階段與子代理分欄上下文，於子代理底欄獨立顯示真實解析模型、思考強度檔位、自身上下文佔用與生成速度（隱藏冗餘額度透鏡）；懸停或點擊模型透鏡可檢視角色、類型、請求參數→真實模型對照（如 `flash → Hydrogen · High`）並一鍵返回父工作階段。
- **主工作階段「子代理」區塊（Overview & 側欄統計）**：僅在衍生過子代理的工作階段中依需求顯示（一般單一工作階段零侵入），涵蓋 `invoke_subagent` 直出項目、依工作流程摺疊分組的 `run_workflow` 批次與最深 3 層巢狀子代理；點擊項目可展開完整遙測明細（模型／檔位、狀態／耗時、上下文／快取命中、均速／請求數、累計讀寫思考 Token 與報錯）並一鍵跨視窗精準跳轉。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-lens-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-lens-light-zh.png" />
    <img src="./docs/assets/subagent-lens-light-zh.png" alt="子代理獨立 Prism Lens 與釘選的模型浮窗（真實解析模型、思考檔位、請求參數映射與返回父工作階段按鈕）" width="760" />
  </picture>
  <br />
  <sub>子代理工作階段底欄獨立掛載 Prism Lens：顯示真實解析模型（<code>flash → Hydrogen · High</code>）、角色／類型、思考檔位與「返回父工作階段」，並自動隱藏冗餘額度透鏡。</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-overview-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-overview-light-zh.png" />
    <img src="./docs/assets/subagent-overview-light-zh.png" alt="主工作階段 Overview Telemetry 中的子代理區塊（直出子代理明細與 run_workflow 摺疊分組）" width="340" />
  </picture>
  <br />
  <sub>主工作階段 <code>Overview → Telemetry</code> 依需求顯示「子代理」區塊：支援展開單一子代理完整遙測與 <code>run_workflow</code> 分組聚合，一鍵跳轉對應子工作階段。</sub>
</p>

## Overview 工作階段遙測

在不佔用主聊天視野的原生 `320px` 右側 Overview 抽屜中嵌入緊湊 `Telemetry` 面板，直觀呈現單輪與工作階段級遙測指標、衍生子代理樹、上下文波動與速度趨勢圖，以及可展開檢視單次請求與思維鏈明細的「輪次歷史 / 請求歷史」。

<div align="center">

| 靜態遙測抽屜（深淺色自適應） | 互動摺疊與歷史明細展開 |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/overview-telemetry-dark-zh.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/overview-telemetry-light-zh.png" /><img src="./docs/assets/overview-telemetry-light-zh.png" alt="Overview Telemetry 右側抽屜遙測面板（趨勢圖與輪次歷史）" width="340" /></picture> | <img src="./docs/assets/demo-overview-telemetry.gif" alt="Overview Telemetry 抽屜展開摺疊、圖表圖例懸停與輪次/請求歷史明細互動" width="340" /> |

</div>

## 側欄統計

在對話頂部 **… → Plugins → Agy Prism UI** 開啟側欄，可檢視完整的工作階段**統計**檢視。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/sidebar-stats-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/sidebar-stats-light-zh.png" />
    <img src="./docs/assets/sidebar-stats-light-zh.png" alt="Agy Prism UI 側欄完整統計檢視（快取狀態、雙欄配額卡片、波動圖與歷史清單）" width="540" />
  </picture>
</p>

## 安裝

- **環境需求**：支援 **Windows / macOS / Linux** 桌面端 Antigravity。**Windows** 自動複用 Antigravity 內建 Node 執行期（日常使用無需額外安裝 Node）；**macOS / Linux** 或於本機執行測試需 **Node.js 24+**。

1. 取得安裝套件並執行對應腳本：
   - **推薦（一般使用者，無需安裝 Git）**：從 [GitHub Releases](https://github.com/Chiron-404/agy-prism-ui/releases/latest) 下載預先打包的 `agy-prism-ui-v*.zip` 並解壓縮。
   - **開發者方式**：使用 `git clone` 拉取本倉庫。

   | 操作 | Windows | macOS / Linux |
   |---|---|---|
   | 安裝 | `install.bat` | `sh install.sh` |
   | 手動更新（僅手動／Git 更新時使用） | `update.bat`（先解壓新版或拉取程式碼） | `sh update.sh`（先解壓新版或拉取程式碼） |
   | 解除安裝 | `uninstall.bat` | `sh uninstall.sh` |

   安裝／更新會將外掛同步至 `~/.gemini/config/plugins/agy-prism-ui`（Windows 為 `%USERPROFILE%\.gemini\config\plugins\agy-prism-ui`）。解除安裝會刪除該外掛目錄。
2. 在 Antigravity 的 **Plugins** 面板啟用 **Agy Prism UI**。
3. 在對話頂部的 **… → Plugins → Agy Prism UI** 開啟側欄。

> **日常更新（推薦內建熱更新）**：首次安裝完成後，後續升級無需重新下載解壓或手動執行腳本；直接點擊 Insights 頂欄 **「更新」** 按鈕即可一鍵熱更新，完成後外掛會自動重啟並重新連線側欄。

### 啟用除錯連接埠（介面注入與 Prism Lens）

**Optical UI、Insights 活動熱力圖、Overview Telemetry 面板與 Prism Lens（底欄透鏡）** 均透過 Antigravity 的本機除錯連接埠（CDP）注入介面。Antigravity 預設不開啟該連接埠；未開啟時僅「側欄統計」可用，且側欄頂部會提示未啟用。開啟方式：

- **Windows 安裝引導**：執行 `install.bat` 或 `update.bat` 時，若偵測到 Antigravity 捷徑未帶參數，會提示是否自動新增，按 Enter 即可。
- **Windows 一鍵腳本**：如需事後補設，可在倉庫目錄執行以下命令，為桌面、開始功能表與工作列的 Antigravity 捷徑新增 `--remote-debugging-port=0`（加 `-Undo` 可還原）：

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\enable-cdp.ps1
  ```
- **手動設定**：Windows 在 Antigravity 捷徑「內容 → 目標」末尾追加 ` --remote-debugging-port=0`；macOS 使用 `open -a Antigravity --args --remote-debugging-port=0` 啟動；Linux 使用 `antigravity --remote-debugging-port=0` 啟動（或於桌面 `.desktop` 檔的 `Exec=` 列末尾追加該參數）。
- **Windows Antigravity 的 Connect to WSL 模式**：於 WSL 發行版內安裝 **Linux 版 Node.js 24+** 並執行 `sh install.sh`（無法複用 Windows 的 `node.exe`；後續於 Windows 更新時可附帶 `.\update.bat -SyncWsl` 連動同步已安裝且執行中的 WSL 發行版），於 Windows 側為 Antigravity 啟用 `--remote-debugging-port=0`，並在 Windows 的 `%USERPROFILE%\.wslconfig` 的 `[wsl2]` 下設定 `networkingMode=mirrored`（執行 `wsl --shutdown` 後生效），即可在 Connect to WSL 視窗完整使用 Prism Lens、Optical UI 與 Windows ↔ WSL 雙向跨界 Insights 熱力圖。

> **安全說明**：該連接埠僅監聽本機迴環位址（`127.0.0.1`），不會暴露至區域網路或公網；開啟期間，本機其他程式亦可透過它除錯或控制 Antigravity 視窗。

### 隱私與本機唯讀

- **純本機唯讀解析**：以唯讀方式讀取本機 Antigravity 狀態資料庫（SQLite）以統計上下文、額度與 Insights 熱力圖資料，絕不修改任何歷史對話內容。
- **零遙測上傳**：絕不收集、上傳或向任何第三方伺服器傳送對話紀錄、提示詞、程式碼片段或用量統計。
- **最小化網路請求**：僅在您手動檢查／套用更新或啟用可選的 `09:00` / `19:00` 定時檢查時，請求官方 GitHub Releases 介面（`api.github.com`、`github.com` 及 GitHub Release 資源網域），且安裝更新檔前強制校驗 SHA-256。

### 常見問題

- **改完參數後介面仍未生效**：請**完全退出** Antigravity 再從已設定參數的捷徑啟動。以下方式不會攜帶捷徑參數，需重啟或重新執行一次 `enable-cdp.ps1`：無執行中視窗時透過 `antigravity://` 連結或檔案總管右鍵啟動；Antigravity 自動更新後自行重啟；安裝程式重建了捷徑。
- **Windows 移動了 Antigravity 安裝目錄**：先從新位置開啟一次 Antigravity，再執行 `update.bat` 重新記錄啟動路徑（無需額外安裝 Node）；若外掛仍未啟動，完全退出 Antigravity 後重新開啟即可。

## 資料口徑

- **生成速度** = 總輸出 ÷（TTFT + 串流耗時），包含等待首 token 的時間。
- **最近請求**只看最近一次模型請求，不是整輪；缺失的資料顯示 `—`。
- **本輪統計**自你最近一則訊息開始累計，耗時包含排隊、等待與工具執行。
- **快取過期提醒僅供參考**：快取狀態由各子模型近 30 天本機唯讀歷史（結合家族先驗與 PAVA 單調回歸；無本機估算時回退 3 分鐘 / 4 分鐘）統計估算，實際命中情況以伺服器為準。

<details>
<summary>詳細說明</summary>

**最近請求**

- 速度的分子是總輸出，等於回覆（含工具呼叫指令）加思考。計時不全或分母為零時，不計算速度。
- TTFT 與串流耗時皆取自 Antigravity 的記錄，請求耗時為兩者之和，不含工具執行。TTFT 的計時起點與首 token 的判定邊界尚未確認，不能當作純 prefill 耗時。

**本輪統計**

- 自最近一則已傳送的使用者訊息開始，包含排隊時間；新訊息重新累計。
- 耗時以首尾時間相減，包含等待與工具；執行中本機計時，結束後固定，取消且缺少明確時間則顯示未知。
- 請求數包含已記錄的重試，不含純預檢與注入回覆，不保證涵蓋未記錄的後端呼叫。

</details>

## 開發測試

在倉庫根目錄執行 Node 測試，無需安裝 Playwright：

```sh
node --test "test/*.test.mjs"
```

瀏覽器回歸為可選項目。安裝好 Playwright 與 Chromium 後，可單獨執行 `node test/browser-regressions.mjs`。面向開發者的架構規範與執行約束見 [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md)。

## 二次開發、程式碼修改與分發授權

### 本機修改與熱重載引導

- **核心原始碼路徑**：主要邏輯皆位於 `agy-prism-ui/sidecars/agy_prism_ui/`（純 Node.js 24+ ESM、零第三方依賴）。修改程式碼後，先在倉庫根目錄執行 `node --test "test/*.test.mjs"` 確認測試全數通過，再執行 `.\install.bat`（macOS / Linux 執行 `./install.sh`）同步至本機外掛目錄，Sidecar 會在約 `2–3` 秒內自動觸發熱重載。
- **關鍵注入約束**：`ui.mjs`、`optical_theme.mjs`、`overview_ui.mjs`、`heatmap_ui.mjs` 中的工廠函式會透過 `.toString()` 序列化並注入桌面端渲染層，內部禁止引用模組頂層變數或外部 import；改動渲染工廠時請同步遞增其 `version` 回傳值與對應的 `get*Script()` 版本守衛。完整架構說明與開發約束見 [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md)。
- **輕量化擴充方式**：若您希望在不直接修改核心檔案的前提下擴充卡片、底欄透鏡或樣式，可在 Insights 頂欄「更新」浮窗中切換至 **`dev` 通道（`v2.x.x-dev`）**，透過預留的執行期擴充匯流排 `globalThis.__agyPrismExt` 與設定頁中的自訂 CSS／覆寫開關進行擴充。

### 二次修改與二次分發授權（GNU GPL-3.0）

- **明確授權**：本專案整體依據 **[GNU GPL-3.0](./LICENSE)** 條款開源授權。在遵守條款的前提下，您**無需額外徵詢作者許可**，即可自由複製、修改、Fork、用於個人或商業用途，以及打包發布或二次分發您的修改版本。
- **二次分發須遵守以下條件**：
  1. **同條款開源（Copyleft）**：任何包含或基於本專案程式碼的衍生版本、修改版或再分發安裝包，整體必須同樣以 **GNU GPL-3.0** 條款開源發布，並向接收方完整提供對應的可建置原始碼。
  2. **完整保留版權與聲明**：不得刪除或竄改倉庫內的 [LICENSE](./LICENSE)、[NOTICE](./NOTICE) 與 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，須完整保留上游原作者（含 `Lumidarin/agy-capsule` 的 MIT 版權聲明）以及 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 的署名記錄。
  3. **顯著說明改動並區分身分**：請在您的倉庫、文件或 Release 說明中明確標註對原專案所做的修改內容，且不得以本倉庫或任何上游原作者的官方名義進行宣傳、誤導或背書聲明；若作為獨立外掛公開發行，建議同步修改 `agy-prism-ui/plugin.json` 中的 `name` / `displayName` 以及 `updater.mjs` 中的預設更新倉庫 `DEFAULT_REPO`，避免與本專案的更新通道混用衝突。
  4. **依現況提供（無擔保）**：本軟體依「現況（AS IS）」提供，不附帶任何明示或默示擔保；二次分發者須自行承擔其新增改動與發行包的維護及責任。

## 貢獻

歡迎提交 Issue 與 PR，詳見[貢獻指南](./CONTRIBUTING.md#中文)。

## 聲明與致謝

1. **非原創與衍生聲明（IMMO-CHIRON）**：本專案由 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 借助 AI 輔助對上游開源專案進行二次開發與改版，並非獨立原創作品，亦非任何原專案的官方版本。
2. **核心程式碼底座 — [@Lumidarin](https://github.com/Lumidarin) ([agy-capsule](https://github.com/Lumidarin/agy-capsule), MIT License)**：本專案的 Sidecar 伺服器架構、SQLite/protobuf 對話遙測讀取、CDP 底欄注入、配額／快取監測與安裝維護腳本皆直接基於 `agy-capsule` 修改擴展；依 MIT 條款，原版權聲明（`Copyright (c) 2026 Lumidarin`）與授權全文完整保留於 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。同時保留原專案對以下貢獻者的致謝：
   - **參考 @z21100644 ([PR #1](https://github.com/Lumidarin/agy-capsule/pull/1))**：多語言、部分面板視覺、點擊固定、生成指標與速度動效、快取／配額提示與工程最佳化思路。
   - **參考 @Krwaby123 ([PR #2](https://github.com/Lumidarin/agy-capsule/pull/2))**：網頁翻譯外掛下配額面板對齊與不翻譯屬性改進建議。
3. **光學視覺靈感 — [@RMvdesi](https://github.com/RMvdesi) ([obsidian-prism](https://github.com/RMvdesi/obsidian-prism), GPL-3.0-only)**：Optical UI 的深淺配色、煙燻玻璃切面、Gemini 稜鏡微光動效與程式碼區塊工具列參考自 Obsidian Prism 視覺設計，於 [optical_theme.mjs](./agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs) 中淨室獨立實作。
4. **熱力圖靈感 — [@rayeesoft](https://github.com/rayeesoft) ([context-lens](https://github.com/rayeesoft/context-lens), MIT License)**：Insights 的 52 週活躍熱力圖與費用分解展示形態參考自 Context Lens，於 [heatmap.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs) 與 [heatmap_ui.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs) 中獨立實作。
5. **AI 協作致謝**：
   - **Google Antigravity (Gemini)**：參與核心功能改版、Optical UI / Insights / Overview Telemetry 淨室實作、測試與倉庫工程化配置。
   - **OpenAI Codex / ChatGPT**：參與獨立程式碼審查（Code Review），協助排查冗餘邏輯、競態隱患與邊界強韌性問題。
   - **MiniMax**：參與日常靜態程式碼二審（Code Review），協助排查樣式層疊細節、資源清理與邊界邏輯問題。

## License

[GNU GPL-3.0](./LICENSE) — `Copyright (C) 2026 IMMO-CHIRON`

本專案整體遵循 **GNU General Public License v3.0 (GPL-3.0)** 開源發布，包含來自 `Lumidarin/agy-capsule` 的 MIT 授權基礎程式碼。上游版權聲明、致謝與完整條款文本詳見 [NOTICE](./NOTICE) 與 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
