# Web ChatGPT adversarial review — round 7 (2026-12-21)

Subject: motion data integrity, animation sampling, view actor sync and camera (code not covered in rounds 1-6).
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

総評
要修正

提示範囲では、攻撃時間の速度換算と歩行アニメーションの速度同期は整合している。一方、アニメーション切り替え時の失敗検知、敵の攻撃モーション再生速度、カメラ・描画更新の境界条件に確認すべき点が残る。現時点で確実な P0/P1 の欠陥は確認できない。

指摘一覧
[中] 1. モーション未登録でもアニメーションキーを更新してしまう

場所: src/game/view.ts（updatePlayer / updateEnemy）

TypeScript
if (PLAYER_MOTIONS.has(id)) player.animator.play(id, { blendDuration: player.key === '' ? 0 : blend, speed });
player.key = key;

敵側も同じ構造。

根拠： モーションが登録されていない場合、animator.play() は呼ばれないが、player.key は更新される。

再現： 未登録のモーションIDを id に設定する。次回以降も同じキーであれば再生処理は実行されない。

影響： 直前のモーションが残り、要求したアニメーションと実際の表示が食い違う。設定ミスが無音で隠れる。

最小修正： 未登録時にキーを更新しない。開発時は例外または警告を出す。

敵側も同様に修正する。

[中] 2. 敵の攻撃モーションに再生速度の制御がない

場所: src/game/view.ts（updateEnemy）

TypeScript
let speed = 1;
TypeScript
const move = def.attacks.find((m) => m.id === enemy.attackId) ?? def.attacks[0];
id = move?.motion ?? 'attack';

根拠： 攻撃定義からモーションIDは取得しているが、攻撃固有の再生速度は取得していない。再生時には常に speed が渡される。

再現： 敵の攻撃定義に再生速度を設定し、1以外の値で攻撃させる。

影響： 攻撃定義側が速度を持つ設計なら、定義した速度が反映されない。攻撃判定時間との同期も崩れる可能性がある。

最小修正： 敵攻撃定義に速度を持たせる設計なら、speed = move.speed を設定する。速度を持たせない設計なら、攻撃判定側もクリップ時間と一致していることをテストで保証する。

※ EnemyAttackDef の残りの定義と敵側の判定処理が提示されていないため、実際の不整合は未確定。

[低] 3. カメラのシェイクがカメラ位置だけでなく注視方向にも影響する

場所: src/game/view.ts（applyCamera）

TypeScript
camera.position.set(camX + sx, CAMERA_Y + sy, CAMERA_Z - kick * 1.2);
camera.lookAt(camX + sx * 0.3, LOOK_Y - sy * 0.3, 0);

根拠： カメラ位置の揺れと注視点の揺れが異なる係数で設定されている。

再現： 大きな shake を与えて攻撃時の画面を確認する。

影響： 単純な画面振動ではなく、視線方向も変化する。キャラクターの位置や画面端の見切れに影響する可能性がある。

最小修正： 意図した演出なら現状維持でよい。画面全体の平行移動を意図しているなら、注視点にも同じ変位を適用する。

これは欠陥確定ではなく、演出仕様の確認事項。

見落としの可能性

以下は今回の提示範囲だけでは判定できない。

確認対象

	

未確認の理由




攻撃判定とモーションの同期

	

rules.ts の敵攻撃定義・判定処理の全体がない




敵撃破時のフェード

	

敵削除タイミングと defeatTime の整合性が不明




マテリアルの共有・破棄

	

createEnemyActor / removeEnemyActor がない




カメラの画面内収まり

	

STAGE の境界値と followCamera の実装がない




足の接地

	

groundFeet の実装がない




モーション補間の破綻

	

animation.ts の補間・再生終了処理がない




敵の攻撃速度

	

EnemyAttackDef の全定義と攻撃状態遷移がない

特に、groundFeet() と applyPose() の順序・補正内容は重要。アニメーション上の足の位置と実際の接地位置が一致するかは、現状の抜粋では判断できない。

最終判定

現時点では制作続行可能。ただし、上記1は修正推奨、2は敵攻撃の仕様確認が必要。

今回の範囲では、攻撃時間の計算式自体に明白な計算ミスは見つからなかった。特に通常攻撃の duration・activeStart・activeEnd は、再生速度による時間換算が一貫している。