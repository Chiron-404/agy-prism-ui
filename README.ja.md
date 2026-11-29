# Agy Prism UI (`agy-prism-ui` · Dev)

<p align="left">
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases"><img src="https://img.shields.io/badge/Channel-Dev-7c3aed?style=flat-square" alt="Channel: Dev" /></a>
  <a href="https://github.com/Chiron-404/agy-prism-ui/releases/latest"><img src="https://img.shields.io/github/v/release/Chiron-404/agy-prism-ui?style=flat-square&color=2563eb&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/UI%20Languages-%E7%AE%80%E4%B8%AD%20%C2%B7%20%E7%B9%81%E4%B8%AD%20%C2%B7%20EN%20%C2%B7%20%E6%97%A5%E6%9C%AC%E8%AA%9E-6366f1?style=flat-square" alt="UI Languages: Simplified Chinese, Traditional Chinese, English, Japanese" />
  <a href="https://github.com/Chiron-404/agy-prism-ui/actions/workflows/test.yml?query=branch%3Adev"><img src="https://img.shields.io/github/actions/workflow/status/Chiron-404/agy-prism-ui/test.yml?branch=dev&style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-0f172a?style=flat-square" alt="License: GPL-3.0" /></a>
</p>

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en.md) | **日本語** | [更新履歴](./CHANGELOG.md)

> [!TIP]
> **現在のブランチ：開発版チャンネル（`dev` · `v2.x.x-dev`）**
> 本ブランチは安定版の全機能（4 言語 UI ＆ 3 チャンネルホットアップデーター含む）に加え、**サイドバー「設定」タブ**、**ランタイム拡張バス**、および **高度なカスタマイズ API** を解放しています（既定の更新チャンネル：`dev`）。
> - 安定版へ戻る：**[`main`（安定版 `stable`）](https://github.com/Chiron-404/agy-prism-ui/tree/main)**
> - プレビュー版へ：**[`preview`（プレビュー版 `preview`）](https://github.com/Chiron-404/agy-prism-ui/tree/preview)**

> [!NOTE]
> **由来・非オリジナル声明およびクレジット（IMMO-CHIRON · GPL-3.0）**
> 本リポジトリは **IMMO-CHIRON** ([@Chiron-404](https://github.com/Chiron-404)) が AI 支援のもと二次開発・メンテナンスを行う派生物であり、**ゼロから作成されたオリジナル作品ではありません**：
> - **主要アップストリームコードベース**: [@Lumidarin](https://github.com/Lumidarin) 氏の **[agy-capsule](https://github.com/Lumidarin/agy-capsule)**（MIT License）をベースに拡張・改変（SQLite/protobuf テレメトリ解析、CDP フッターカプセル注入、クォータ／キャッシュ監視、インストールスクリプトを含む）。
> - **Optical UI デザイン着想**: ライト／ダーク光学パレット、スモークガラス質感、Gemini プリズムハローおよびフェードモーションは [@RMvdesi](https://github.com/RMvdesi) 氏の **[obsidian-prism](https://github.com/RMvdesi/obsidian-prism)**（GPL-3.0）を参考にクリーンルーム再実装しました。
> - **Insights ヒートマップ着想**: ホームのアクティビティバーと 52 週トークンヒートマップの表現は [@rayeesoft](https://github.com/rayeesoft) 氏の **[context-lens](https://github.com/rayeesoft/context-lens)**（MIT License）に着想を得て独立実装しました。
>
> 本プロジェクトは非公式のコミュニティ派生物であり、**各原作者による公式版・公認版ではありません**。全体として **[GNU GPL-3.0](./LICENSE)** のもとで公開され、元の著作権表示は [NOTICE](./NOTICE) および [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) に保持されています。

Antigravity Desktop 向けの **Optical UI**（ライト／ダーク光学パレット、半透明ガラス表現、Gemini プリズムハロー、ストリーミングフェードイン）、**Insights**（ホーム 14 日／84 日アクティビティバー、52 週ダッシュボード、会話別トークン統計）、**Overview Telemetry** ドロワー、および **Prism Lens**（コンポーザーフッターのリアルタイムテレメトリレンズ：コンテキスト使用率、モデルルーティング内訳、クォータ、キャッシュ状態、生成速度）を提供します。レンズにホバーすると詳細ポップオーバーが表示され、コンテキストレンズをクリックすると右側の Overview Telemetry パネルを展開できます。

## Dev チャンネル限定機能

`main` 安定版の全機能に加え、`dev` ブランチでは二次開発・高度なカスタマイズ用の機能を利用できます：

- **Extensions サイドバー「設定」タブ**：`… → Extensions → Agy Prism UI` に「統計／設定」切り替えタブを復活させ、4 言語選択、光学テーマ、コンテキスト列順序、3 チャンネル更新操作、Dev 設定を一元管理します。
- **ランタイム拡張バス（`globalThis.__agyPrismExt` · v1）**：コアコードを改変せずに UI 要素やフックを登録し `dispose()` でクリーンアップ可能（`registerLens`、`registerOverviewSection`、`registerHeatmapTheme`、`registerStyle`、`onSnapshot`、`onHeatmap`、`unregister`、`list`）。
- **高度なカスタマイズ（`dev_config.mjs`）**：カスタム `custom.css` のホット注入（上限 64 KB）、`overviewWidthPx`（`320–520px`）、`uiFontScale`（`0.85–1.25`）および拡張機能の有効化トグルに対応。
- **AI 開発プロンプト ワンクリックコピー**：設定画面の「AI 開発プロンプトをコピー」ボタンから、現在の導入パス・拡張 API 仕様・ホットリロード手順付きプロンプトを即座に取得できます。

## 主な機能

- **Optical UI**：ライト（`Frost`・`Ivory`）およびダーク（`Noir`・`Graphite`）光学パレット、スモークガラス面、入力・実行連動の Gemini プリズムハロー、スムーズなストリーミングフェードイン、スティッキー／折りたたみ可能なコードブロックツールバー。
- **Insights アクティビティダッシュボード**：ホーム用のコンパクトな 14 日／84 日アクティビティバー、52 週ヒートマップ（日別リクエスト数・思考トークン・推定コストポップオーバー付き）、サイドバー会話ホバーでのトークン内訳表示。
- **Overview Telemetry（`Overview → Telemetry`）**：フッターのコンテキスト／速度レンズをクリックすると右側の Overview パネルを切り替えて `Telemetry` ドロワー（ネイティブ `320px` 幅を維持）を展開し、ステップ別モデルルーティング、コンテキスト／キャッシュ内訳、圧縮・TPS 推移グラフ、展開可能な **ターン履歴／リクエスト履歴** を確認できます。
- **Prism Lens（フッターリアルタイムレンズ）**：ステップモデル（Active モデル、思考強度 `Low` / `Medium` / `High` / `XHigh` / `auto`、Orchestrator `Plan` / `Execute` / `Direct` 内訳）、コンテキスト＆速度、クォータ、エラー分類の 4 種レンズで構成され、狭い幅でも見切れを防ぐ 4 段階フォールバックを備えています。
- **4 言語 UI ＆ 3 チャンネルホットアップデーター**：**简体中文 / 繁體中文 / English / 日本語** に完全対応し、Insights 上部の「外観」ポップオーバーからリアルタイムで言語を切り替えられます。さらに **安定版 (`stable`) / プレビュー版 (`preview`) / 開発版 (`dev`)** の 3 チャンネル自動・ワンクリック更新を内蔵しています。

## コンテキストと生成速度

コンテキスト使用率、キャッシュヒット率、キャッシュ状態（上限は現在の会話・モデルに応じて自動取得）を表示します。

- **キャッシュ期限アラート**：前回のターンから 3 分で黄色、4 分で赤色に変化して `Cache` 期限切れを通知し、パネル内のキャッシュ行も連動します。
- **コンテキスト過負荷アラート**：コンテキスト使用率が 75% 超で黄色、90% 超で赤色表示になります。
- **生成速度とインジケーター**：直近完了リクエストの速度（`tok/s`）を表示します。生成中は呼吸ドットが速度に応じて色変化し（10 tok/s 未満は赤、10 以上 25 未満は黄、25 以上は緑）、完了後 15 秒間色を保持してからグレーに戻ります。
- **コンテキスト内訳・直近リクエスト・ターン統計**：コンテキストを `Turn0` / `Read` / `Think` / `Write` の 4 区分で数値と割合表示し、直近リクエスト所要時間（例：`4.5s–8.6s`）やターン累計値も確認できます。

## クォータ

該当モデルプールの 5 時間・週間残量とリセットカウントダウンを表示し、現在使用中のモデルプールを強調表示して存在しないクォータ枠を非表示にします。

**Vertex AI（Google Cloud 従量課金）**：サブスクリプション枠が返されず Cloud 従量課金アカウントと判定された場合、クォータレンズ全体を自動的に非表示にします。

## エラー通知

リクエスト失敗時のみエラーレンズが自動表示され、ホバー／クリックで生のエラー内容と分類（クォータ枯渇、レート制限 `429`、切断、認証エラー、サーバービジー、不明）を確認できます。

## サイドバー統計

会話ヘッダーの **… → Extensions → Agy Prism UI** から開くサイドバーで、会話全体の**統計**ビューを確認できます。

## インストール方法

1. リポジトリをダウンロードまたは取得し、ルートディレクトリで対応スクリプトを実行します：

   | 操作 | Windows | macOS / Linux |
   |---|---|---|
   | インストール | `install.bat` | `sh install.sh` |
   | 更新 | `update.bat` *(先に最新コードを取得)* | `sh update.sh` *(先に最新コードを取得)* |
   | アンインストール | `uninstall.bat` | `sh uninstall.sh` |

   インストール・更新時はプラグインが <code>~/.gemini/config/plugins/agy-prism-ui</code>（Windows では <code>%USERPROFILE%\.gemini\config\plugins\agy-prism-ui</code>）に同期されます。
2. Antigravity の **Plugins** パネルで **Agy Prism UI** を有効化します。
3. 会話ヘッダーの **… → Extensions → Agy Prism UI** を開きます。

更新後はプラグイン側が自動で再起動し、サイドバーへ再接続します。

### デバッグポートの有効化（UI 注入 ＆ Prism Lens）

**Optical UI、Insights、Overview Telemetry、Prism Lens** は Antigravity のローカルリモートデバッグポート（CDP）経由で UI に注入されます。既定ではこのポートは無効のため、未設定時は「サイドバー統計」のみ利用可能となり上部に案内が表示されます。

- **Windows インストーラー案内**：`install.bat` または `update.bat` 実行時、ショートカットにフラグが無ければ自動追加を確認するプロンプトが表示されます（Enter で続行）。
- **Windows 一括スクリプト**：後から設定する場合はリポジトリルートで以下を実行し、デスクトップ・スタートメニュー・タスクバーの Antigravity ショートカットに `--remote-debugging-port=0` を追加できます（`-Undo` で解除）：

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\enable-cdp.ps1
  ```
- **手動設定**：Windows のショートカット「プロパティ → リンク先」末尾に ` --remote-debugging-port=0` を追記するか、macOS では `open -a Antigravity --args --remote-debugging-port=0` で起動します。

> **セキュリティ上の注意**：このポートはローカルループバック（`127.0.0.1`）のみで待ち受け、LAN や外部ネットワークへ公開されません。有効化中はローカル上の他プロセスからも Antigravity ウィンドウの検査・操作が可能になります。

### トラブルシューティング

- **フラグ設定後も UI が反映されない場合**：Antigravity を**完全に終了**し、フラグ付きショートカットから再起動してください。`antigravity://` リンク起動、エクスプローラーの右クリック起動、Antigravity 本体自動更新後の再起動、インストーラーによるショートカット再作成時はフラグが付かないため、`enable-cdp.ps1` を再実行してください。
- **Windows で Antigravity のインストール先を移動した場合**：新しい場所から Antigravity を一度起動した後、`update.bat` を実行して起動パスを再登録してください（別途 Node の導入は不要です）。

## 指標定義

- **生成速度** = 総出力 ÷（TTFT + ストリーミング時間）。最初のトークン待機時間を含みます。
- **直近リクエスト**はターン全体ではなく直近 1 回のモデル呼び出しを対象とし、欠損時は `—` を表示します。
- **ターン統計**は最新の送信ユーザーメッセージから集計され、キュー待機やツール実行時間を含みます。
- **キャッシュ期限アラートは目安です**：3 分警告・4 分期限切れの判定はローカルの時間経過に基づく推定値であり、実際のキャッシュ命中とは異なる場合があります。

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

ブラウザ回帰テストは任意です。Playwright と Chromium を導入した環境では `node test/browser-regressions.mjs` を実行できます。設計制約および AI コーディングエージェント向けプロンプトは [AI_DEV_GUIDE.md](./AI_DEV_GUIDE.md) を参照してください。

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
2. **主要アップストリームコードベース — [@Lumidarin](https://github.com/Lumidarin) ([agy-capsule](https://github.com/Lumidarin/agy-capsule), MIT License)**：Sidecar サーバー、SQLite/protobuf 解析エンジン、CDP フッターカプセル注入、クォータ／キャッシュ監視、設定・リロード基盤およびインストールスクリプトは `agy-capsule` を基盤に改変しています。元の著作権表示（`Copyright (c) 2026 Lumidarin`）およびライセンス全文は [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) に保持しています。
   - **参考 @z21100644 ([PR #1](https://github.com/Lumidarin/agy-capsule/pull/1))**：多言語対応、パネル視覚調整、クリック固定、生成指標と速度エフェクト、各種アラート設計。
   - **参考 @Krwaby123 ([PR #2](https://github.com/Lumidarin/agy-capsule/pull/2))**：クォータ列整列および自動翻訳による崩れ防止。
3. **Optical UI デザイン着想 — [@RMvdesi](https://github.com/RMvdesi) ([obsidian-prism](https://github.com/RMvdesi/obsidian-prism), GPL-3.0-only)**：光学パレット、スモークガラス質感、Gemini プリズムハロー、フェードモーションおよびコード折りたたみ UI を参考に [optical_theme.mjs](./agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs) にクリーンルーム実装しました。
4. **Insights ヒートマップ着想 — [@rayeesoft](https://github.com/rayeesoft) ([context-lens](https://github.com/rayeesoft/context-lens), MIT License)**：52 週アクティビティヒートマップとコスト内訳表示を参考に [heatmap.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs) および [heatmap_ui.mjs](./agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs) に独立実装しました。
5. **AI 支援とコードレビュー**：
   - **Google Antigravity (Gemini)**：コア改変、Optical UI / Insights / Overview Telemetry のクリーンルーム実装、テストおよびリポジトリ整備を支援。
   - **OpenAI Codex / ChatGPT**：冗長性・競合状態・エッジケース堅牢性の独立コードレビューを実施。

## License

[GNU GPL-3.0](./LICENSE) — `Copyright (C) 2026 IMMO-CHIRON`

本派生物全体は **GNU General Public License v3.0 (GPL-3.0)** でライセンスされており、`Lumidarin/agy-capsule` 由来の MIT ライセンスコードを含みます。詳細は [NOTICE](./NOTICE) および [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) をご覧ください。
