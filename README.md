# 夕暮れの河川敷 — Belt Action

three.js 製 1ライン・ベルトアクション。女子高生空手家を操作し、夕暮れの河川敷で
学ラン不良たちと番長を倒して進む、短い横スクロールステージです。

## 起動

```bash
npm install
npm run dev
```

- ゲーム本体: http://127.0.0.1:5173/
- プレイヤーモーションビューア: http://127.0.0.1:5173/viewer.html

## 操作

| 操作 | 内容 |
| --- | --- |
| `A` / `D`（または `←` / `→`） | 1ライン上を移動（向きも切替） |
| `J` | メインコンボ（連打で 正拳 → 前蹴り → 回し蹴り） |
| `K` | 下段コンボ（連打で 下段蹴り → 膝蹴り → 踵落とし） |
| `L` | アッパーカット（近距離0.84m・威力22・打ち上げダウン） |
| `I` | 踏み込み正拳（0.55m前進・威力16・重いヒットストップ） |
| `U` | 肘打ち（近距離0.78m+0.10m前進・威力14・怯み+0.18s） |
| `Enter` / `R` | 開始・リトライ |

攻撃中に別の攻撃キーを入力すると、その技が次の行動として予約されます（J/K 連打のコンボ予約も同様）。

| コンボ | 構成 | メモ |
| --- | --- | --- |
| メイン (`combo`, `J`) | 正拳 → 前蹴り → 回し蹴り | 3 発目でダウン |
| 下段 (`combo-low`, `K`) | 下段蹴り → 膝蹴り → 踵落とし | 下段で長く怯ませ、膝で詰めて踵でダウン |

ステージは3ウェーブ制（不良2人 → 不良3人 → 番長）。番長を倒すとクリア、HPが0になるとゲームオーバーです。

## 敵の攻撃バリエーション

敵は攻撃開始時に技を重み付き乱数で選びます（`ENEMIES[*].attacks`）。`rng=0` なら先頭の殴りが選ばれます。

| 敵 | 技 | ダメージ | リーチ | 発生 | 全体 | ノックバック | 選択重み |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 不良 (grunt) | 殴り (`attack`) | 6 | 1.00m | 0.34s | 0.72s | 0.30m | 0.50 |
| 不良 (grunt) | 蹴り (`kick`) | 8 | 1.15m | 0.42s | 0.86s | 0.34m | 0.35 |
| 不良 (grunt) | **つかみ** (`grab`) | 0 → 8（投げ） | 1.00m | 0.40s（投げ 0.95s） | 1.30s | 0.38m | 0.15 |
| 番長 (boss) | 重い一発 (`attack`) | 10 | 1.08m | 0.34s | 0.72s | 0.30m | 0.35 |
| 番長 (boss) | 蹴り (`kick`) | 12 | 1.20m | 0.42s | 0.86s | 0.38m | 0.22 |
| 番長 (boss) | **連撃** (`combo`) | 7 + 11 | 1.10m | 0.30s / 0.58s | 1.04s | 0.18m + 0.46m | 0.20 |
| 番長 (boss) | **つかみ** (`grab`) | 0 → 14（投げ） | 1.06m | 0.40s（投げ 0.95s） | 1.30s | 0.55m | 0.13 |
| 番長 (boss) | 大振り (`heavy`) | 16 | 1.24m | 0.48s | 0.96s | 0.48m | 0.10 |

技ごとの当たり判定は `EnemyAttackDef`（`damage` / `active` / `reach` / `knockback` / 任意で 2 発目 `second`、つかみ `grab: { hold, damage, knockback }`）で、`EnemyState.attackId` に選択された技が入ります。`enemy-attack` イベントにも `attack` が付きます。

- 連撃 (`combo`) は左ジャブ (`0.30s`) → 右クロス (`0.58s`) の 2 発で、1 発目が当たったときだけ 2 発目が入ります（自分の 1 発目の無敵時間は無視）
- つかみ (`grab`) は発生 (`0.40s`) で前方のプレイヤーを掴むと `hold` 秒間 `PlayerAction = 'grabbed'` で拘束（移動・攻撃・入力無効、敵の正面 0.62m に固定）し、保持終了時に投げて `grab.damage` ＋ `grab.knockback` の `enemy-hit` を発生させます。無敵中は掴めず、拘束中に別の敵の攻撃で `hurt` になった場合は解除されます（押しっぱなし防止の安全解放つき）

## モーション

各技は「溜め → 力の連鎖 → インパクト → フォロースルー → 回復」で設計されています。

| モーション | 内容 |
| --- | --- |
| 待機 / 歩き | 呼吸・重心移動・足裏の接地意識まで作り込み |
| 正拳 | コイル→ロード→ドライブ（腰先行・胴遅延）→インパクト→反動 |
| 前蹴り | 膝抱え→膝ドライブ→スナップ→引き込み→着地（軸足ピボット付き） |
| 回し蹴り | 逆コイル→軸足ターン→振り抜き→フォロー→再溜め→着地 |
| 下段蹴り | 沈み込み→膝折り→膝ドライブ→スナップ→引き込み→着地 |
| アッパーカット | 深い溜め（拳を腰下へ）→肘先行で立ち上がり→上方へ突き上げ→戻し |
| 踏み込み正拳 | 後ろ脚に溜め→深いランジで踏み込みながら右拳を直線状に突く |
| 肘打ち | 胴を右へ捻って肘を畳む→腰から回して肘先で横薙ぎ→戻し |
| 膝蹴り | 襟を掴む構え→膝を抱え上げ→腰を入れて膝を突き上げ→降ろして着地 |
| 踵落とし | 軸足へ重心移動→膝を高く振り上げて溜め→踵を振り下ろす→着地 |
| 敵・蹴り | 上体を仰がせながら右膝を抱え→前蹴りで押し出す |
| 敵・連撃 | 左ジャブ→戻しで右拳を溜め→右クロスで踏み込む（ボス用 2 段） |
| 敵・大振り | 深く右へ捻って溜め→大きく弧を描くフック（ボス用） |
| 敵・つかみ | 両手を伸ばして掴みかかり→引き寄せて保持→溜めて投げ飛ばす |
| 被弾 / ダウン | 頭のスナップ→よろめき／風車よろめき→空中→着地→小バウンド |

## プレイヤーモデル（VRM必須）

プレイヤーは作者本人のVRMモデル（個人利用のみ）のみ対応です。組み込みモデルは削除済みで、フォールバックはありません。

1. 自分の `.vrm` ファイルを `public/models/aaa.vrm` に置く（`public/models/*.vrm` は追跡対象、それ以外の `*.vrm` は .gitignore）
2. ゲーム `http://127.0.0.1:5173/`、ビューア `http://127.0.0.1:5173/viewer.html` を開く
   - VRMが読み込めない場合は致命的エラーとして表示します

モーションは正規化ヒューマノイドボーンへリターゲットされ、指も拳の形に曲がります。
※ VRMモデルのライセンス（作者のみ利用・再配布禁止・改変禁止など）を守ってください。
モデルファイル自体は配布物に含めないでください。

## ファイル構成

```
index.html          ゲームエントリ
viewer.html         モーションビューアエントリ
src/
  main.ts           ゲーム起動
  game/
    sim.ts          進行・戦闘・AI（three.js非依存）
    rules.ts        技・敵・ウェーブ定義
    view.ts         3D同期・カメラ・スパーク・HPバー
    stage.ts        河川敷シーン
    hud.ts / input.ts / game.css
  preview/          ビューア（main / scene / ui / preview.css）
  character/
    rig.ts          関節階層
    motions.ts      モーション定義（キーポーズ＋イージング）
    reactions.ts    被弾・ダウン
    animation.ts    補間とAnimator（再生速度対応）
    applyPose.ts    ポーズ適用＋速度連動の二次モーション
    vrmPlayer.ts    VRM読込とリターゲット（任意）
    materials.ts    トゥーン素材・輪郭線
  enemy/            学ラン不良（造形とモーション）
    buildEnemy.ts   手続き型の学ラン造形（現在の標準の敵モデル）
    blenderEnemy.ts Blender 製 GLB の読み込みと敵リグへの追従（未使用・任意）
    enemyMotions.ts 敵モーション
tools/blender/
  build_enemy.py    Blender ヘッドレスで敵モデルを生成・描画・GLB 出力
public/models/
  aaa.vrm           プレイヤーVRM（個人利用のみ）
  enemy-blender.glb      敵（下っ端）の Blender 製モデル
  enemy-blender-boss.glb 敵（ボス）の Blender 製モデル
tests/
  animation.test.ts 補間・速度・完了・割り込み
  sim.test.ts       ウェーブ・戦闘・AI・クリア/ゲームオーバー
  feet.test.ts      全モーションの接地チェック
```

## 敵モデル（three.js 手続き型が標準／Blender → GLB は任意）

ゲームとビューアの敵は `src/enemy/buildEnemy.ts` の three.js 手続き型モデルを使用します（`src/game/view.ts`・`src/preview/main.ts` に Blender GLB の読み込みは接続していません）。

以下は任意の Blender 4.5 ヘッドレス生成パイプラインの説明です（`public/models/enemy-blender*.glb` と `tools/blender/build_enemy.py` はリポジトリに残していますが、現在は未使用）。

```bash
# 下っ端（grunt）: 描画確認 → GLB 書き出し
blender -b --factory-startup -P tools/blender/build_enemy.py -- grunt /tmp/preview.png three-quarter
blender -b --factory-startup -P tools/blender/build_enemy.py -- grunt public/models/enemy-blender.glb three-quarter glb

# ボス（boss: リーゼント＋ロングコート）
blender -b --factory-startup -P tools/blender/build_enemy.py -- boss public/models/enemy-blender-boss.glb three-quarter glb
```

- 表示ビュー: `three-quarter` / `front` / `side` / `bust`、`glb` を第4引数に付けると PNG の代わりに GLB を出力（Blender 4.5 LTS で確認）
- GLB は 13 パーツ（`part_head` / `part_chest` / `part_armR` など）＋17 ボーンのアーマチュア（`EnemyRig`: hips/spine/chest/neck/head/arm/forearm/hand/leg/shin/foot × 左右）で、関節まわりにスキンウェイトを塗って出力します
- 頭部は単一の連続メッシュ（`HeadSculpt`）を解析的にスカルプトします：頭蓋〜顎の断面向（`HEAD_PROFILE`）に、眉弓・眼窩・鼻梁・鼻先・鼻翼・人中・上下唇・口角・頬骨・頬のこけ・顎・顎の溝・眉間のしわ・こめかみをガウス変位（`FEATURES`）で重ね、耳は耳介プレート＋helix チューブ＋concha＋tragus＋lobe で構成。grunt の刈り上げは同じ頭皮メッシュの面上で `Stubble` マテリアルを髪線（`hairline_zr`）より上に割り当てます
- 体型は人間比率に調整：肩幅（肩リング 0.232）と腕の付け根 0.200、首の太さ、僧帽筋（`Trap`）スロープ、細すぎないストレートスラックス、大きめの靴。`blenderEnemy.ts` の `BONES` の肩・肘・手首の位置は Blender 側 `BONE_DEFS` と一致させています
- サングラスは角丸プレート（`add_rounded_plate`）のレンズ＋リム＋テンプル＋ブリッジ構成で、白い反射シールは廃止
- 服のシワは管の貼り付けではなく**ロフト表面の変位**で作ります：`add_loft(..., fold=...)` が Catmull-Rom 補間でリングを細分化し、半径方向のオフセットを加えます。`jacket_fold`（脇→胸の斜めテンション、腰のたるみ、背中のシワ）、`_sleeve_fold`（肘・袖口の圧縮ジワ）、`trouser_fold`（膝の圧縮・膝裏のスマイル皺・足首の溜まり・前クリース）を定義。頂点 AO が溝を自動で暗くします
- 顔は専用 `Face` マテリアル（**2048px** テクスチャ）に分離し、`face_extras()` で額の横ジワ・眉間の縦ジワ・目の下の影・シミ・ほくろ・**テクスチャ内の滑らかな刈り上げ生え際**（マテリアル境界の段差なし）を追加ベイク。眉は `BROW` マテリアルの細い管（`Brow`/`BrowInner`）でフレーム上に配置
- ボスのリーゼントはベース形状 2 つ＋毛束（`LockP*` 9 本 / `LockS*` 8 本 / `QuiffRoll*` 3 本 / `TempleLock*` 8 本）の重ね構造で、`HairBoss` / `HairBossHi` の毛流れテクスチャと法線で立体感を出します
- 全パーツは 1 メッシュ（`EnemySculpt`）に結合し、UV 展開後にプロシージャルな質感（布の斜文織りツイル・肌の毛穴/そばかす/唇の色/頬と鼻と耳の赤み/顎と襟足の無精ひげ・革のシボ・髪の毛流れ筋・金具のムラ）を **カラーテクスチャと法線マップ**へベイクして埋め込みます。解像度は顔が **2048px**、布・肌・髪が **1024px**、小物が 512px（JPEG 品質 88）。金属はベイク時に metallic を一時 0 にして色を焼き、書き出し時に元へ戻します
- 頂点カラー `COLOR_0` にはキャビティ AO と肌の赤みをベイクし、エンジン内で合成されます
- GLB は Draco 圧縮（KHR_draco_mesh_compression）で書き出されます。デコーダーは `public/draco/` に配置し、`blenderEnemy.ts` が `DRACOLoader` で読み込みます
- `src/enemy/blenderEnemy.ts` がそのボーンへ敵リグの関節回転を写して動かします（肩・肘・膝・股関節やコート裾が滑らかに曲がる）
- 比率や関節位置を変えたら、Blender 側の `BONE_DEFS` / ウェイト境界と `blenderEnemy.ts` の `BONES` を両方合わせてください

## 演出・エフェクト

- **ヒットスパーク**: 星＋二重リング（衝撃波）＋芯の閃光＋飛び散る破片（加算合成）。軽い一撃／大技／撃破（`kill`）／敵の攻撃でサイズ・色・破片数が変化
- **斬撃アーク**: プレイヤーの攻撃が当たり判定に入る瞬間、技ごとの色・角度の三日月アークが走る（大技は二重）
- **攻撃トレイル（軌跡）**: 攻撃の発生〜硬直の間、実際の手足ボーン（`handR` / `footR` / `forearmR` / `shinR`）の軌道をなぞる発光リボンを加算合成で描画。技ごとに色・太さ・対象関節が変化（9技分 `TRAIL_STYLES`）
- **ダイナミックライト**: 命中・斬撃・被弾でシーン内に `PointLight` が一瞬灯り、キャラクターと地面を実際に照らす（3灯プール）
- **衝撃波リング**: 命中でカメラ向きの拡張リング＋接地リングが広がる。撃破時はさらに大型のリングと**光柱**（加算グラデーション）が立つ
- **集中線オーバーレイ**: 大技・踏み込み・撃破で画面外周に放射状の集中線（`.speed-lines`）
- **画面フラッシュ**: 打撃・撃破・被弾で画面全体が色付きフラッシュ（`.hit-flash`、加算合成のリング＋閃光）
- **カメラキック**: 命中時にカメラがわずかにズーム＆シェイク＆ロール。撃破で最大
- **コンボ表示**: 連続ヒットで `HIT!` → `2 HIT COMBO!` → `K.O.!!` がポップアップ（`.combo-pop`）。被弾でリセット
- **敵の被弾演出**: 白熱エミッシブ＋一瞬のスケールパンチ
- **環境**: 夕暮れのステージに漂う光の粒（加算合成のパーティクル）
- ビューアの `hitFx` も同じ多層スパーク（二重リング・芯・破片）＋斬撃アークに強化

## 調整するときの入口

- **ポーズを直す**: `src/character/motions.ts`（角度は度数法 `d(x,y,z)`、キャラクターは +Z 向き、右側が -X）
- **技の数値**: `src/game/rules.ts`（ダメージ・発生・リーチ・敵ステータス）
- **リグ・リターゲット**: `src/character/rig.ts` と `src/character/vrmPlayer.ts`（VRMモデル自体の体型・衣装はモデルファイル側）

## 検証

```bash
npm run typecheck
npm run test
npm run build
npm run preview
```

## ビューワーでの当たり確認

`viewer.html` の上段「コンボ」から、正拳／前蹴り／回し蹴り／下段蹴り／アッパー／踏み込み正拳／肘打ち／膝蹴り／踵落とし／敵の攻撃（殴り・蹴り・連撃・大振り・つかみ）を再生できます。
コンボの当たり時刻・間合い・再生速度は `src/game/rules.ts` から導出しているため、
ゲーム本体と同じタイミングで判定・リアクションが入ります。

- 当たり時刻: プレイヤー技は `activeStart`（= クリップ時刻 / 再生速度）、敵の攻撃は `attackActive`
- 再生速度: 技ごとの `speed`（正拳 1.7 / 前蹴り 1.45 / 回し蹴り 1.22 / 下段蹴り 1.6 / アッパー 1.55 / 踏み込み 1.5）
- 当たり演出: 火花（通常／大技／被弾）、ヒットストップ、ノックバック
- コンボボタンの副題に当たり時刻（秒）を表示

dev ビルドでは `window.__playerPreview` から微調整できます。

```js
__playerPreview.timings            // 各コンボの当たり時刻・間合い・速度
__playerPreview.combo('kick')      // ゲームと同じタイミングで再生
__playerPreview.combo('kick', 0.05) // 当たりを 0.05 秒後ろにずらして比較
__playerPreview.advance(1 / 60)    // 1 フレームずつ進めて当たり瞬間を止める
__playerPreview.state              // lastHit / hitstop / distance / 現在のモーション
__playerPreview.distance(0.9)      // 敵との距離を上書き（以降のコンボにも適用、null で解除）
```

## 開発用デバッグフック（dev ビルドのみ）

- ビューア: `window.__playerPreview`（freeze / advance / play / camera / state）
- ゲーム: `window.__game`（start / advance / advanceQuiet / snapshot / state）