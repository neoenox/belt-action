# Web ChatGPT adversarial review — round 10 (2026-12-22)

Subject: GitHub repository URL integration (`https://github.com/neoenox/belt-action`, main @ 2b700e8). Focus: newly merged touch controls, DOM tests, VRB grounding test and FX pooling/stats.
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

Verdict: CHANGES REQUIRED

The round 10 changes contain at least two substantive test-coverage defects and a touch-input correctness issue. The new tests exercise parts of the implementation, but they do not validate several of the behaviours their names and comments imply.

The most important distinction: the touch-input tests do not exercise real pointer capture or multi-pointer behaviour, and the VRM grounding test does not calculate the skinned vertex positions rendered by Three.js.

Review scope: the requested main snapshot, identified as 2b700e8. I inspected the supplied raw GitHub source paths. Findings below distinguish directly demonstrated defects from coverage gaps.

指摘一覧
1. [MAJOR] 同じ移動ボタンへの複数タッチで入力が早期解除される

場所: src/game/input.ts:41, 85, 91–92

touchHeld tracks directions using a Set<TouchDirection>, not active pointer IDs.

再現手順:

左移動ボタンを指Aで押す。

同じ左移動ボタンを指Bでも押す。

指Aを離す。

指Bは押したままなのに input.read().left が false になる。

指Aの pointerup が touchHeld.delete('left') を実行するため、指Bの押下状態まで消えます。

これは複数指操作を許すタッチUIで実際に発生する入力状態の破損です。

最小修正: direction ごとに active pointer ID を保持する。pointerdown で ID を追加し、対応する pointerup / pointercancel / lostpointercapture でその ID だけを削除する。方向入力は対応する ID が1つ以上存在するときだけ有効にする。

2. [MAJOR] hudDom.test.ts が Pointer Capture をテストしていない

場所: tests/hudDom.test.ts:9–11, 39–56

テストの pointer() は以下のイベントを生成しています。

TypeScript
new Event(type, { bubbles: true, cancelable: true })

これは PointerEvent ではありません。

そのため、実際の pointer 操作に必要な pointerId がありません。input.ts の setPointerCapture(event.pointerId) は失敗して catch に入ります。

つまり、テストが成功しても以下は検証されていません。

Pointer Capture が成立すること

指をボタンの外に移動しても押下が維持されること

lostpointercapture で正しく解除されること

複数 pointer の独立した押下・解除

再現: 現行テストを実行すると、Pointer Capture が一度も成功しない状態でもタッチ入力テストが通ります。

最小修正:

PointerEvent を使用し、異なる pointerId を設定する。

setPointerCapture / releasePointerCapture をモックして呼び出しを検証する。

pointer capture 後のボタン外への移動と解除をテストする。

同一方向ボタンへの2本指操作を回帰テストに追加する。

なお、現在のテストは移動と攻撃の基本的な入力経路自体は実行しています。全面的に無意味なテストではありませんが、ブラウザ上のタッチ挙動を保証するテストにはなっていません。

3. [MAJOR] VRM grounding test が実際のスキニング後の足位置を検証していない

場所: tests/vrmGrounding.test.ts:70–76, 77–107

このテストは GLB の POSITION、JOINTS_0、WEIGHTS_0 を読み込んでいます。しかし、最終的な足のワールド座標を計算していません。

具体的には、

TypeScript
pos[i]![1] * scale + innerOffsetY

で判定しています。

これはメッシュのローカル頂点座標にスケールとオフセットを適用した値です。

実際の Three.js のスキニングでは、少なくとも以下が関係します。

Skin の inverse bind matrices

Skeleton の bone world transforms

Mesh / node の world transform

頂点の複数 joint weight による変形

現在の実装は最大 weight の joint だけを選択し、weight が0.5以上の頂点に限定しています。残りの weight を含むスキニング後の位置を評価していません。

再現: inverse bind matrix や bone の rest transform を変更し、実際の足位置が変わるモデルを用意しても、このテストはそれらの変化を適切に検出できません。

最小修正:

GLTFLoader で実際の VRM をロードし、Skeleton の bind 状態を反映させて SkinnedMesh.applyBoneTransform() 相当の計算を行い、足底頂点のワールド座標を検証してください。

WebGL コンテキストを使わない方針は維持できます。重要なのは、実際のスキニング計算をテストすることです。

4. [MAJOR] 非表示のタッチボタンが操作可能な状態に残る

場所: src/game/game.css:1338–1343, 1352–1355

非プレイ中のゲートは次の指定です。

CSS
body:not([data-screen="playing"]) .touch-controls {
  opacity: 0;
  pointer-events: none;
}

しかし、その子要素には別途、

CSS
.touch-controls__move,
.touch-controls__attacks {
  pointer-events: auto;
}

が指定されています。

CSS の pointer-events: none は、子孫が pointer-events: auto を指定することまで禁止しません。

また opacity: 0 は要素をフォーカス順序から除外しません。

したがって、タイトル画面・ゲームオーバー画面でタッチコントロールを不可視にしても、子ボタンがポインター操作やキーボードフォーカスの対象になり得ます。

再現手順:

coarse pointer 環境でタイトル画面を開く。

タッチコントロールが透明になっていることを確認する。

開発者ツールで各子ボタンの pointer-events と opacity を確認する。

Tab キーでフォーカス可能な要素を順番に移動する。

最小修正:

非プレイ中は touch-controls に inert を設定する。

プレイ開始時に解除する。

必要に応じて visibility: hidden も併用する。

非プレイ中のボタンにフォーカスが残らないことをテストする。

親要素の CSS だけで操作不能にしたと判断するのは不十分です。

5. [MINOR] HUD のフォーカス復帰に古い requestAnimationFrame が残る

場所: src/game/hud.ts:99–100, 134–135

問題は以下です。

TypeScript
requestAnimationFrame(() => overlayButton.focus({ preventScroll: true }));

このコールバックは実行時点の state.phase を確認しません。

再現手順:

clear または gameover に遷移する。

requestAnimationFrame のフォーカス処理が実行される前に、Enter / R でリトライする。

applyPhase() が playing に切り替わり、canvas にフォーカスを移す。

古い RAF コールバックが実行される。

playing 中なのに overlay-button にフォーカスが戻る。

playing 中の overlay は aria-hidden="true" なので、非表示かつアクセシビリティツリーから隠された要素にフォーカスが移る可能性があります。

最小修正:

TypeScript
requestAnimationFrame(() => {
  if (state.phase !== 'playing') {
    overlayButton.focus({ preventScroll: true });
  }
});

より確実には RAF ID を管理し、playing 遷移時に古いフォーカス処理をキャンセルしてください。

テスト上の問題: hudDom.test.ts:17–20 は RAF を同期実行するモックです。このため、古い RAF が後から実行される競合を検出できません。

FX pooling / stats の確認

現時点で、プールの再利用処理に確実な表示破損や二重解放は確認できませんでした。

確認した内容:

対象

	

判定

	

根拠




Bolt pool

	

問題を確認できず

	

acquire / release が対になっている




Bolt geometry

	

問題を確認できず

	

再利用時に drawRange を更新




Ring material pool

	

問題を確認できず

	

色・opacity を再設定




Pillar material pool

	

問題を確認できず

	

色・opacity を再設定




Pool 上限

	

問題を確認できず

	

各 pool 最大24




Reset

	

問題を確認できず

	

active 配列を空にして pool に返却




Dispose

	

問題を確認できず

	

reset 後に各 pool のリソースを dispose




stats()

	

限定的

	

active / pooled / GPU geometry・texture を取得

特に src/game/view.ts:1542–1647 は、reset と dispose の順序が適切です。reset で再利用可能なリソースを pool に戻し、dispose で pool 内のリソースを破棄しています。

ただし、stats() の GPU カウントは material 数を示しません。また、GPU リソースの総数と pool の内訳を完全に説明するものではありません。性能リークの検証には、一定条件での反復実行と、終了後の renderer.info.memory の推移を比較する必要があります。

Asset URL resolution
問題を確認できず

対象: src/assetUrl.ts:3–5, src/main.ts:26–37, vite.config.ts:3

確認結果:

Vite の base: './' と整合している。

BASE_URL を assetUrl() に渡している。

/ 始まりのパスも正規化される。

VRM のロード URL は /models/aaa.vrm 固定ではない。

今回確認した範囲では、サブディレクトリ配信を壊す新しい問題は見つかりませんでした。

ただし、GitHub Pages 等への実際のデプロイ・取得確認は実施していません。

見落としの可能性・検証限界

GitHub の raw main ファイルを取得して静的レビューしましたが、取得時点の main が指定 SHA 2b700e8 と一致することは独立に確認できていません。

Vitest を実行していません。テストの実行結果は未確認です。

実機 Android / iOS の Pointer Capture 動作は未確認です。

WebGL 実行環境での長時間 FX 負荷試験は未実施です。

tests/vrmGrounding.test.ts は GLB の実データを読むものの、Three.js の実際のスキニング結果との一致は未検証です。

修正優先順位

順位

	

指摘

	

優先度




1

	

同一方向への複数タッチで入力解除

	

MAJOR




2

	

非表示タッチボタンの操作・フォーカス制御

	

MAJOR




3

	

VRM grounding test の検証不足

	

MAJOR




4

	

Pointer Capture テストの欠落

	

MAJOR




5

	

HUD の古い RAF によるフォーカス競合

	

MINOR

最終判定: CHANGES REQUIRED。

今回の中心的な問題は、タッチ入力の状態管理とテストの実効性です。FX pooling と asset URL resolution は、確認した範囲では修正必須の回帰を特定できませんでした。

まず pointer ID 単位の入力管理と、非プレイ時の inert 制御を修正し、その後 PointerEvent を使った回帰テストを追加するのが妥当です。

良い点: FX の pool 上限、reset 時の回収、dispose 時の破棄は整理されており、今回確認した範囲では明確な二重解放を発見していません。

参照した主要ファイル:

input.ts

game.css

hudDom.test.ts

vrmGrounding.test.ts

view.ts

hud.ts