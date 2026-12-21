# Web ChatGPT adversarial review — round 5 (2026-12-21)

Subject: current state after round-4 fixes (#43). Focus: FX lifecycle, sim/view ordering, viewer overlays, edge cases.
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

判定：条件付き PASS — MAJOR 1件、その他は確認できず

提示された範囲では、view.ts の動的FXについて、通常終了時の破棄と reset() 時の配列・シーンからの除去は概ね対応しています。明確に再現可能な問題は、プレビュー側の Back/Forward Cache（BFCache）復帰時にヒットエフェクトが復旧しないことです。

MAJOR
1. BFCacheから復帰するとプレビューのヒットエフェクトが消失する

場所: src/preview/main.ts — window.addEventListener('pagehide', () => hitFx.dispose())

問題

pagehide はページが破棄される場合だけでなく、BFCacheに保存される場合にも発火します。

このハンドラは発火時に以下を実行します。

reset() により既存のエフェクトを除去

starGeo、ringGeo、shockGeo など共有Geometryを破棄

scene.remove(group) によりエフェクト用GroupをSceneから除去

しかし、BFCacheから復帰した際に createHitFx() を再実行する処理は提示範囲にありません。復帰後も元の hitFx が使われるなら、spawn() が生成したエフェクトはSceneに追加されていないGroupに入り、表示されません。共有Geometryも破棄済みです。

再現手順

プレビューを開く。

ブラウザで別ページへ移動する。

ブラウザの戻る操作でプレビューへ復帰する。

コンボを再生し、ヒットエフェクトを発生させる。

復帰前と同じエフェクトが表示されるか確認する。

※ BFCacheが実際に使用されたかはブラウザ・遷移条件に依存します。

最小修正

pagehide の PageTransitionEvent.persisted を確認し、BFCache保存時には破棄しないでください。

TypeScript
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) hitFx.dispose();
});

復帰時に再生成する設計でも構いませんが、その場合は既存参照の差し替えとイベント処理の接続も必要です。

追加テスト

hitFx_bfcache_restore.test.ts

pagehide の persisted: true ではFXを破棄しない。

復帰後に spawn() したFXがSceneに追加され、表示可能な状態である。

hitFx_pagehide_dispose.test.ts

persisted: false ではFXを破棄する。

MINOR
2. ヒットエフェクトの乱数が再生結果を非再現にする

場所: src/preview/hitFx.ts — spawn() 内の Math.random()

問題

シャードの角度・速度・回転・スケールや、Spark全体の回転に Math.random() を使用しています。

これはゲームシミュレーションの決定性を壊すものではありません。しかし、同一コンボを再生してもヒットエフェクトの見た目は毎回変わります。プレビューで映像を比較したり、同じ状態を再現して不具合を調べたりする用途では再現性がありません。

再現手順

同じコンボを複数回再生する。

同じヒット箇所のシャードの方向・分布を比較する。

再生ごとに異なることを確認する。

最小修正

乱数生成関数を createHitFx() に注入できるようにし、テスト・再現確認時は固定Seedの乱数生成器を渡してください。通常再生ではランダム生成を維持して構いません。

追加テスト

- hitFx_seeded_random.test.ts

同じSeed・同じ入力で同一のシャード配置になる。

異なるSeedでは配置が変わる。

未確認・判定保留

以下は今回の提示コードだけでは欠陥と断定できません。

対象

	

判定

	

理由




view.ts のSpark / Slash / Trail / Ring / Pillar / Bolt

	

欠陥確認できず

	

通常終了と reset() で配列から除去し、動的Material・Geometryを破棄している




HitLightのプール

	

欠陥確認できず

	

固定プールで再利用し、reset() で強度をゼロにしている




view.dispose()

	

一部未確認

	

提示範囲外で生成されたScene内リソースの所有権・破棄状況までは確認できない




update() とイベント処理順

	

欠陥確認できず

	

イベント処理後にFX更新する構造自体は確認できるが、ゲームループとの全フレーム整合性は実行検証が必要




コンボ再生中のBanner / Flash / Finish再発火

	

判定保留

	

flashFor() 以降のイベント接続・再発火処理が提示されていない




hitFx.dispose() の二重呼び出し

	

判定保留

	

二重破棄時の呼び出し経路とThree.js側の影響を実行確認していない

追加で必要な回帰テスト

ラウンド4の修正確認を含め、最低限以下は独立して検証してください。

テスト名

	

捕捉対象




view_reset_during_finish.test.ts

	

Finish演出中のリセット後に古いFX・バナーが残らない




view_reset_during_special.test.ts

	

Special演出中のリセット後に旧演出が再表示されない




view_repeated_finish.test.ts

	

Finishの連続発生で演出状態・リソースが破綻しない




view_fx_repeated_spawn_reset.test.ts

	

大量発生と連続リセットで動的リソースが残留しない




sim_hitstop_wave_clear.test.ts

	

Hitstop中にWave更新・クリア判定が誤進行しない




sim_boss_second_strike.test.ts

	

2段目攻撃の距離・向き・被弾状態の境界




sim_grab_interrupt.test.ts

	

Grab中の敵消滅・被弾・中断で拘束が残らない




sim_special_gauge_boundary.test.ts

	

ゲージ99/100/101相当の境界とSpecial発動条件




input_blur_edges.test.ts

	

フォーカス喪失時に移動・攻撃・決定入力が残留しない

最終判断: 提示範囲では、通常プレイ中のFX破棄に重大な欠陥は確認できません。ただし、BFCache復帰時のFX消失は修正対象です。また、プレビューの再発火・リセット処理はコードが不足しており、正常とは判定できません。