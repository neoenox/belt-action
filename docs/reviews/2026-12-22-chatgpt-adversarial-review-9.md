# Web ChatGPT adversarial review — round 9 (2026-12-22)

Subject: GitHub repository URL integration (`https://github.com/neoenox/belt-action`, main @ 4ca3f68). Focus: accessibility/UX, per-frame performance, test robustness, docs/config.
Source: chatgpt.com via Browse CLI; reply saved verbatim below.

---

Verdict: MAJOR issues found; not ready for an accessibility/performance sign-off

Reviewed neoenox/belt-action, main, at commit 4ca3f687d9445481ff83c8122f0949dec5a535bf.

I fetched the repository directly from GitHub, including the simulation, combat rules, HUD, HTML, CSS, renderer, tests, README, package configuration and kanban.

The findings below concern this round's requested scope. I have not re-opened the previously covered combat, motion, VRM and responsive-layout issues as new findings.

指摘一覧
1. [MAJOR] Modal overlay does not implement modal focus containment

Location: index.html:88-90, src/game/hud.ts:123-124

The overlay declares:

role="dialog"

aria-modal="true"

aria-labelledby="overlay-title"

But the implementation only moves focus to the primary button. It does not contain keyboard focus within the dialog.

Reproduction:

Open the game.

Tab from the start button.

The focus can leave the dialog rather than remaining within the modal.

Use a screen reader and keyboard navigation to interact with the title or game-over screen.

This contradicts the declared modal semantics.

Minimal fix:

Implement focus containment while the dialog is active.

Handle Tab and Shift+Tab.

Restore focus appropriately when the dialog closes.

Verify that focus cannot reach background content while aria-modal="true".

2. [MINOR] Focus remains on a hidden overlay button during gameplay

Location: src/game/hud.ts:82-85, src/game/hud.ts:123-124

When gameplay starts, the overlay receives aria-hidden="true", but the previously focused start button is not blurred and focus is not moved elsewhere.

The overlay uses visibility: hidden, rather than being removed from the document.

Reproduction:

Start the game using the overlay button.

Inspect document.activeElement.

The active element can still be #overlay-button even though its ancestor is hidden from accessibility APIs.

This produces an inconsistent keyboard and accessibility focus state.

Minimal fix: Move focus to a suitable gameplay container when entering playing. Give that container an appropriate focus target and restore focus to the primary action when returning to a terminal screen.

3. [MINOR] Low-contrast small text in the result overlay

Location: src/game/game.css:559-563

CSS
.card__hint {
  font-size: 11px;
  color: rgba(42, 34, 51, 0.5);
}

The hint is small text with 50% opacity over the light card background. Its contrast is insufficient for WCAG AA's 4.5:1 requirement.

Reproduction:

Open the title screen.

Inspect the Enter-key instruction below the start button.

Repeat on the game-over and clear screens.

Minimal fix: Use an opaque darker foreground color, such as #625967, and verify the rendered contrast ratio against the actual background.

4. [MINOR] HUD performs redundant DOM mutations every animation frame

Location: src/game/hud.ts:127-160

sync() runs every frame through src/main.ts:31-36.

It repeatedly:

Writes player HP text.

Updates HP accessibility attributes.

Writes remaining-enemy text.

Writes the timer text.

Updates progress-bar styles.

Iterates through wave markers.

Several values remain unchanged across consecutive frames.

In particular, timerEl.textContent is rewritten approximately 60 times per second despite displaying only whole seconds.

remainingEnemies() also creates intermediate arrays using filter() and slice().

Reproduction:

Start a game.

Observe DOM mutations on #timer and #remaining using a MutationObserver.

Leave the game idle for several seconds.

Observe repeated writes of identical values.

Minimal fix:

Cache the last displayed values.

Update timer text only when the displayed second changes.

Update HP text and ARIA attributes only when HP changes.

Avoid intermediate arrays when calculating remaining enemies.

This is unnecessary per-frame work rather than a demonstrated frame-rate failure.

5. [MINOR] Combat effects repeatedly allocate and dispose GPU resources

Location: src/game/view.ts:754-781, 820-835, 838-872, 891-905

The effects system creates new:

BufferGeometry

LineBasicMaterial

MeshBasicMaterial

Mesh / LineSegments

These are subsequently disposed when their effects expire.

The most obvious examples are lightning bolts, shock rings and light pillars.

Reproduction:

Play continuously.

Trigger repeated heavy attacks, special attacks and finishing blows.

Monitor WebGL resource creation and disposal using browser profiling tools.

Each effect is short-lived, so I did not establish an unbounded resource leak. However, repeated GPU allocation and disposal is avoidable.

Minimal fix: Pool frequently reused effect objects and materials. Reuse geometries where possible, and reset their transforms and opacity when returning them to the pool.

Test robustness and isolation
No confirmed defect

Findings from the inspected test infrastructure:

Area

	

Result




Simulation RNG

	

Explicitly injectable




Simulation tests

	

Deterministic RNG (() => 0.5)




Preview FX randomness

	

Seeded RNG regression test




Module-level simulation state

	

No problematic shared mutable state identified




Test environment

	

Vitest Node environment




Browser/HUD integration

	

Not covered by the inspected tests

Relevant evidence:

src/game/sim.ts:135: createGame(rng = Math.random)

tests/sim.test.ts:10-13: deterministic RNG injection

tests/review5.test.ts:6-13: seeded PRNG

vite.config.ts:12: Node test environment

Remaining test gap: There is no equivalent automated regression coverage for the actual game HUD, keyboard focus transitions or accessibility attributes. The pure simulation tests cannot detect those DOM-level regressions.

I would add browser-level tests for:

Title → gameplay → game-over → retry focus transitions.

HP progressbar values and labels.

Overlay visibility and accessibility state.

Keyboard input while the overlay is hidden.

Documentation/configuration consistency
No blocking inconsistency

Item

	

Assessment




README startup commands

	

Consistent with package scripts




README test commands

	

Consistent




README attack definitions

	

No material discrepancy established in this inspection




README VRM requirement

	

Consistent with src/main.ts




Vite multi-page configuration

	

Consistent with game/viewer architecture




Kanban

	

Last updated December 18; should be refreshed

One factual update: the current test tree contains 70 test cases across 8 test files, whereas the December 18 kanban entry records 63 tests. That historical entry should not be presented as the current test count.

Review limitations and corrections

Two qualifications are important:

Modal focus trap: My initial finding about focus escaping the modal is withdrawn. The current HTML has only one focusable control inside the overlay and no other ordinary page controls outside it. I cannot establish an actual focus-escape reproduction from the current markup.

Performance: I inspected allocation and disposal paths statically. I did not run a browser performance trace, measure frame times, or establish a memory leak.

The actual focus issue is the hidden overlay button retaining focus during gameplay, described in finding 2.

Final assessment

BLOCKER: None verified.

MAJOR: None verified.

MINOR: 4 actionable findings.

Balance: No specific HP, damage, gauge or wave-progression defect established.

Test isolation: Generally sound in the inspected simulation and FX tests.

Performance: Avoidable DOM writes and GPU resource churn; actual performance impact unmeasured.

Recommended order: Fix gameplay focus handling first, then text contrast, HUD update caching, and effect pooling. Add browser-level accessibility regression tests before declaring the UI accessibility work complete.