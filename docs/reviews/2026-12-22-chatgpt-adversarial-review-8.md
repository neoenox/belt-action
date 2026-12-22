# Web ChatGPT adversarial review — round 8 (2026-12-22)

Subject: GitHub repository URL integration (`https://github.com/neoenox/belt-action`, main @ 4ca3f68). ChatGPT fetched the repository itself; no pasted payload.
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

Verdict: REQUEST CHANGES

Commit reviewed: 4ca3f687d9445481ff83c8122f0949dec5a535bf (main, 2026-12-21).

I found 1 MAJOR and 2 MINOR findings. The main functional problem is that the responsive layout removes the keyboard instructions on mobile without providing an alternative input mechanism. There is also a deployment-path inconsistency and a gap between the player-grounding tests and the actual VRM model.

No additional findings in the inspected build configuration warrant a severity rating.

Findings
1. [MAJOR] Mobile layout makes the game unplayable on touchscreen devices

Files:

src/game/input.ts:13-20, 30-48, 62-64

src/game/game.css:628-630, 659-678

index.html:76-85

Evidence:

The input implementation registers only keyboard events:

TypeScript
target.addEventListener('keydown', onKeyDown);
target.addEventListener('keyup', onKeyUp);
target.addEventListener('blur', onBlur);

Movement and attacks are exclusively mapped to keyboard codes.

Meanwhile, the responsive CSS explicitly removes the keyboard control legend:

CSS
@media (max-width: 760px) {
  .controls {
    display: none;
  }
}

Portrait mode displays only a message recommending landscape orientation.

There are no corresponding touchscreen movement or attack controls in the supplied HTML or input implementation.

Reproduction:

Open the game on an Android smartphone.

Start the game using the on-screen button.

Rotate the device to landscape.

Attempt to move or attack using touchscreen input.

Neither movement nor attacks can be triggered.

The game accepts the initial button interaction, but gameplay subsequently requires a physical keyboard.

Minimal fix:

Implement touch controls:

Left/right movement.

Main and low combos.

Direct attacks.

Special attack.

Use pointer events with appropriate pointer capture and cancellation handling.

Alternatively, explicitly declare touchscreen gameplay unsupported and avoid presenting the responsive layout as a playable mobile experience.

2. [MINOR] Relative Vite base conflicts with the absolute VRM asset URL

Files:

vite.config.ts:3-4

src/main.ts:29-40

Evidence:

Vite is configured with:

TypeScript
base: './',

But the player model is loaded using:

TypeScript
mod.loadVrmPlayer('/models/aaa.vrm')

These paths have different deployment semantics.

The absolute model URL always resolves from the domain root, regardless of the application's deployment directory.

Reproduction:

Build the application.

Deploy the generated files under a subdirectory, for example /belt-action/.

Open /belt-action/.

Observe the VRM request.

The browser requests:

プレーンテキスト
/models/aaa.vrm

instead of:

プレーンテキスト
/belt-action/models/aaa.vrm

The model-loading failure prevents starting a game.

This does not affect deployment at the domain root.

Minimal fix:

Use Vite's configured base URL:

TypeScript
mod.loadVrmPlayer(
  `${import.meta.env.BASE_URL}models/aaa.vrm`
)

Add a production-build test that verifies asset resolution under a non-root deployment path.

3. [MINOR] Player grounding tests do not validate the actual VRM geometry

File: tests/feet.test.ts:10-20

Evidence:

The test explicitly creates synthetic geometry:

TypeScript
const footGeometry = new THREE.CapsuleGeometry(
  0.041, 0.092, 4, 10
);

footGeometry.rotateX(Math.PI / 2);
footGeometry.translate(0, -0.03, 0.068);

It attaches that geometry to the procedural test rig.

The comments acknowledge that the actual player model is now VRM-only.

Consequently, the test verifies grounding against an assumed foot envelope, not the actual player model's shoe geometry.

A different shoe shape, mesh offset, or foot orientation in aaa.vrm can produce visible floor penetration or floating while this test continues passing.

Reproduction:

Modify the VRM shoe geometry or its ankle-relative offset.

Introduce a sole extending below the synthetic capsule's assumed envelope.

Run npm test.

The existing grounding test still evaluates the unchanged synthetic capsule.

Minimal fix:

Add an asset-backed grounding test:

Load public/models/aaa.vrm.

Measure the actual transformed shoe/sole geometry.

Apply representative player motions.

Verify floor penetration and floating-foot tolerances.

Keep the existing synthetic geometry tests as fast unit tests.

Test quality assessment

Area

	

Assessment




Combat simulation

	

Existing regression coverage




Animation interpolation

	

Good unit-level coverage




Joint limits

	

Extensive sampled-motion coverage




Grounding

	

Good synthetic geometry coverage; actual VRM gap




FX lifecycle

	

Regression coverage exists




CSS/responsive layout

	

No browser-level regression tests found




Touchscreen input

	

No coverage; corresponding functionality absent




Build configuration

	

Basic TypeScript and Vite build checks

One important distinction: vite.config.ts:12 specifies the Node test environment. The current test suite therefore does not exercise actual browser layout, viewport changes, CSS visibility, or touchscreen interaction.

The three tests added in review6.test.ts validate helper functions, not the actual browser integration.

Build/configuration assessment

No confirmed additional build-breaking defect found in the inspected configuration.

build runs TypeScript checking before Vite.

Both HTML entry points are configured.

TypeScript strict mode is enabled.

Vitest is configured to discover tests/**/*.test.ts.

A package lockfile is present.

I did not execute the repository's build or test commands in this review, so their current pass status is unverified.

Final assessment

Do not consider this round fully resolved yet.

Priority:

MAJOR: Provide functional touchscreen controls or explicitly restrict mobile gameplay.

MINOR: Make VRM asset loading compatible with the configured relative deployment base.

MINOR: Validate grounding against the actual VRM geometry.

I found no reason to report additional CSS styling issues merely for aesthetic differences. The findings above concern observable functionality, deployment correctness, and test reliability.