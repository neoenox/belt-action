# Web ChatGPT adversarial review — round 11 (2026-12-22)

Subject: GitHub repository URL integration (`https://github.com/neoenox/belt-action`, main @ 2b31c6b). Focus: remaining uncovered areas (balance/AI, page lifecycle, preview accessibility, test quality).
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

Verdict: MAJOR — 公開前に修正・確認すべき問題あり

対象は main @ 2b31c6b。指定されたコミットのソースを直接確認しました。過去10ラウンドの修正済み事項は、明確な再発証拠がない限り指摘対象から除外しています。

現時点で確認できた重要な問題は、ビルド成果物における敵プレビューの欠落と、ページ終了時のリソース解放がページ間で統一されていないことです。

ゲームバランスについては、数値が好みの問題であるだけのものは不具合扱いしません。

訂正： 詳細確認後、最終判定は MAJOR ではなく MINOR です。ビルド構成上、敵プレビューが開発用ページである可能性を考慮しました。

指摘一覧
1. [MINOR] タッチ操作ボタンと必殺ゲージが重なる

場所：src/game/game.css:947-965, 1168-1175, 1394-1420

確認済みのCSS上の問題

根拠

.special-gauge は z-index: 5。

720px以下では bottom: 78px。

タッチ操作領域は z-index: 3、画面下部に固定。

攻撃ボタンは3列配置で6個、つまり2段になる。
raw.githubusercontent.com
+1

再現

タッチ端末、または開発者ツールで coarse pointer を有効化。

横幅720px以下にする。

ゲームを開始する。

右側の攻撃ボタン上段（踏み込み・肘打ち・必殺）付近を確認する。

必殺ゲージが攻撃ボタン領域に重なり、操作表示を視覚的に覆います。

最小修正

ゲージとタッチ操作領域の配置を分離してください。ゲージの bottom を固定値で調整するより、タッチ操作領域の実際の高さを考慮した配置が望ましいです。

2. [MINOR] enemy-preview.html が本番ビルドに含まれない

場所：vite.config.ts:9

確認済み

根拠

Viteのビルド入力は以下の2ページだけです。

index.html

viewer.html

一方、enemy-preview.html はリポジトリのルートに存在します。
raw.githubusercontent.com
+1

再現

Bash
npm run build

その後、生成された dist/ に enemy-preview.html が存在しないことを確認します。

本番環境で /enemy-preview.html にアクセスすると、通常は404になります。

最小修正

本番でも敵プレビューを利用する仕様なら、Rollupの入力に追加してください。

開発専用ページなら、現状でも意図的な構成として問題ありません。ただし、その場合は開発専用であることを明記してください。

3. [MINOR] 敵プレビューのアクセシビリティ情報が不足

- 場所：enemy-preview.html:1-12

根拠

viewer.html には lang="ja" とcanvasの aria-label がありますが、敵プレビューには両方ありません。
raw.githubusercontent.com
+1

再現

スクリーンリーダーで /enemy-preview.html を開き、3Dモデルのcanvasに移動します。

canvasにモデルの説明がありません。

最小修正

HTML
<html lang="ja">
HTML
<canvas
  role="img"
  aria-label="不良キャラクターの3Dモデルプレビュー"
></canvas>
2. ゲームロジックの検証結果

検証対象

	

判定




ウェーブ進行

	

重大な不具合を確認できず




敵の移動・ターゲティング

	

重大な不具合を確認できず




掴み・投げ

	

基本的な状態遷移は整合




無敵時間

	

複数敵の同時攻撃を抑制する実装




必殺ゲージ

	

上限・消費・撃破ボーナスを実装




プレイヤーノックバック

	

最終位置をステージ境界で制限




ステージ境界

	

ウェーブごとのアリーナ制限あり

特に以下は確認しました。

src/game/sim.ts:270-314：被弾時の状態リセットとノックバック。

src/game/sim.ts:497-535：敵の攻撃判定と掴み成立。

src/game/sim.ts:538-563：連撃の2段目と投げ処理。

src/game/sim.ts:615-631：掴み状態の異常終了に対する解放処理。

src/game/sim.ts:638-670：ヒットストップとシミュレーション更新順序。

現状、ここから新たに BLOCKER / MAJOR と断定できる欠陥は見つけていません。

3. ページ・リソースライフサイクル

対象

	

確認結果




src/preview/main.ts

	

pagehideでHit FXとStageを解放




src/preview/scene.ts

	

OrbitControlsとRendererのdisposeあり




BFCache

	

persisted を確認して破棄を回避




src/preview/enemyPreview.ts

	

通常表示モードにpagehide処理あり




filmstripモード

	

明示的なpagehide処理なし




ゲーム本体

	

Viewにdispose実装あり

BFCacheについては、shouldDisposeOnPageHide() が persisted === true の場合にリソースを破棄しない設計になっています。これは正しい方向です。
raw.githubusercontent.com
+3

filmstripモードの明示的な解放処理がない点は確認しました。ただし、ページ破棄時にはブラウザ側でもWebGLコンテキストが破棄されるため、これだけで実害のあるリークとは断定しません。

ゲーム本体の view.dispose() は実装されていますが、通常のページ遷移で明示的に呼び出す処理は今回確認できませんでした。BFCache復帰時の破損も確認できていません。

4. テスト品質

tests/sim.test.ts は、単に関数の戻り値を見るだけではなく、HP、攻撃状態、敵の位置、イベント発生まで検証しています。

有効なテスト例：

ウェーブ進行とクリア。

攻撃のリーチと方向判定。

敵の同時攻撃と無敵時間。

掴み中の移動・攻撃禁止。

投げのダメージとノックバック。

敵の攻撃選択。

raw.githubusercontent.com
+2

確認できたテスト上の弱点

tests/sim.test.ts:117-153

ウェーブ進行テストでは敵のHPと行動状態を直接書き換えて撃破を再現しています。また次のウェーブへの移動も triggerWave() でプレイヤー座標を直接変更しています。

したがって、このテストだけでは以下の一連の動作は保証されません。

実際の攻撃で敵を撃破する。

ウェーブが解除される。

プレイヤーが次のトリガー地点まで移動する。

次の敵が正しく出現する。

最小修正： 実際の攻撃と移動だけを使うウェーブ進行の統合テストを1本追加してください。

なお、jsdomを使用する追加テスト群については、今回取得できたファイルだけでは全件を確認できませんでした。vite.config.ts のデフォルト環境は node です。jsdomテストが実ブラウザのBFCache、WebGL、CSSレイアウトまで検証しているとは判断できません。

5. 見落としの可能性

実端末でのタッチ操作の重なりは、ブラウザの実画面での最終確認が必要。

BFCacheの実際の復帰動作は、Chromeでの往復ナビゲーションによる検証が必要。

enemy-preview.html が本番公開対象なのか開発専用なのかは、仕様上未確定。

jsdomテスト全体とCI実行結果は未確認。

最終評価

公開を止めるほどのゲームロジック・セキュリティ欠陥は今回確認できませんでした。

修正優先順位は次のとおりです。

タッチ操作と必殺ゲージの重なり。

敵プレビューの本番ビルド対象を明確化。

敵プレビューのアクセシビリティ。

実戦形式のウェーブ進行テスト追加。

それ以外のゲームシミュレーションについては、今回の調査範囲で新たな重大指摘を追加する根拠はありません。