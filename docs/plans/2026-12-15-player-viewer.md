# Player Viewer Implementation Plan

> **For agent:** Execute task-by-task in this session. Verify with the stated commands and browser screenshots.

**Goal:** three.js で女子高生空手家のプレイヤーをトゥーン3Dで表示し、待機・歩き・正拳・前蹴り・回し蹴りのモーションを確認できるビューアを作る。

**Architecture:** Vite + TypeScript + three.js。キャラクターは関節を Object3D 階層で持つ自前リグ。ポーズは関節角のセット、モーションはキーポーズ＋イージング補間。Animator がクロスフェード付きで再生する。

**Tech Stack:** three, vite, typescript, vitest

---

### Task 1: プロジェクト雛形
**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`
- scripts: dev / build / preview / test / typecheck
- three, vite, typescript, vitest, @types/three を導入
- `npm run typecheck` と `npm run build` が空の状態で成功することを確認
- Commit

### Task 2: アニメーション基盤（TDD）
**Files:** Create `src/character/poses.ts`, `src/character/animation.ts`, `tests/animation.test.ts`
- `Pose` 型（joints: Partial<Record<JointName, Vec3>>, hipsPos?: Vec3）、`lerpPose`
- `EasingName` と補間関数、`Motion`（id, label, duration, loop, keys）、`sampleMotion`（ループ巻き戻し・クランプ・キー区間補間）
- `Animator`（play / update / クロスフェード / ワンショット完了コールバック / 割り込み）
- テスト：補間の境界、ループの周期的一致、完了コールバック、クロスフェード開始値
- `npm run test` 成功を確認、Commit

### Task 3: リグとキャラクター造形
**Files:** Create `src/character/rig.ts`, `src/character/materials.ts`, `src/character/buildPlayer.ts`, `src/character/applyPose.ts`
- rig.ts: 関節階層と REST 位置（身長約1.6m、肩幅・脚長の比率）
- materials.ts: パレット、トゥーン用グラデーションマップ、輪郭線ジオメトリ生成
- buildPlayer.ts: 胴・頭・顔パーツ・髪（キャップ、前髪、サイド、3節ポニーテール）・セーラー服・白道着・スカート・四肢・拳・素足
- applyPose.ts: ポーズ適用＋ポニーテールの揺れ
- `typecheck` / `build` 成功、Commit

### Task 4: モーション定義
**Files:** Create `src/character/motions.ts`
- ガードポーズ（左足前・右拳を腰に溜める空手の構え）
- idle（ループ）、walk（ループ）、gyaku-zuki、mae-geri、mawashi-geri（ワンショット）
- Commit

### Task 5: シーン・UI・起動
**Files:** Create `src/scene.ts`, `src/ui/preview.ts`, `src/main.ts`, `src/style.css`
- 背景グラデーション、木の円形フロア、ライト、影、カメラ、OrbitControls
- 下部のモーションボタン、キーボード 1–5、現在のモーション表示
- ワンショット終了後は idle に戻り、UI のアクティブ表示も待機へ
- `window.__playerPreview`（開発時のみ）にデバッグ用の seek/pause を公開
- Commit

### Task 6: 見た目とモーションの調整・検証
- ブラウザで表示確認、スクリーンショットで顔・髪・制服・道着・各モーションのキーポーズを確認
- 破綻（貫通、足の浮き、カメラアングル、配色、輪郭線）を修正
- `npm run test` / `typecheck` / `build` を再実行
- Commit & 結果報告
