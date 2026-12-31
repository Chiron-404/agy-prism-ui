# Agy Prism UI (`agy-prism-ui` · Preview)

<p align="left">
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases"><img src="https://img.shields.io/badge/Channel-Preview-d97706?style=flat-square" alt="Channel: Preview" /></a>
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases/latest"><img src="https://img.shields.io/github/v/release/Chiron-404/agy-prism-ui?style=flat-square&color=2563eb&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/UI%20Languages-%E7%AE%80%E4%B8%AD%20%C2%B7%20%E7%B9%81%E4%B8%AD%20%C2%B7%20EN%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E-6366f1?style=flat-square" alt="UI Languages: Simplified Chinese, Traditional Chinese, English, Japanese" />
  <a href="https://github.com/Chiron-404/agy-prism-ui/actions/workflows/test.yml?query=branch%3Apreview"><img src="https://img.shields.io/github/actions/workflow/status/Chiron-404/agy-prism-ui/test.yml?branch=preview&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0f172a?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

**简体中文** | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | [日本語](./README.ja.md) | [更新日志](./CHANGELOG.md)

> [!IMPORTANT]
> **当前所在分支：预览版通道（`preview` · `v3.0.0-pre4`）**
> 本分支用于提前体验与验证即将并入正式版的最新界面特性与多语言优化（默认更新通道为 `preview`）。
> - 切换至稳定发行版：**[`main`（正式版 `stable`）](https://github.com/Chiron-404/agy-prism-ui/tree/main)**
> - 探索扩展接口与高可自定义版：**[`develop`（开发版 `dev`）](https://github.com/Chiron-404/agy-prism-ui/tree/develop)**
> - 已安装插件用户可直接在 Antigravity 的 **Insights → 更新** 浮窗内一键切换三条更新通道。

> [!NOTE]
> **来源与声明（IMMO-CHIRON · GPL-3.0）**：本项目由 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 借助 AI 辅助二次开发，非从零原创，亦非任何原项目官方版本。核心底座基于 [agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT），视觉与热力图灵感参考 [obsidian-prism](https://github.com/RMvdesi/obsidian-prism)（GPL-3.0）与 [context-lens](https://github.com/rayeesoft/context-lens)（MIT）；整体遵循 **[GNU GPL-3.0](./LICENSE)** 发布，完整溯源与版权详见文末 [声明与致谢](#声明与致谢)、[NOTICE](./NOTICE) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

为 Antigravity 桌面端提供 **Optical UI（白昼/午夜光学配色、通透玻璃质感、GPU 合成 Gemini 棱镜流光与流式渐现动效）**、**Insights（首页近 14 天活动条、52 周热力图与按时代校准的用量费用统计）**、**Overview 会话遥测与子代理总览面板** 以及 **Prism Lens（主会话与子代理输入框底栏实时遥测透镜）**（上下文占用、模型路由分工、子代理真实模型档位、多模型配额、缓存状态和生成速度）。悬停透镜即可查看面板详情，点击上下文透镜可固定浮窗并通过右上角展开按钮直达右侧 Overview Telemetry 面板。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light-zh.png" />
    <img src="./docs/assets/hero-light-zh.png" alt="Agy Prism UI 全景预览（Optical UI、Prism Lens 底栏透镜与 Overview Telemetry 面板）" width="100%" />
  </picture>
  <br />
  <sub>随系统自动适配深浅色模式（Dark <code>Noir</code> / Light <code>Frost</code>）：Optical UI 对话区、Prism Lens 底栏透镜与右侧 Overview Telemetry 抽屉。</sub>
</p>

## 核心特性

- **Optical UI**：浅色（`Frost` 白昼 / `Ivory` 晨光）与深色（`Noir` 午夜 / `Graphite` 暮色）光学配色、通透玻璃质感、GPU 合成 Gemini 棱镜流光（含独立隔离的 `Queued Messages` 排队卡片流光与后台 `0fps` 休眠）、流式输出渐现动效与零回流长代码块折叠/吸顶工具栏。
- **Insights 活动热力图**：首页紧凑 14 天 / 84 天活动条、原生 `Plugins` 壳层对齐的 52 周热力图面板（含 6 套调色板、按请求时间戳与模型版本校准的历史 API 估算费用、持久化磁盘缓存极速冷启）与会话列表悬停用量预览。
- **Overview 会话遥测（`Overview → Telemetry`）**：点击上下文/速度透镜浮窗右上角展开图标直达右侧 Overview 面板的紧凑 `Telemetry` 抽屉（锁定原生 `320px` 宽度），内含模型路由分工、派生**子代理总览**、上下文/缓存明细、自动压缩线与速度趋势图，以及可点击展开/折叠的「轮次历史」与「请求历史」。
- **子代理模型可见性与独立 Prism Lens**：在右侧子代理分栏与 `Full View` 全屏会话中自动挂载独立的子代理底栏透镜，实时显示**真实解析模型与思考档位**（如 `flash → Hydrogen · High`）、角色/类型、子代理自身上下文与速度并一键返回父会话（自动隐藏冗余额度透镜）；主会话 Overview 与侧栏统计按需展示 `invoke_subagent` 与折叠分组的 `run_workflow` 子代理树（最深 3 层），支持展开完整遥测明细与一键跳转。
- **Prism Lens（底栏遥测透镜）**：由模型路由（Step Model）、上下文与速度、额度、报错四类透镜组成；模型路由透镜实时展示精简模型代号（`Helium` / `Neon` / `Hydrogen` / `Carbon` 等）、思考强度档位（`Low` / `Medium` / `High` / `XHigh` / `auto`）、单步思考 token 以及 Orchestrator 的 `Plan` / `Execute` / `Direct` 路由占比。
- **四语言本地化与三通道热更新**：完整支持 **简体中文 / 繁體中文 / English / 日本語**，可在 Insights 顶部「外观」浮窗内实时切换语言；内置 **正式版 (`stable`) / 预览版 (`preview`) / 开发版 (`dev`)** 三通道自动与一键热更新。

## 外观、多语言与热更新

- **外观与四语言切换入口**：点击 Insights 顶栏右侧的 **「外观」** 按钮，即可在不重启的前提下实时调整界面外观：
  - **语言（`语言`）**：在 `简中` / `繁中` / `EN` / `日本語` 间即时切换，同步刷新 Prism Lens、Overview Telemetry、Insights 热力图看板、首页活动条与代码块折叠按钮。
  - **光学配色**：支持独立选择浅色配色（`白昼 Frost` / `晨光 Ivory` / `原生 Native`）与深色配色（`午夜 Noir` / `暮色 Graphite` / `原生 Native`）。
  - **视觉与动效开关**：按需开关 `棱镜流光`、`玻璃质感`、`渐现动效` 与 `代码折叠`，并可通过 `还原原生` 一键恢复默认视觉。
- **三通道内置热更新**：点击 Insights 顶栏的 **「更新」** 按钮，可切换发行通道、开启或关闭 **每日 `09:00` / `19:00` 自动检查**，并一键原地热更新（更新包经 SHA-256 校验，检查采用 `ETag` `304` 缓存与无限流限制的 `releases.atom` 自动回退）。

<div align="center">

| 四套光学配色（`Frost` / `Ivory` / `Noir` / `Graphite`） | 外观与四语言悬浮弹窗 |
| :---: | :---: |
| <img src="./docs/assets/optical-palettes-grid.png" alt="Optical UI 四套光学配色对比（Light Frost、Light Ivory、Dark Noir、Dark Graphite）" width="480" /> | <img src="./docs/assets/appearance-popover-zh.png" alt="Insights 顶栏外观与四语言切换浮窗" width="310" /> |

</div>

<p align="center">
  <img src="./docs/assets/demo-i18n-optical-switch.gif" alt="四语言（简中 / 繁中 / EN / 日本語）与光学配色实时无刷新切换演示" width="820" />
  <br />
  <sub>实时切换 <code>简中 / 繁中 / EN / 日本語</code> 与浅色光学配色（<code>Frost</code> 白昼 / <code>Ivory</code> 晨光），Prism Lens 与 Insights 同步即时生效。</sub>
</p>

| 通道 | 分支 / 版本标签 | 适用人群与特性 |
|---|---|---|
| `stable` | [`main`](https://github.com/Chiron-404/agy-prism-ui/tree/main) · `v2.x.x` | **默认推荐**：日常使用首选，包含经过验证的稳定功能与简洁界面。 |
| `preview` | [`preview`](https://github.com/Chiron-404/agy-prism-ui/tree/preview) · `v2.x.x-pre` | **抢先体验**：即将并入正式版的新功能预览；未发布 `-pre` 版本时会自动追踪并平滑升级至更新的正式版。 |
| `dev` | [`develop`](https://github.com/Chiron-404/agy-prism-ui/tree/develop) · `v2.x.x-dev` | **进阶定制与扩展开发**：额外开放侧栏「设置」页、自定义 CSS／版式覆写与 `globalThis.__agyPrismExt` 扩展总线。 |

## Insights 洞察看板与首页活动条

纯本地只读解析历史会话日志（配合非阻塞分片扫描与持久化磁盘缓存实现重启秒开），提供覆盖全年的 52 周洞察看板（总 Token / 缓存命中 / 活跃连续天数 / 按请求时间戳与模型版本校准的 API 估算费用拆解、6 套热力图调色板、日历单日明细与近 14 天 / 月度趋势）以及嵌入首页的紧凑 14 天 / 84 天活动条。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/insights-dashboard-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/insights-dashboard-light-zh.png" />
    <img src="./docs/assets/insights-dashboard-light-zh.png" alt="Insights 52 周活动洞察看板与累计总 Token 悬浮拆解明细" width="860" />
  </picture>
</p>

<details>
<summary>查看 Insights 看板交互动图（KPI 拆解、单日格子钉选与 6 色热力图实时换肤）</summary>

<p align="center">
  <img src="./docs/assets/demo-insights-interactive.gif" alt="Insights 看板交互演示：悬停总用量 KPI、查看单日详细用量与切换热力图配色" width="860" />
</p>

</details>

<p align="center">
  <img src="./docs/assets/demo-home-card-expand.gif" alt="首页嵌入式 Insights 活动热力图卡片 14 天与 84 天视图平滑展开收起演示" width="760" />
  <br />
  <sub>首页活动热力图支持一键在紧凑 14 天与展开 84 天视图间平滑切换，并实时显示单日 Token 与会话数提示。</sub>
</p>

<details>
<summary>对比首页 14 天 / 84 天静态展开形态</summary>

<p align="center">
  <img src="./docs/assets/insights-home-card-zh.png" alt="首页活动热力图卡片 14 天收起态与 84 天展开态静态对比" width="760" />
</p>

</details>

## 上下文与速度

显示上下文占用百分比、缓存命中率与缓存状态（上限按当前会话和模型实时读取）。

- **动态缓存过期提醒**：基于纯本地只读 SQLite 历史按具体子模型统计近 30 天未压缩请求间隔的缓存存活率（样本不足时自动回退全量历史，并结合模型家族先验平滑与加权单调递减回归 PAVA）；预计存活率低于 70%（或到达模型估算警告线）时透镜图标变黄，低于 35%（或到达冷却线）时变红并同步更新面板 Cache 行，悬浮详情同时展示预计存活率与本地样本数（无本地估算时回退至 3 分钟变黄 / 4 分钟变红）。
- **上下文过载提醒与压缩线标记**：上下文进度条在自动压缩线处绘制红竖线刻度；占用达到自动压缩线（未识别压缩线时按模型上限）80% 时透镜数字变黄，95% 时变红，手动 `/compact` 后即时回落刷新。
- **生成速度与速度动效**：显示最近一次已完成请求的速度（`tok/s`）；模型生成时呼吸圆点按速度变色（低于 10 tok/s 红色，10 至低于 25 黄色，25 及以上绿色），结束后保持颜色 15 秒再变灰。
- **上下文明细、最近请求与本轮统计**：将上下文拆分为首轮、读取、思考、写入四部分展示数值和占比，并显示最近一次请求耗时（如 `4.5s–8.6s`）及本轮累计指标。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/prism-lens-popovers-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/prism-lens-popovers-light-zh.png" />
    <img src="./docs/assets/prism-lens-popovers-light-zh.png" alt="Prism Lens 底栏透镜与钉选的上下文／速度毛玻璃悬浮面板" width="760" />
  </picture>
</p>

<p align="center">
  <img src="./docs/assets/demo-prism-lens-flow.gif" alt="Prism Lens 底栏透镜交互流程：配额悬停、上下文面板钉选与一键展开 Overview Telemetry" width="760" />
  <br />
  <sub>悬停 Prism Lens 即刻查看配额与上下文明细（含红线自动压缩刻度），点击透镜或右上角展开图标直达右侧 Overview Telemetry 抽屉。</sub>
</p>

## 额度

采用多档自适应轮询（闲置 `10s`、单会话活跃 `2s`、多会话并发 `1.5s`、关键状态变更 `1s` 急刷，不阻塞界面渲染），显示匹配模型池的 5 小时与每周剩余额度及重置倒计时，自动高亮当前所选模型池并隐藏不存在的配额窗口。

**Vertex AI（Google Cloud 按量计费）**：当未返回套餐额度且 Antigravity 确认账号使用 Cloud 按量计费时，自动隐藏整个额度透镜。

## 报错提示

仅在请求失败时自动弹出报错透镜，点击即可固定毛玻璃详情面板（支持选中复制原始报错），查看原始诊断信息与分类说明（额度耗尽、限流 429、断连、验证异常、服务繁忙、未知原因）。

<div align="center">

| 429 限流详情浮窗 | 额度耗尽详情浮窗 |
| :---: | :---: |
| <img src="./docs/assets/error-lens-429-zh.png" alt="Prism Lens 报错提示：429 限流钉选毛玻璃详情面板" width="460" /> | <img src="./docs/assets/error-lens-quota-zh.png" alt="Prism Lens 报错提示：额度耗尽钉选毛玻璃详情面板" width="460" /> |

</div>

## 子代理遥测与模型可见性

- **子代理独立 Prism Lens（右侧分栏 & `Full View` 全屏）**：自动识别主会话与子代理分栏上下文，在子代理底栏独立显示真实解析模型、思考强度档位、自身上下文占用与生成速度（隐藏冗余额度透镜）；悬停或点击模型透镜可查看角色、类型、请求参数→真实模型对照（如 `flash → Hydrogen · High`）并一键返回父会话。
- **主会话「子代理」区块（Overview & 侧栏统计）**：仅在派生过子代理的会话中按需展示（普通单会话零侵入），涵盖 `invoke_subagent` 直出条目、按工作流折叠分组的 `run_workflow` 批次及最深 3 层嵌套子代理；点击条目可展开完整遥测明细（模型/档位、状态/耗时、上下文/缓存命中、均速/请求数、累计读写思考 Token 及报错）并一键跨窗口精准跳转。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-lens-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-lens-light-zh.png" />
    <img src="./docs/assets/subagent-lens-light-zh.png" alt="子代理独立 Prism Lens 与钉选的模型浮窗（真实解析模型、思考档位、请求参数映射与返回父会话按钮）" width="760" />
  </picture>
  <br />
  <sub>子代理会话底栏独立挂载 Prism Lens：展示真实解析模型（<code>flash → Hydrogen · High</code>）、角色/类型、思考档位与「返回父会话」，并自动隐藏冗余额度透镜。</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-overview-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-overview-light-zh.png" />
    <img src="./docs/assets/subagent-overview-light-zh.png" alt="主会话 Overview Telemetry 中的子代理区块（直出子代理明细与 run_workflow 折叠分组）" width="340" />
  </picture>
  <br />
  <sub>主会话 <code>Overview → Telemetry</code> 按需展示「子代理」区块：支持展开单个子代理完整遥测与 <code>run_workflow</code> 分组聚合，一键跳转对应子会话。</sub>
</p>

## Overview 会话遥测

在不占用主聊天视野的原生 `320px` 右侧 Overview 抽屉中嵌入紧凑 `Telemetry` 面板，直观呈现单轮与会话级遥测指标、派生子代理树、上下文波动与速度趋势图，以及可展开查看单次请求与思维链明细的「轮次历史 / 请求历史」。

<div align="center">

| 静态遥测抽屉（深浅色自适应） | 交互折叠与历史明细展开 |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/overview-telemetry-dark-zh.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/overview-telemetry-light-zh.png" /><img src="./docs/assets/overview-telemetry-light-zh.png" alt="Overview Telemetry 右侧抽屉遥测面板（趋势图与轮次历史）" width="340" /></picture> | <img src="./docs/assets/demo-overview-telemetry.gif" alt="Overview Telemetry 抽屉展开折叠、图表图例悬停与轮次/请求历史明细交互" width="340" /> |

</div>

## 侧栏统计

在对话顶部 **… → Plugins → Agy Prism UI** 打开侧栏，可查看完整的会话**统计**视图。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/sidebar-stats-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/sidebar-stats-light-zh.png" />
    <img src="./docs/assets/sidebar-stats-light-zh.png" alt="Agy Prism UI 侧栏完整统计视图（缓存状态、双栏配额卡片、波动图与历史列表）" width="540" />
  </picture>
</p>

## 安装

- **环境要求**：支持 **Windows / macOS / Linux** 桌面端 Antigravity。**Windows** 自动复用 Antigravity 内置 Node 运行时（日常使用无需单独安装 Node）；**macOS / Linux** 或在本地运行测试需 **Node.js 24+**。

1. 获取安装包并运行对应脚本：
   - **推荐（普通用户，无需安装 Git）**：从 [GitHub Releases](https://github.com/Chiron-404/agy-prism-ui/releases/latest) 下载预打包的 `agy-prism-ui-v*.zip` 并解压。
   - **开发者方式**：使用 `git clone` 拉取本仓库。

   | 操作 | Windows | macOS / Linux |
   |---|---|---|
   | 安装 | `install.bat` | `sh install.sh` |
   | 手动更新（仅手动／Git 更新时使用） | `update.bat`（先解压新版或拉取代码） | `sh update.sh`（先解压新版或拉取代码） |
   | 卸载 | `uninstall.bat` | `sh uninstall.sh` |

   安装／更新会将插件同步到 `~/.gemini/config/plugins/agy-prism-ui`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\agy-prism-ui`）。卸载会删除插件目录。
2. 在 Antigravity 的 **Plugins** 面板启用 **Agy Prism UI**。
3. 在对话顶部的 **… → Plugins → Agy Prism UI** 打开侧栏。

> **日常更新（推荐内置热更新）**：首次安装完成后，后续升级无需重新下载解压或手动跑脚本；直接点击 Insights 顶栏 **「更新」** 按钮即可一键热更新，完成后插件会自动重启并重连侧栏。

### 启用调试端口（界面注入与 Prism Lens）

**Optical UI、Insights 活动热力图、Overview Telemetry 面板与 Prism Lens（底栏透镜）** 均通过 Antigravity 的本机调试端口（CDP）注入界面。Antigravity 默认不开启该端口；未开启时仅「侧栏统计」可用，且侧栏顶部会提示未启用。开启方式：

- **Windows 安装引导**：运行 `install.bat` 或 `update.bat` 时，若检测到 Antigravity 快捷方式未带参数，会提示是否自动添加，按回车即可。
- **Windows 一键脚本**：如需事后补设，可在仓库目录运行以下命令，为桌面、开始菜单与任务栏的 Antigravity 快捷方式添加 `--remote-debugging-port=0`（加 `-Undo` 可撤销）：

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\enable-cdp.ps1
  ```
- **手动设置**：Windows 在 Antigravity 快捷方式「属性 → 目标」末尾追加 ` --remote-debugging-port=0`；macOS 使用 `open -a Antigravity --args --remote-debugging-port=0` 启动；Linux 使用 `antigravity --remote-debugging-port=0` 启动（或在桌面 `.desktop` 文件的 `Exec=` 行末尾追加该参数）。
- **Windows Antigravity 的 Connect to WSL 模式**：在 WSL 发行版内安装 **Linux 版 Node.js 24+** 并运行 `sh install.sh`（不能复用 Windows 的 `node.exe`；后续在 Windows 更新时可附带 `.\update.bat -SyncWsl` 联动同步已安装且运行中的 WSL 发行版），在 Windows 侧为 Antigravity 启用 `--remote-debugging-port=0`，并在 Windows 的 `%USERPROFILE%\.wslconfig` 的 `[wsl2]` 下配置 `networkingMode=mirrored`（执行 `wsl --shutdown` 后生效），即可在 Connect to WSL 窗口内完整使用 Prism Lens、Optical UI 与 Windows ↔ WSL 双向跨界 Insights 热力图。

> **安全说明**：该端口仅监听本机回环地址（`127.0.0.1`），不会暴露至局域网或公网；开启期间，本机其他程序也可通过它调试或控制 Antigravity 窗口。

### 隐私与本地只读

- **纯本地只读解析**：以只读方式读取本机 Antigravity 状态数据库（SQLite）以统计上下文、额度与 Insights 热力图数据，绝不修改任何历史对话内容。
- **零遥测上传**：绝不收集、上传或向任何第三方服务器发送对话记录、提示词、代码片段或用量统计。
- **最小化网络请求**：仅在您手动检查／应用更新或启用可选的 `09:00` / `19:00` 定时检查时，请求官方 GitHub Releases 接口（`api.github.com`、`github.com` 及 GitHub Release 资源域名），且安装更新包前强制校验 SHA-256。

### 常见问题

- **改完参数后界面仍未生效**：请**完全退出** Antigravity 再从已配置参数的快捷方式启动。以下方式不会携带快捷方式参数，需重启或重新运行一次 `enable-cdp.ps1`：无运行窗口时通过 `antigravity://` 链接或资源管理器右键启动；Antigravity 自动更新后自行重启；安装程序重建了快捷方式。
- **Windows 移动了 Antigravity 安装目录**：先从新位置打开一次 Antigravity，再运行 `update.bat` 重新记录启动路径（无需额外安装 Node）；若插件仍未启动，完全退出 Antigravity 后重新打开即可。

## 数据口径

- **生成速度** = 总输出 ÷（TTFT + 流式耗时），包含等待首 token 的时间。
- **最近请求**只看最近一次模型请求，不是整轮；缺失的数据显示 `—`。
- **本轮统计**从你最近一条消息开始累计，耗时包含排队、等待和工具执行。
- **缓存过期提醒仅供参考**：缓存状态由各子模型近 30 天本地只读历史（结合家族先验与 PAVA 单调回归；无本地估算时回退 3 分钟 / 4 分钟）统计估算，实际命中情况以服务端为准。

<details>
<summary>详细说明</summary>

**最近请求**

- 速度的分子是总输出，等于回复（含工具调用指令）加思考。计时不全或分母为零时，不计算速度。
- TTFT 和流式耗时都取自 Antigravity 的记录，请求耗时是两者之和，不含工具执行。TTFT 的计时起点和首 token 的判定边界尚未确认，不能当作纯 prefill 耗时。

**本轮统计**

- 从最近一条已发送的用户消息开始，包含排队时间；新消息重新累计。
- 耗时用首尾时间相减，包含等待和工具；运行中本地计时，结束后固定，取消且缺少明确时间则显示未知。
- 请求数包含已记录的重试，不含纯预检和注入回复，不保证覆盖未记录的后端调用。

</details>

## 开发测试

在仓库根目录运行 Node 测试，无需安装 Playwright：

```sh
node --test "test/*.test.mjs"
```

浏览器回归是可选的。装好 Playwright 和 Chromium 后，可单独运行 `node test/browser-regressions.mjs`。面向开发者的架构规范与运行约束见 [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md)。

## 二次开发、代码改动与分发授权

### 本地改动与热重载引导

- **核心源码路径**：主要逻辑均在 `agy-prism-ui/sidecars/agy_prism_ui/` 下（纯 Node.js 24+ ESM、零第三方依赖）。修改代码后，先在仓库根目录运行 `node --test "test/*.test.mjs"` 确认测试全部通过，再执行 `.\install.bat`（macOS / Linux 执行 `./install.sh`）同步至本地插件目录，Sidecar 会在约 `2–3` 秒内自动触发热重载。
- **关键注入约束**：`ui.mjs`、`optical_theme.mjs`、`overview_ui.mjs`、`heatmap_ui.mjs` 中的工厂函数会通过 `.toString()` 序列化并注入桌面端渲染层，内部禁止引用模块顶层变量或外部 import；改动渲染工厂时请同步递增其 `version` 返回值与对应的 `get*Script()` 版本守卫。完整架构说明与开发约束见 [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md)。
- **轻量化扩展方式**：若您希望在不直接修改核心文件的前提下扩展卡片、底栏透镜或样式，可在 Insights 顶栏「更新」浮窗中切换至 **`dev` 通道（`v2.x.x-dev`）**，通过预留的运行时扩展总线 `globalThis.__agyPrismExt` 与设置页中的自定义 CSS/覆写开关进行扩展。

### 二次修改与二次分发授权（GNU GPL-3.0）

- **明确授权**：本项目整体依据 **[GNU GPL-3.0](./LICENSE)** 协议开源授权。在遵守协议条款的前提下，您**无需额外征询作者许可**，即可自由复制、修改、Fork、用于个人或商业用途，以及打包发布或二次分发您的修改版本。
- **二次分发须遵守以下条件**：
  1. **同协议开源（Copyleft）**：任何包含或基于本项目代码的衍生版本、修改版或再分发安装包，整体必须同样以 **GNU GPL-3.0** 协议开源发布，并向接收方完整提供对应的可构建源代码。
  2. **完整保留版权与声明**：不得删除或篡改仓库内的 [LICENSE](./LICENSE)、[NOTICE](./NOTICE) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，须完整保留上游原作者（含 `Lumidarin/agy-capsule` 的 MIT 版权声明）以及 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 的署名记录。
  3. **显著说明改动并区分身份**：请在您的仓库、文档或 Release 说明中明确标注对原项目所做的修改内容，且不得以本仓库或任何上游原作者的官方名义进行宣传、误导或背书声明；若作为独立插件公开发行，建议同步修改 `agy-prism-ui/plugin.json` 中的 `name` / `displayName` 以及 `updater.mjs` 中的默认更新仓库 `DEFAULT_REPO`，避免与本项目的更新通道混用冲突。
  4. **按现状提供（无担保）**：本软件按「现状（AS IS）」提供，不附带任何明示或默示担保；二次分发者须自行承担其新增改动与发行包的维护及责任。

## 贡献

欢迎提 Issue 和 PR，详见[贡献指南](./CONTRIBUTING.md#中文)。

## 声明与致谢

1. **非原创与衍生声明（IMMO-CHIRON）**：本项目由 **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) 借助 AI 辅助对上游开源项目进行二次开发与改版，并非独立原创作品，亦非任何原项目的官方版本。
2. **核心代码底座 — [@Lumidarin](https://github.com/Lumidarin) ([agy-capsule](https://github.com/Lumidarin/agy-capsule), MIT License)**：本项目的 Sidecar 服务端架构、SQLite/protobuf 对话遥测读取、CDP 底栏注入、配额/缓存监测与安装维护脚本均直接基于 `agy-capsule` 修改扩展；依 MIT 协议条款，原版权声明（`Copyright (c) 2026 Lumidarin`）与许可全文完整保留于 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。同时保留原项目对以下贡献者的致谢：
   - **参考 @z21100644 ([PR #1](https://github.com/Lumidarin/agy-capsule/pull/1))**：多语言、部分面板视觉、点击固定、生成指标与速度动效、缓存/配额提示与工程优化思路。
   - **参考 @Krwaby123 ([PR #2](https://github.com/Lumidarin/agy-capsule/pull/2))**：网页翻译插件下配额面板对齐与不翻译属性改进建议。
3. **光学视觉灵感 — [@RMvdesi](https://github.com/RMvdesi) ([obsidian-prism](https://github.com/RMvdesi/obsidian-prism), GPL-3.0-only)**：Optical UI 的深浅配色、烟熏玻璃切面、Gemini 棱镜微光动效与代码块工具栏参考自 Obsidian Prism 视觉设计，于 [optical_theme.mjs](./agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs) 中净室独立实现。
4. **热力图灵感 — [@rayeesoft](https://github.com/rayeesoft) ([context-lens](https://github.com/rayeesoft/context-lens), MIT License)**：Insights 的 52 周活跃热力图与费用分解展示形态参考自 Context Lens，于 [heatmap.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs) 与 [heatmap_ui.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs) 中独立实现。
5. **AI 协作致谢**：
   - **Google Antigravity (Gemini)**：参与核心功能改版、Optical UI / Insights / Overview Telemetry 净室实现、测试与仓库工程化配置。
   - **OpenAI Codex / ChatGPT**：参与独立代码审查（Code Review），协助排查冗余逻辑、竞态隐患与边界健壮性问题。
   - **MiniMax**：参与日常静态代码二审（Code Review），协助排查样式层叠细节、资源清理与边界逻辑问题。

## License

[GNU GPL-3.0](./LICENSE) — `Copyright (C) 2026 IMMO-CHIRON`

本项目整体遵循 **GNU General Public License v3.0 (GPL-3.0)** 开源发布，包含来自 `Lumidarin/agy-capsule` 的 MIT 授权基础代码。上游版权声明、致谢与完整协议文本详见 [NOTICE](./NOTICE) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
