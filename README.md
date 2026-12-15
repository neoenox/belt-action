# 女子高生空手家 — プレイヤービューア

three.js 製 1ライン・ベルトアクションゲームの第一歩として、
プレイヤーキャラクター「女子高生の空手家」をコード生成のトゥーン3Dで作り、
モデルと基本モーションを確認できるビューアです。

## 起動

```bash
npm install
npm run dev
```

ターミナルに表示される URL（既定: http://127.0.0.1:5173/ ）をブラウザで開きます。

## 操作

| 操作 | 内容 |
| --- | --- |
| 下部のボタン / キーボード `1`〜`5` | モーション切り替え |
| ドラッグ | カメラ回転 |
| ホイール | ズーム |

## モーション

| # | ID | 表示名 | 種別 | 内容 |
| --- | --- | --- | --- | --- |
| 1 | `idle` | 待機 | ループ | 空手の構えで呼吸に合わせて軽く沈む |
| 2 | `walk` | 歩き | ループ | 構えを保ったまま、その場で足踏み |
| 3 | `gyaku-zuki` | 正拳 | ワンショット | 右の逆突き。腰を溜めてから回転させて打ち込む |
| 4 | `mae-geri` | 前蹴り | ワンショット | 右の中段前蹴り。膝を抱えてから鋭く伸ばす |
| 5 | `mawashi-geri` | 回し蹴り | ワンショット | 右の上段回し蹴り。右前 → 正面 → 左へ振り抜く |

ワンショットの技は終了すると自動的に `idle` に戻ります。再生中に別の技を押すと割り込みます。

## キャラクター

- 身長約 1.6m、やや頭身低めのアニメ寄りプロポーション。
- 紺のセーラー服＋白スカーフ、紺のプリーツスカート。
- 白い道着の上着をはんてんのように羽織る（前開き、袖は肘下）。
- 黒髪ロングの高い位置のポニーテール（3関節で揺れる）。素足、拳。
- 描画は `MeshToonMaterial` ＋ 3段階グラデーションマップ、輪郭線は法線方向に押し出した反転ハル。

## ファイル構成

```
index.html
src/
  main.ts                 起動・描画ループ・デバッグフック
  scene.ts                ライト・床・カメラ・OrbitControls
  style.css               UI と背景
  character/
    poses.ts              Pose 型、関節名、角度の度数変換、補間
    animation.ts          キーフレーム評価と Animator（クロスフェード）
    rig.ts                関節階層とレスト位置
    materials.ts          パレット、トゥーン素材、輪郭線ジオメトリ
    buildPlayer.ts        体・顔・髪・制服・道着のメッシュ生成
    motions.ts            各モーションのキーポーズ定義
    applyPose.ts          ポーズ適用とポニーテールの揺れ
  ui/preview.ts           モーションボタンとキーショートカット
tests/
  animation.test.ts       補間・ループ・完了・割り込み・クロスフェード
  feet.test.ts            全モーションの接地チェック（床への沈み込み・接地）
docs/plans/               設計書と実装計画
```

## 調整するときの入口

- **ポーズを直す**: `src/character/motions.ts`。角度は `d(x, y, z)` で度数法指定（ラジアンに変換）。
  キャラクターは +Z 向き、右側が -X。腕・脚は -Y に垂れているので、X の負回転で前に振り出します。
- **体型・衣装を直す**: `src/character/buildPlayer.ts`（寸法はメートル）、`rig.ts`（関節位置）。
- **色を変える**: `src/character/materials.ts` の `PALETTE` と `GRADIENT_STEPS`。
- **カメラ初期位置**: `src/scene.ts` の `CAMERA_POSITION` / `CAMERA_TARGET`。

## 検証

```bash
npm run typecheck   # tsc --noEmit
npm run test        # Vitest（補間ロジック + 接地テスト）
npm run build       # 型チェック + 本番ビルド（dist/）
npm run preview     # ビルド結果を確認
```

`tests/feet.test.ts` は各モーションを 240 点サンプリングし、足（輪郭線込み）の最低頂点が
床から 2cm 以上沈まず、どちらかの足が常に床から 4cm 以内にあることを確認します。
ポーズを変えたときは `npm run test -- --silent=false` で沈み込み量を表示できます。

## 開発用デバッグフック（dev ビルドのみ）

`window.__playerPreview` で以下を利用できます。

- `freeze(motionId, time)` — 指定モーションの指定秒で静止
- `advance(seconds, step?)` — `requestAnimationFrame` に依存せず再生を進める
- `resume()` / `play(motionId)` / `camera(px, py, pz, tx, ty, tz)` / `resetCamera()`
- `state` — 現在のモーション、時刻、アクティブボタン、カメラ位置

## 次の工程（ゲーム本体への拡張メモ）

- `Rig` と `Animator` はそのままゲーム側のプレイヤークラスに組み込めます。
- 1ライン移動（左右入力）は `rig.root.position.x` の移動と `walk` の再生で対応できます。
- 攻撃判定は技ごとの「発生フレーム・持続・硬直」と前方の当たり判定を `motions.ts` の情報に追加していく想定です。
