# Web ChatGPT adversarial review — round 6 (2026-12-21)

Subject: game loop, VRM loading, rig/grounding/animation, HUD/stage, viewer infrastructure (code not covered in rounds 1-5).
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

Verdict: 要修正

現状のままでは制作完了とは判定できません。
提示コードだけで確定できる問題は、HUDのイベントリスナー解除失敗、背景グラデーションの上下反転、VRMロード失敗後もゲームを開始できる状態の3点です。プレビュー側にはリサイズ対応と入力値検証の欠落があります。

MAJOR
1. VRMロード失敗後もゲームを開始できる

src/main.ts — VRMロードの .catch()、primaryAction()、frame()

TypeScript
.catch((error) => {
  console.error('Failed to load VRM model', error);
  showFatalError('VRMモデルの読み込みに失敗しました（public/models/aaa.vrm を確認してください）。');
});

ロード失敗時にエラー表示を追加するだけで、ゲームの開始・進行を止めていません。

再現手順

/models/aaa.vrm を存在しないパスにする、または読み込みを失敗させる。

タイトル画面で開始ボタンを押す。

primaryAction() が startGame() を呼ぶ。

frame() は継続し、シミュレーションも進行する。

コードコメントではプロシージャルキャラクターを削除し、VRMを唯一のプレイヤーモデルとしています。したがって、ロード失敗後にゲームを開始できるのは仕様と矛盾します。

最小修正

VRMロード状態を loading / ready / failed で管理する。

ready になるまで開始操作を無効化する。

failed では開始・リトライを拒否し、明示的な再試行またはページ再読み込みを案内する。

ロード成功前に開始した場合の競合も、同じ状態管理で防いでください。

2. HUDのイベントリスナーを解除できていない

src/game/hud.ts — overlayButton.addEventListener() と dispose()

TypeScript
overlayButton.addEventListener('click', () => options.onPrimary());
TypeScript
dispose(): void {
  overlayButton.removeEventListener('click', () => options.onPrimary());
},

登録時と解除時で別々の関数オブジェクトを渡しています。removeEventListener() は同一の関数参照でなければ解除できません。

再現手順

createHud() を呼ぶ。

返された dispose() を呼ぶ。

#overlay-button をクリックする。

options.onPrimary() が呼ばれる。

dispose() が実行されてもイベントリスナーは残ります。HUDを再生成する設計なら、古いHUDのコールバックも残り続けます。

最小修正

TypeScript
const onOverlayClick = (): void => options.onPrimary();

overlayButton.addEventListener('click', onOverlayClick);

// dispose
overlayButton.removeEventListener('click', onOverlayClick);

併せて dispose() で生成した ticks も remove() してください。現在は progressTicks 内に追加した要素が残ります。

3. 背景グラデーションの上下が指定と逆

src/game/stage.ts — makeGradientTexture()

TypeScript
const gradient = horizontal
  ? ctx.createLinearGradient(0, 0, 256, 0)
  : ctx.createLinearGradient(0, 256, 0, 0);
TypeScript
const pos = fromBottom ? 1 - offset : offset;
gradient.addColorStop(pos, color);

縦方向のグラデーションは、始点がキャンバス下端、終点が上端です。したがって CanvasGradient の t=0 が下、t=1 が上です。

ところが fromBottom=true のとき offset=0 を t=1 に変換しています。コメントの「offset 0 is the bottom」と逆です。

再現手順

riverTexture の生成を見る。

fromBottom=true で、offset=0 の #ffcb7c が上端に、offset=1 の #4c3c7c が下端に配置される。

夕焼けの川面が意図した配色と上下逆になります。horizonTex も同じ問題を受けます。

最小修正

TypeScript
const pos = fromBottom ? offset : 1 - offset;

または、グラデーションの始点・終点を変更して、現在の変換式と整合させてください。両方の修正を同時に行うと再反転するので、どちらか一方に統一してください。

MINOR
4. 敵プレビューがウィンドウサイズ変更に追従しない

src/preview/enemyPreview.ts — Renderer / Camera 初期化付近

TypeScript
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
TypeScript
const camera = new THREE.PerspectiveCamera(
  28,
  window.innerWidth / window.innerHeight,
  0.01,
  50,
);

初期化時のサイズとアスペクト比しか設定していません。resize イベントの処理がありません。

再現手順

敵プレビューを開く。

ブラウザウィンドウのサイズを変更する、またはモバイルで画面を回転する。

Renderer の描画サイズと Camera のアスペクト比が更新されない。

結果として、表示領域と投影アスペクト比が不一致になり、描画の引き伸ばしや表示領域のずれが起こります。

最小修正

resize イベントで renderer.setSize() を実行する。

camera.aspect を更新して camera.updateProjectionMatrix() を呼ぶ。

ページ破棄時にはイベントリスナーを解除する。

5. 敵プレビューのDPRが無制限

src/preview/enemyPreview.ts — Renderer 初期化付近

TypeScript
renderer.setPixelRatio(window.devicePixelRatio);

一方、src/preview/scene.ts では次のように上限を設けています。

TypeScript
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

敵プレビューだけDPRの上限がありません。

再現条件

高DPR端末で敵プレビューを開く。

ウィンドウサイズが大きい場合、描画バッファの画素数が増加する。

DPRが2の場合と比較して、DPRが3なら描画バッファの画素数は約2.25倍になります。高解像度端末でGPU負荷・メモリ使用量が増えます。

最小修正

TypeScript
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

リサイズ処理でも同じ上限を使用してください。

6. 敵プレビューのURLパラメータが未検証

src/preview/enemyPreview.ts — frameCount / facing

TypeScript
const frameCount = Math.max(2, Math.min(8, Number(params.get('frames') ?? 6)));
const facing = Number(params.get('facing') ?? 0.9);

Number() は不正な文字列から NaN を返しますが、Math.min() / Math.max() も NaN をそのまま返します。

再現手順

プレーンテキスト
?motion=walk&frames=abc

この場合 frameCount は NaN になります。

for (let i = 0; i < frameCount; i++) は一度も実行されない。

width が NaN になる。

visibleHeight、distance も NaN になる。

camera.position.z に NaN が設定される。

また、

プレーンテキスト
?facing=abc

では rig.root.rotation.y に NaN が設定されます。

最小修正

Number.isFinite() で検証する。

frames は整数化した上で2〜8に制限する。

facing は不正値なら既定値に戻す。

7. プレビューの破棄処理がない

src/preview/scene.ts — Stage インターフェース / createStage()
src/preview/enemyPreview.ts — Renderer / RAF

Stage が公開しているのは resize() と resetCamera() で、破棄処理がありません。OrbitControls、WebGLRenderer、生成したGeometry・Material・Textureを解放するAPIも、このコードにはありません。

enemyPreview.ts も、回転モードでは requestAnimationFrame() を継続し、終了・破棄する経路がありません。Renderer、生成したシーン資源も解放されません。

再現条件

同一ページ内でプレビューを再生成する構成にした場合。

HMRなどで初期化処理が再実行される場合。

旧RendererやRAFが残り、GPUリソースと描画処理が累積する可能性があります。

最小修正

Stage に dispose() を追加する。

OrbitControls.dispose()、Rendererの dispose()、Geometry・Material・Textureの解放を行う。

RAFのIDを保持し、cancelAnimationFrame() で停止する。

現状のページが完全な一回限りの表示で、再生成も遷移もないなら、優先度は下げられます。ただし再利用可能なプレビュー基盤としては不十分です。

未確認 — 現時点では確定Findingにしない

対象

	

未確認事項

	

判定に必要なコード・テスト




main.ts

	

固定ステップの累積処理がないように見える。frame() は getDelta() を最大0.05秒に制限し、advance() を1回呼ぶだけ。ただし stepGame() 内部で固定ステップ処理をしているか不明。

	

sim.ts の stepGame() 全文。




main.ts

	

タブ非表示・復帰時の停止や時間リセットがない。長時間バックグラウンド後の挙動が不明。

	

view.start() / view のRAF管理とゲームループ全体。




vrmPlayer.ts

	

GLTFロード後の失敗時にGeometry・Material・Textureが解放されるか不明。提示されたAPIには明示的な破棄処理がない。

	

view.setPlayerModel()、GameView の破棄処理。




vrmPlayer.ts

	

rawHeight が極端に小さいモデルや空のBoundsで異常スケールになる可能性。

	

対象VRMの実データとBounds検証テスト。




grounding.ts

	

dt が負数・NaNの場合の重み更新。呼び出し元で入力が制限されているか不明。

	

groundFeet() の全呼び出し箇所。




grounding.ts

	

到達不能な足位置で足裏の接地条件を満たせない可能性。

	

脚長・目標位置・接地誤差を測るテスト。




animation.ts

	

speed が負数・NaN・0の場合の挙動。呼び出し側が制約しているか不明。

	

Animatorの生成・play() 呼び出し箇所。




applyPose.ts

	

省略された関節が前フレームの姿勢を保持する。モーションデータが全関節を常に指定する設計か不明。

	

poses.ts、全モーション定義、遷移テスト。




materials.ts

	

gradientMap は複数の MeshToonMaterial で共有される。Material破棄後にTextureを解放する所有者がいるか不明。

	

Materialの生成・破棄箇所。




hud.ts

	

requestAnimationFrame() によるフォーカス処理が破棄後にも実行される可能性。

	

HUDの生成・破棄ライフサイクル。

追加すべきテスト

テスト

	

検出する問題




HUD dispose() 後のクリック

	

イベントリスナーが残る問題




HUD dispose() 後のDOM確認

	

進捗目盛りが残る問題




makeGradientTexture() の上下端の色検証

	

グラデーションの上下反転




VRMロード失敗後の開始操作

	

モデルなしでゲームが開始できる問題




敵プレビューの frames=abc / facing=abc

	

NaNによるカメラ・姿勢破損




敵プレビューのリサイズ

	

Renderer / Cameraの不整合




敵プレビューのDPR上限

	

高DPR端末での描画バッファ肥大化




プレビュー生成・破棄の反復

	

RAF・Renderer・GPUリソースの残留

修正優先順: 1（VRM失敗時の開始禁止）→ 2（HUD解除）→ 3（グラデーション）→ 4・6（プレビューのリサイズ・入力検証）→ 5・7（負荷・ライフサイクル）。

なお、提示されたテスト110件がすべて成功していても、上記のHUD破棄、VRMロード失敗、プレビューURL入力、リサイズを検証している証拠にはなりません。現状のテスト結果だけでこれらの欠陥を否定することはできません。