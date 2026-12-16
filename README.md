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
| `J` | 正拳（速い・威力12） |
| `K` | 前蹴り（中距離・威力18） |
| `L` | 回し蹴り（高威力30・敵をダウンさせる） |
| `Enter` / `R` | 開始・リトライ |

ステージは3ウェーブ制（不良2人 → 不良3人 → 番長）。番長を倒すとクリア、HPが0になるとゲームオーバーです。

## モーション

各技は「溜め → 力の連鎖 → インパクト → フォロースルー → 回復」で設計されています。

| モーション | 内容 |
| --- | --- |
| 待機 / 歩き | 呼吸・重心移動・足裏の接地意識まで作り込み |
| 正拳 | コイル→ロード→ドライブ（腰先行・胴遅延）→インパクト→反動 |
| 前蹴り | 膝抱え→膝ドライブ→スナップ→引き込み→着地（軸足ピボット付き） |
| 回し蹴り | 逆コイル→軸足ターン→振り抜き→フォロー→再溜め→着地 |
| 被弾 / ダウン | 頭のスナップ→よろめき／風車よろめき→空中→着地→小バウンド |

ポニーテールとスカートは腰の速度に遅れて揺れる二次モーション付きです。

## 自分のVRMモデルで遊ぶ（自動で切り替え）

作者本人のVRMモデル（個人利用のみ）をプレイヤーとして使えます。

1. 自分の `.vrm` ファイルを `public/models/aaa.vrm` に置く（.gitignore 済みのためリポジトリには入りません）
2. ゲーム `http://127.0.0.1:5173/`、ビューア `http://127.0.0.1:5173/viewer.html` を開くだけ
   - `aaa.vrm` があれば自動でVRMを使い、無ければ組み込みキャラクターにフォールバックします
   - `?model=builtin` を付けると組み込みキャラクターに固定、`?model=vrm` を付けるとVRMを強制します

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
    buildPlayer.ts  自前キャラクター造形（制服・道着・髪・顔パッチ）
    motions.ts      モーション定義（キーポーズ＋イージング）
    reactions.ts    被弾・ダウン
    animation.ts    補間とAnimator（再生速度対応）
    applyPose.ts    ポーズ適用＋速度連動の二次モーション
    vrmPlayer.ts    VRM読込とリターゲット（任意）
    materials.ts    トゥーン素材・輪郭線
  enemy/            学ラン不良（造形とモーション）
tests/
  animation.test.ts 補間・速度・完了・割り込み
  sim.test.ts       ウェーブ・戦闘・AI・クリア/ゲームオーバー
  feet.test.ts      全モーションの接地チェック
```

## 調整するときの入口

- **ポーズを直す**: `src/character/motions.ts`（角度は度数法 `d(x,y,z)`、キャラクターは +Z 向き、右側が -X）
- **技の数値**: `src/game/rules.ts`（ダメージ・発生・リーチ・敵ステータス）
- **体型・衣装**: `src/character/buildPlayer.ts` と `rig.ts`

## 検証

```bash
npm run typecheck
npm run test
npm run build
npm run preview
```

## 開発用デバッグフック（dev ビルドのみ）

- ビューア: `window.__playerPreview`（freeze / advance / play / camera / state）
- ゲーム: `window.__game`（start / advance / advanceQuiet / snapshot / state）