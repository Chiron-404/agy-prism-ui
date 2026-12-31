# Agy Prism UI (`agy-prism-ui` · Preview)

<p align="left">
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases"><img src="https://img.shields.io/badge/Channel-Preview-d97706?style=flat-square" alt="Channel: Preview" /></a>
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases/latest"><img src="https://img.shields.io/github/v/release/Chiron-404/agy-prism-ui?style=flat-square&color=2563eb&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/UI%20Languages-%E7%AE%80%E4%B8%AD%20%C2%B7%20%E7%B9%81%E4%B8%AD%20%C2%B7%20EN%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E-6366f1?style=flat-square" alt="UI Languages: Simplified Chinese, Traditional Chinese, English, Japanese" />
  <a href="https://github.com/Chiron-404/agy-prism-ui/actions/workflows/test.yml?query=branch%3Apreview"><img src="https://img.shields.io/github/actions/workflow/status/Chiron-404/agy-prism-ui/test.yml?branch=preview&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0f172a?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | **日本語** | [更新履歴](./CHANGELOG.md)

> [!IMPORTANT]
> **現在のブランチ：プレビューチャンネル（`preview` · `v3.0.0-pre4`）**
> 本ブランチは正式版（`main`）への昇格前に新機能や多言語調整を先行テストするためのプレリリース用ブランチです（既定の更新チャンネル：`preview`）。
> - 安定版へ戻る：**[`main`（安定版 `stable`）](https://github.com/Chiron-404/agy-prism-ui/tree/main)**
> - 拡張 API・高度なカスタマイズ版へ：**[`develop`（開発版 `dev`）](https://github.com/Chiron-404/agy-prism-ui/tree/develop)**
> - 導入済み環境では Antigravity の **Insights → 更新** ポップオーバーから 3 チャンネルをワンクリックで切り替えられます。

> [!NOTE]
> **由来と声明（IMMO-CHIRON · GPL-3.0）**：本リポジトリは **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) が AI 支援のもと二次開発を行う派生物であり、ゼロからのオリジナル作品・各原作者の公式版ではありません。基盤コードは [agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT）に基づき、UI・ヒートマップ着想は [obsidian-prism](https://github.com/RMvdesi/obsidian-prism)（GPL-3.0）と [context-lens](https://github.com/rayeesoft/context-lens)（MIT）を参考にしています。全体として **[GNU GPL-3.0](./LICENSE)** で公開し、詳細は末尾の [クレジットおよびサードパーティ表記](#クレジットおよびサードパーティ表記)、[NOTICE](./NOTICE)、[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) をご参照ください。

Antigravity Desktop 向けの **Optical UI**（ライト／ダーク光学パレット、半透明ガラス表現、GPU 合成 Gemini プリズムハロー、ストリーミングフェードイン）、**Insights**（ホーム 14 日／84 日アクティビティバー、52 週ダッシュボード、時期・モデル別 API コスト推定）、**Overview Telemetry ＆ サブエージェント一覧** ドロワー、および **Prism Lens**（メイン会話およびサブエージェントのコンポーザーフッター向けリアルタイムテレメトリレンズ：コンテキスト使用率、モデルルーティング内訳、サブエージェント実モデル表示、クォータ、キャッシュ状態、生成速度）を提供します。レンズにホバーすると詳細ポップオーバーが表示され、コンテキストレンズをクリックして固定し右上の展開アイコンから右側の Overview Telemetry パネルを開けます。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light-en.png" />
    <img src="./docs/assets/hero-light-en.png" alt="Agy Prism UI 全体プレビュー（Optical UI・Prism Lens フッター・Overview Telemetry ドロワー）" width="100%" />
  </picture>
  <br />
  <sub>ライト（<code>Frost</code>）／ダーク（<code>Noir</code>）テーマに自動連動：Optical UI 会話画面、Prism Lens フッター、右側 Overview Telemetry ドロワー。</sub>
</p>

## 主な機能

- **Optical UI**：ライト（`Frost`・`Ivory`）およびダーク（`Noir`・`Graphite`）光学パレット、スモークガラス面、GPU 合成の Gemini プリズムハロー（独立分離された `Queued Messages` ハローおよびバックグラウンド `0fps` スリープ対応）、スムーズなストリーミングフェードイン、リフローレスなスティッキー／折りたたみコードブロックツールバー。
- **Insights アクティビティダッシュボード**：ホーム用のコンパクトな 14 日／84 日アクティビティバー、ネイティブ `Plugins` と統一された 52 週ヒートマップ（6 色パレット、リクエスト時刻・バージョン別の API コスト校正、永続ディスクキャッシュによる高速起動）、サイドバー会話ホバーでのトークン内訳表示。
- **Overview Telemetry（`Overview → Telemetry`）**：コンテキスト／速度ポップオーバー右上の展開アイコンから右側の Overview パネルを開き `Telemetry` ドロワー（ネイティブ `320px` 幅を維持）を展開。ステップ別モデルルーティング、派生**サブエージェント一覧**、コンテキスト／キャッシュ内訳、自動圧縮ライン・TPS 推移グラフ、展開可能な **ターン履歴／リクエスト履歴** を確認できます。
- **サブエージェントモデル可視化 ＆ 独立 Prism Lens**：右側サブエージェントペインおよび `Full View` 全画面会話で独立したサブエージェント用 Prism Lens を自動マウントし、**実解決モデルと思考強度**（例：`flash → Hydrogen · High`）、役割／種別、サブエージェント自身のコンテキスト・速度および親会話へ戻るショートカットを表示（冗長なクォータピルは自動非表示）。親会話の Overview およびサイドバーでは `invoke_subagent` や折りたたみグループ化された `run_workflow` のサブエージェントツリー（最大 3 階層）をオンデマンド表示し、詳細テレメトリ展開とワンクリック遷移に対応します。
- **Prism Lens（フッターリアルタイムレンズ）**：ステップモデル（簡潔なモデルコード名 `Helium` / `Neon` / `Hydrogen` / `Carbon` 等、思考強度 `Low` / `Medium` / `High` / `XHigh` / `auto`、Orchestrator `Plan` / `Execute` / `Direct` 内訳）、コンテキスト＆速度、クォータ、エラー分類の 4 種レンズで構成され、狭い幅でも見切れを防ぐ 4 段階フォールバックを備えています。
- **4 言語 UI ＆ 3 チャンネルホットアップデーター**：**简体中文 / 繁體中文 / English / 日本語** に完全対応し、Insights 上部の「外観」ポップオーバーからリアルタイムで言語を切り替えられます。さらに **安定版 (`stable`) / プレビュー版 (`preview`) / 開発版 (`dev`)** の 3 チャンネル自動・ワンクリック更新を内蔵しています。

## 外観・多言語・ホットアップデート

- **外観と言語の切り替え入口**：Insights 上部バー右側の **「外観」** をクリックすると、再起動なしでリアルタイムに見た目を変更できます：
  - **言語（`言語`）**：`简中` / `繁中` / `EN` / `日本語` を即時切り替えでき、Prism Lens・Overview Telemetry・Insights ダッシュボード・ホームアクティビティバー・コード折畳ボタンへ同時反映されます。
  - **光学パレット**：ライト配色（`Frost` / `Ivory` / `ネイティブ`）とダーク配色（`Noir` / `Graphite` / `ネイティブ`）を個別に選択可能です。
  - **視覚・モーションスイッチ**：`プリズム枠光`、`すりガラス`、`フェード効果`、`コード折畳` を個別にオン／オフでき、`既定に戻す` でワンクリック初期化できます。
- **3 チャンネル内蔵ホットアップデーター**：Insights 上部バーの **「アップデート」** をクリックすると、リリースチャンネルの切り替え、**毎日 `09:00` / `19:00` の自動確認** のオン／オフ、ワンクリックのその場ホットアップデートが行えます（SHA-256 署名検証、`ETag` `304` キャッシュ、レート制限のない `releases.atom` フォールバック対応）。

<div align="center">

| 4 種の光学パレット（`Frost` / `Ivory` / `Noir` / `Graphite`） | 外観・4 言語ポップオーバー |
| :---: | :---: |
| <img src="./docs/assets/optical-palettes-grid.png" alt="Optical UI 4 種光学パレット比較（Light Frost・Light Ivory・Dark Noir・Dark Graphite）" width="480" /> | <img src="./docs/assets/appearance-popover-zh.png" alt="Insights 上部バーの外観・4 言語切り替えポップオーバー" width="310" /> |

</div>

<p align="center">
  <img src="./docs/assets/demo-i18n-optical-switch.gif" alt="4 言語（簡中・繁中・EN・日本語）および光学パレットの再起動不要ライブ切り替えデモ" width="820" />
  <br />
  <sub><code>简中 / 繁中 / EN / 日本語</code> とライト光学パレット（<code>Frost</code> / <code>Ivory</code>）をリロードなしで即時切り替え。</sub>
</p>

| チャンネル | ブランチ / タグ | 対象ユーザーと特徴 |
|---|---|---|
| `stable` | [`main`](https://github.com/Chiron-404/agy-prism-ui/tree/main) · `v2.x.x` | **既定・推奨**：日常利用向けの検証済み安定版（シンプルな UI 構成）。 |
| `preview` | [`preview`](https://github.com/Chiron-404/agy-prism-ui/tree/preview) · `v2.x.x-pre` | **先行体験**：`main` へ昇格前の新機能をテスト可能；`-pre` 版が無い場合もより新しい安定版を自動追跡して更新します。 |
| `dev` | [`develop`](https://github.com/Chiron-404/agy-prism-ui/tree/develop) · `v2.x.x-dev` | **上級カスタマイズ・拡張開発**：サイドバー「設定」タブ、カスタム CSS／レイアウト上書き、`globalThis.__agyPrismExt` 拡張バスを利用可能。 |

## Insights ダッシュボード ＆ ホームアクティビティバー

ローカル読み取り専用の会話ログ集計（非ブロッキング分割スキャンと永続ディスクキャッシュによる高速起動対応）により、年間 52 週ダッシュボード（累計トークン・キャッシュヒット率・連続アクティブ日数・リクエスト時刻およびモデルバージョン別の API 推定コスト内訳・6 色ヒートマップ・日別詳細・14 日／月次グラフ）と、ホーム画面に馴染むコンパクトな 14 日／84 日アクティビティバーを提供します。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/insights-dashboard-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/insights-dashboard-light-en.png" />
    <img src="./docs/assets/insights-dashboard-light-en.png" alt="Insights 52 週アクティビティダッシュボードと累計トークンホバー内訳" width="860" />
  </picture>
</p>

<details>
<summary>Insights ダッシュボードの操作デモを見る（KPI 内訳・日別ピン留め・6 色パレット即時切替）</summary>

<p align="center">
  <img src="./docs/assets/demo-insights-interactive.gif" alt="Insights ダッシュボード操作デモ：KPI 内訳ホバー、日別セル固定表示、ヒートマップ配色切替" width="860" />
</p>

</details>

<p align="center">
  <img src="./docs/assets/demo-home-card-expand.gif" alt="ホーム画面の Insights アクティビティバーによる 14 日／84 日表示のスムーズな展開・折りたたみ" width="760" />
  <br />
  <sub>ホーム画面上で 14 日コンパクト表示と 84 日展開表示をワンクリックで切り替え、日別トークン数と会話数を即座に確認できます。</sub>
</p>

<details>
<summary>ホーム 14 日／84 日表示の静的比較</summary>

<p align="center">
  <img src="./docs/assets/insights-home-card-en.png" alt="ホーム画面 Insights カードの 14 日折りたたみ状態と 84 日展開状態の比較" width="760" />
</p>

</details>

## コンテキストと生成速度

コンテキスト使用率、キャッシュヒット率、キャッシュ状態（上限は現在の会話・モデルに応じて自動取得）を表示します。

- **動的キャッシュ期限アラート**：ローカル読み取り専用の SQLite 履歴から子モデルごとに直近 30 日間の未圧縮リクエスト間隔におけるキャッシュ生存率を集計します（サンプル不足時は全履歴へフォールバックし、モデル系統のベータ事前分布平滑化と重み付き PAVA 単調減少回帰を適用）。推定生存率が 70% 未満（またはモデル警告しきい値到達）で黄色、35% 未満（または失効しきい値到達）で赤色に変化してパネル内のキャッシュ行と連動し、ツールチップに推定生存率とローカルサンプル数を表示します（ローカル推定不可時は 3 分警告 / 4 分失効へフォールバック）。
- **コンテキスト過負荷アラートと自動圧縮マーカー**：コンテキストバー上に赤色の自動圧縮ライン目盛りを表示し、自動圧縮ライン（未取得時はモデル上限）の 80% 到達で黄色、95% 到達で赤色表示になります。手動 `/compact` 実行後は即座に再計算・更新されます。
- **生成速度とインジケーター**：直近完了リクエストの速度（`tok/s`）を表示します。生成中は呼吸ドットが速度に応じて色変化し（10 tok/s 未満は赤、10 以上 25 未満は黄、25 以上は緑）、完了後 15 秒間色を保持してからグレーに戻ります。
- **コンテキスト内訳・直近リクエスト・ターン統計**：コンテキストを `Turn0` / `Read` / `Think` / `Write` の 4 区分で数値と割合表示し、直近リクエスト所要時間（例：`4.5s–8.6s`）やターン累計値も確認できます。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/prism-lens-popovers-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/prism-lens-popovers-light-en.png" />
    <img src="./docs/assets/prism-lens-popovers-light-en.png" alt="Prism Lens フッターバーとピン留めされたすりガラス製コンテキスト＆速度ポップオーバー" width="760" />
  </picture>
</p>

<p align="center">
  <img src="./docs/assets/demo-prism-lens-flow.gif" alt="Prism Lens インタラクションフロー：クォータホバー、コンテキストパネル固定、Overview Telemetry へのワンクリック展開" width="760" />
  <br />
  <sub>Prism Lens にホバーするとクォータやコンテキスト内訳（赤色の自動圧縮ライン付き）を即確認でき、クリックで右側の Overview Telemetry へ直結します。</sub>
</p>

## クォータ

4 段階の適応ポーリング（待機時 `10s`、単一会話アクティブ時 `2s`、複数会話並行時 `1.5s`、重要変化時 `1s` 緊急更新、UI 描画を阻害しない設計）により、該当モデルプールの 5 時間・週間残量とリセットカウントダウンを表示し、現在使用中のモデルプールを強調表示して存在しないクォータ枠を非表示にします。

**Vertex AI（Google Cloud 従量課金）**：サブスクリプション枠が返されず Cloud 従量課金アカウントと判定された場合、クォータレンズ全体を自動的に非表示にします。

## エラー通知

リクエスト失敗時のみエラーレンズが自動表示され、クリックでテキスト選択・コピー対応のすりガラス詳細ポップオーバーを固定表示し、生の診断内容と分類（クォータ枯渇、レート制限 `429`、切断、認証エラー、サーバービジー、不明）を確認できます。

<div align="center">

| レート制限（`429`）詳細ポップオーバー | クォータ枯渇詳細ポップオーバー |
| :---: | :---: |
| <img src="./docs/assets/error-lens-429-zh.png" alt="Prism Lens エラー通知：429 レート制限の固定すりガラス詳細ポップオーバー" width="460" /> | <img src="./docs/assets/error-lens-quota-zh.png" alt="Prism Lens エラー通知：クォータ枯渇の固定すりガラス詳細ポップオーバー" width="460" /> |

</div>

## サブエージェント可視化 ＆ テレメトリ

- **サブエージェント独立 Prism Lens（右側分割ペイン ＆ `Full View` 全画面）**：メイン会話とサブエージェントペインの入力欄を正確に分離し、サブエージェント底欄へ実解決モデル、思考強度、自身のコンテキスト使用率と生成速度を独立表示（冗長なクォータピルは非表示）。モデルピルをホバー／クリックすると役割・種別・要求→実モデル対照（例：`flash → Hydrogen · High`）や親会話へ戻るボタンを確認できます。
- **親会話の「サブエージェント」セクション（Overview ＆ サイドバー）**：サブエージェントを起動した会話にのみ自動表示（単独会話はゼロ干渉）。直接呼び出しの `invoke_subagent`、ワークフロー単位で折りたためる `run_workflow` バッチ、最大 3 階層のネストに対応し、項目クリックでモデル・状態／所要時間・コンテキスト／キャッシュ・平均 TPS・リクエスト数・累計トークン・エラーを展開でき、ワンクリックで該当会話へ移動できます。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-lens-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-lens-light-en.png" />
    <img src="./docs/assets/subagent-lens-light-en.png" alt="サブエージェント独立 Prism Lens と固定モデルポップオーバー（実解決モデル・思考強度・要求対照・親会話へ戻るボタン）" width="760" />
  </picture>
  <br />
  <sub>サブエージェント会話底欄の独立 Prism Lens：実解決モデル（<code>flash → Hydrogen · High</code>）、役割／種別、思考強度、「親会話へ戻る」ボタンを表示し、冗長なクォータピルを自動非表示にします。</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/subagent-overview-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/subagent-overview-light-en.png" />
    <img src="./docs/assets/subagent-overview-light-en.png" alt="親会話 Overview Telemetry のサブエージェントセクション（展開済み詳細テレメトリと run_workflow グループ）" width="340" />
  </picture>
  <br />
  <sub>親会話の <code>Overview → Telemetry</code> に「サブエージェント」セクションをオンデマンド表示：個別テレメトリ展開・<code>run_workflow</code> グループ集計・ワンクリック移動に対応。</sub>
</p>

## Overview Telemetry

会話ペインを圧迫しないネイティブ `320px` 幅の右側 Overview ドロワー内にコンパクトな `Telemetry` パネルを組み込み、ターン／セッション指標、派生サブエージェントツリー、コンテキスト＆速度推移グラフ、展開可能な **ターン履歴／リクエスト履歴** を一覧できます。

<div align="center">

| 静的テレメトリドロワー（自動ライト／ダーク対応） | 展開・グラフツールチップ・履歴操作 |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/overview-telemetry-dark-en.png" /><source media="(prefers-color-scheme: light)" srcset="./docs/assets/overview-telemetry-light-en.png" /><img src="./docs/assets/overview-telemetry-light-en.png" alt="Overview Telemetry 右側ドロワーの推移グラフとターン／リクエスト履歴" width="340" /></picture> | <img src="./docs/assets/demo-overview-telemetry.gif" alt="Overview Telemetry ドロワーの展開／折りたたみ・グラフツールチップ・履歴明細操作" width="340" /> |

</div>

## サイドバー統計

会話ヘッダーの **… → Plugins → Agy Prism UI** から開くサイドバーで、会話全体の**統計**ビューを確認できます。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/sidebar-stats-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/sidebar-stats-light-en.png" />
    <img src="./docs/assets/sidebar-stats-light-en.png" alt="Agy Prism UI サイドバー統計フルビュー（キャッシュ状態、2 列クォータカード、推移グラフ、履歴）" width="540" />
  </picture>
</p>

## インストール方法

- **動作環境**：**Windows / macOS / Linux** 版 Antigravity Desktop に対応。**Windows** は Antigravity 同梱の Node ランタイムを自動利用するため通常利用で別途 Node の導入は不要です。**macOS / Linux** またはローカルテストの実行には **Node.js 24+** が必要です。

1. パッケージを取得し、ルートディレクトリで対応スクリプトを実行します：
   - **推奨（一般ユーザー・Git 不要）**：[GitHub Releases](https://github.com/Chiron-404/agy-prism-ui/releases/latest) からビルド済みアーカイブ `agy-prism-ui-v*.zip` をダウンロードして展開します。
   - **開発者向け**：`git clone` で本リポジトリを取得します。

   | 操作 | Windows | macOS / Linux |
   |---|---|---|
   | インストール | `install.bat` | `sh install.sh` |
   | 手動更新 *(手動／Git 更新時のみ)* | `update.bat` *(新版展開または pull 後)* | `sh update.sh` *(新版展開または pull 後)* |
   | アンインストール | `uninstall.bat` | `sh uninstall.sh` |

   インストール・更新時はプラグインが `~/.gemini/config/plugins/agy-prism-ui`（Windows では `%USERPROFILE%\.gemini\config\plugins\agy-prism-ui`）に同期されます。アンインストール時はプラグインディレクトリを削除します。
2. Antigravity の **Plugins** パネルで **Agy Prism UI** を有効化します。
3. 会話ヘッダーの **… → Plugins → Agy Prism UI** を開きます。

> **日常のアップデート（内蔵ホットアップデート推奨）**：初回導入後はアーカイブの再取得やスクリプト再実行は不要です。Insights 上部バーの **「アップデート」** からワンクリックで更新でき、完了後は自動で再起動しサイドバーへ再接続します。

### デバッグポートの有効化（UI 注入 ＆ Prism Lens）

**Optical UI、Insights、Overview Telemetry、Prism Lens** は Antigravity のローカルリモートデバッグポート（CDP）経由で UI に注入されます。既定ではこのポートは無効のため、未設定時は「サイドバー統計」のみ利用可能となり上部に案内が表示されます。

- **Windows インストーラー案内**：`install.bat` または `update.bat` 実行時、ショートカットにフラグが無ければ自動追加を確認するプロンプトが表示されます（Enter で続行）。
- **Windows 一括スクリプト**：後から設定する場合はリポジトリルートで以下を実行し、デスクトップ・スタートメニュー・タスクバーの Antigravity ショートカットに `--remote-debugging-port=0` を追加できます（`-Undo` で解除）：

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\enable-cdp.ps1
  ```
- **手動設定**：Windows ではショートカット「プロパティ → リンク先」末尾に ` --remote-debugging-port=0` を追記し、macOS では `open -a Antigravity --args --remote-debugging-port=0`、Linux では `antigravity --remote-debugging-port=0` で起動します（または `.desktop` ファイルの `Exec=` 行末尾に `--remote-debugging-port=0` を追記）。
- **Windows Antigravity の Connect to WSL モード**：WSL ディストリビューション内に **Linux 版 Node.js 24+** を導入して `sh install.sh` を実行し（Windows の `node.exe` は不可；以降の Windows 更新時は `.\update.bat -SyncWsl` で稼働中の導入済み WSL ディストリビューションへ同時同期可能）、Windows 側 Antigravity で `--remote-debugging-port=0` を有効化したうえで、Windows の `%USERPROFILE%\.wslconfig` の `[wsl2]` に `networkingMode=mirrored` を追記して `wsl --shutdown` を実行すると、Prism Lens・Optical UI・Windows ↔ WSL 双方向クロスバウンダリ Insights ヒートマップがすべて利用可能になります。

> **セキュリティ上の注意**：このポートはローカルループバック（`127.0.0.1`）のみで待ち受け、LAN や外部ネットワークへ公開されません。有効化中はローカル上の他プロセスからも Antigravity ウィンドウの検査・操作が可能になります。

### プライバシーとローカル専用動作

- **ローカル読み取り専用の SQLite 解析**：コンテキスト・クォータ・Insights ヒートマップ集計のためにローカルの Antigravity 状態データベースを読み取り専用で参照し、会話データを書き換えることはありません。
- **テレメトリ送信ゼロ**：会話内容・プロンプト・コード・利用統計を第三者サーバーへ収集または送信することは一切ありません。
- **最小限の通信**：ネットワーク通信は手動での更新確認／適用、または任意の `09:00` / `19:00` 自動チェック時に限り、公式 GitHub Releases エンドポイント（`api.github.com`、`github.com`、GitHub Release アセット配信ドメイン）との間でのみ行われ、適用前に必ず SHA-256 検証を実施します。

### トラブルシューティング

- **フラグ設定後も UI が反映されない場合**：Antigravity を**完全に終了**し、フラグ付きショートカットから再起動してください。`antigravity://` リンク起動、エクスプローラーの右クリック起動、Antigravity 本体自動更新後の再起動、インストーラーによるショートカット再作成時はフラグが付かないため、`enable-cdp.ps1` を再実行してください。
- **Windows で Antigravity のインストール先を移動した場合**：新しい場所から Antigravity を一度起動した後、`update.bat` を実行して起動パスを再登録してください（別途 Node の導入は不要です）。

## 指標定義

- **生成速度** = 総出力 ÷（TTFT + ストリーミング時間）。最初のトークン待機時間を含みます。
- **直近リクエスト**はターン全体ではなく直近 1 回のモデル呼び出しを対象とし、欠損時は `—` を表示します。
- **ターン統計**は最新の送信ユーザーメッセージから集計され、キュー待機やツール実行時間を含みます。
- **キャッシュ期限アラートは目安です**：キャッシュ状態は各子モデルの直近 30 日間のローカル読み取り専用履歴（系統事前分布＋重み付き PAVA 回帰、推定不可時は 3 分 / 4 分フォールバック）に基づく統計推定値であり、実際のキャッシュ命中とは異なる場合があります。

<details>
<summary>詳細仕様</summary>

**直近リクエスト**

- 分子となる総出力には応答（ツール呼び出し命令を含む）と思考トークンの両方が含まれます。計測が不完全または分母がゼロの場合は速度を表示しません。
- TTFT とストリーミング時間は Antigravity の記録から取得され、リクエスト時間は両者の合計（ツール実行時間を除く）です。TTFT の開始点および最初のトークン境界は未検証のため、純粋な prefill 時間とは見なせません。

**ターン統計**

- 直近の送信済みユーザーメッセージから開始し、キュー待機を含みます。新しいメッセージで累計がリセットされます。
- 経過時間は実時間の開始・終了差分を使用し、実行中はローカルで進み完了時に確定します。キャンセル時など明確な終了時刻がない場合は不明と表示されます。
- リクエスト数には記録済みリトライを含み、純粋なプリフライトや注入応答は除外されます。未記録のバックエンド呼び出しは保証されません。

</details>

## 開発テスト

リポジトリルートで Node テストを実行できます（Playwright 不要）：

```sh
node --test "test/*.test.mjs"
```

ブラウザ回帰テストは任意です。Playwright と Chromium を導入した環境では `node test/browser-regressions.mjs` を実行できます。アーキテクチャおよび設計制約は [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md) を参照してください。

## 改変・二次開発・再配布ライセンス

### ローカル改変とホットリロード案内

- **主要ソースパス**：コアロジックは `agy-prism-ui/sidecars/agy_prism_ui/` 配下（依存関係ゼロの純粋な Node.js 24+ ESM）にあります。変更後は `node --test "test/*.test.mjs"` で全テストのパスを確認し、`.\install.bat`（macOS / Linux は `./install.sh`）でローカルプラグインディレクトリへ同期すると、Sidecar が約 `2–3` 秒以内に自動でホットリロードします。
- **シリアライズ制約**：`ui.mjs`、`optical_theme.mjs`、`overview_ui.mjs`、`heatmap_ui.mjs` 内のファクトリ関数は `.toString()` でシリアライズされレンダラーへ注入されます。モジュール外スコープの変数参照や `import` を記述せず、改変時は戻り値の `version` と対応する `get*Script()` ガードを必ずインクリメントしてください。詳細は [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md) をご覧ください。
- **非侵襲的な拡張ルート**：コアファイルを直接書き換えずにカードやフッター要素、CSS を拡張したい場合は、Insights 上部「更新」ポップオーバーから **`dev` チャンネル（`v2.x.x-dev`）** に切り替えると、拡張バス `globalThis.__agyPrismExt` や設定タブのカスタム CSS 上書き機能が利用できます。

### 改変および再配布の許諾条件（GNU GPL-3.0）

- **明示的な許諾**：本プロジェクトは **[GNU GPL-3.0](./LICENSE)** のもとで公開されています。ライセンス条項を遵守する限り、**作者への追加許可を得ることなく**、複製・改変・Fork・個人／商用利用および改変版の再配布を自由に行えます。
- **再配布時の遵守事項**：
  1. **コピーレフト（同一ライセンス）**：本プロジェクトのコードを含む派生物・改変版・再配布パッケージは、全体を **GNU GPL-3.0** で公開し、完全なソースコードを受領者へ提供する必要があります。
  2. **著作権・クレジット表示の保持**：[LICENSE](./LICENSE)、[NOTICE](./NOTICE)、[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) を削除・改ざんせず、上流原作者（`Lumidarin/agy-capsule` の MIT 著作権表示を含む）および **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) の帰属表記を保持してください。
  3. **変更点の明記と公式混同の防止**：変更内容をドキュメントやリリースノートに明記し、本リポジトリや上流原作者の公式版・公認版であるかのような誤認を招く表現は避けてください。独立プラグインとして公開する場合は、更新チャンネル競合を防ぐため `agy-prism-ui/plugin.json` の `name` / `displayName` および `updater.mjs` の `DEFAULT_REPO` の変更を推奨します。
  4. **無保証**：本ソフトウェアは「現状のまま（AS IS）」無保証で提供され、再配布者が自身の改変および配布物に対する責任を負います。

## コントリビューション

Issue や Pull Request を歓迎します。詳細は[コントリビュートガイド](./CONTRIBUTING.md)をご確認ください。

## クレジットおよびサードパーティ表記

1. **由来と非オリジナル表記（IMMO-CHIRON）**：`Agy Prism UI` は **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) による **AI 支援二次開発版**であり、ゼロからのオリジナル作品および上流原作者の公式リリースではありません。
2. **主要アップストリームコードベース — [@Lumidarin](https://github.com/Lumidarin) ([agy-capsule](https://github.com/Lumidarin/agy-capsule), MIT License)**：Sidecar サーバー、SQLite/protobuf 解析エンジン、CDP フッター注入、クォータ／キャッシュ監視、設定・リロード基盤およびインストールスクリプトは `agy-capsule` を基盤に改変しています。元の著作権表示（`Copyright (c) 2026 Lumidarin`）およびライセンス全文は [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) に保持しています。
   - **参考 @z21100644 ([PR #1](https://github.com/Lumidarin/agy-capsule/pull/1))**：多言語対応、パネル視覚調整、クリック固定、生成指標と速度エフェクト、各種アラート設計。
   - **参考 @Krwaby123 ([PR #2](https://github.com/Lumidarin/agy-capsule/pull/2))**：クォータ列整列および自動翻訳による崩れ防止。
3. **Optical UI デザイン着想 — [@RMvdesi](https://github.com/RMvdesi) ([obsidian-prism](https://github.com/RMvdesi/obsidian-prism), GPL-3.0-only)**：光学パレット、スモークガラス質感、Gemini プリズムハロー、フェードモーションおよびコード折りたたみ UI を参考に [optical_theme.mjs](./agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs) にクリーンルーム実装しました。
4. **Insights ヒートマップ着想 — [@rayeesoft](https://github.com/rayeesoft) ([context-lens](https://github.com/rayeesoft/context-lens), MIT License)**：52 週アクティビティヒートマップとコスト内訳表示を参考に [heatmap.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs) および [heatmap_ui.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs) に独立実装しました。
5. **AI 支援とコードレビュー**：
   - **Google Antigravity (Gemini)**：コア改変、Optical UI / Insights / Overview Telemetry のクリーンルーム実装、テストおよびリポジトリ整備を支援。
   - **OpenAI Codex / ChatGPT**：冗長性・競合状態・エッジケース堅牢性の独立コードレビューを実施。
   - **MiniMax**：CSS スタッキングやレイアウト細部、ライフサイクル解放、エッジケースの静的セカンドオピニオンレビューを実施。

## License

[GNU GPL-3.0](./LICENSE) — `Copyright (C) 2026 IMMO-CHIRON`

本派生物全体は **GNU General Public License v3.0 (GPL-3.0)** でライセンスされており、`Lumidarin/agy-capsule` 由来の MIT ライセンスコードを含みます。詳細は [NOTICE](./NOTICE) および [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) をご覧ください。
