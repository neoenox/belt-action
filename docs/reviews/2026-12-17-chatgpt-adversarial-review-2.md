Adversarial code review — belt-action
FIX FIRST

Verdict: fix first.

The implementation has several real correctness problems. In particular, advance() does not simulate the requested duration correctly when hitstop is crossed, the preview can report a hit after the actual animation has passed its active window, and the grounding implementation contains an explicit discontinuity that contradicts its no-pop guarantee.

The 49 passing tests, typecheck and production build do not establish the behavioral claims under review.

I distinguish confirmed defects from test-coverage weaknesses below. Line numbers are approximate because the supplied excerpts do not include repository line numbers.

Findings
1. [MAJOR] advance() silently loses simulation time when a tick crosses the end of hitstop

File: src/preview/main.ts, tick() — approximately lines 350–365.

TypeScript
const stopped = hitstop > 0;
if (stopped) {
  hitstop = Math.max(0, hitstop - delta);
} else {
  elapsed += delta;
  // ...
}

The decision to freeze is made once, at the beginning of the tick.

Consider:

Remaining hitstop: 0.01 seconds.

Requested tick: 0.05 seconds.

The entire 0.05-second tick enters the stopped branch. Only 0.01 seconds were actually needed to finish hitstop.

The remaining 0.04 seconds are discarded.

Consequences:

elapsed advances by less than the requested duration.

Animation playback loses time.

Scheduled events execute late.

Knockback decay starts late.

Results depend on the chosen advance() step size.

This is not merely a rendering discrepancy. It changes the simulated timeline.

Required fix: Split the tick at the hitstop boundary. Consume the stopped portion, then simulate the remaining portion normally.

For example:

TypeScript
if (hitstop > 0) {
  const frozenDt = Math.min(hitstop, delta);
  hitstop -= frozenDt;
  delta -= frozenDt;
}

if (delta > 0) {
  // Advance animation and combat clock by remaining delta.
}

The implementation must also handle hitstop initiated partway through a tick without advancing the remaining time incorrectly.

2. [MAJOR] advance() does not simulate the requested duration for inputs greater than 10 seconds

File: src/preview/main.ts, debug advance() — approximately lines 500–515.

TypeScript
const total = Math.min(seconds, 10);

The API silently truncates requests.

For example:

TypeScript
advance(15);

returns 10, not 15.

The documentation explicitly describes this cap, so this is not an accidental implementation discrepancy. However, it directly contradicts the broader claim that advance() simulates exactly the requested duration.

There are two possible contracts:

Exact requested duration: remove the cap.

Maximum supported duration: retain the cap, but make truncation an explicit API contract rather than describing the operation as exact advancement.

Required fix: Decide which contract the debug API promises. If exact advancement is required, remove the silent truncation.

3. [MAJOR] Preview contact validation checks the nominal time, not the actual sampled contact time

File: src/preview/main.ts, combo() and tick() — approximately lines 320–345 and 365–380.

The validation is:

TypeScript
if (
  contact < c.active.start - 1e-6 ||
  contact > c.active.end + 1e-6
) {
  throw new Error(...);
}

This validates the scheduled timestamp.

But event execution is:

TypeScript
if (scheduled[i]!.at <= elapsed) {
  const [event] = scheduled.splice(i, 1);
  event!.fn();
}

There is no upper-bound check against the active window at execution time.

Consider a punch with:

Active window: 0.10–0.15 seconds.

Scheduled contact: 0.10 seconds.

Tick size: 0.20 seconds.

After the tick:

elapsed is 0.20.

The animation has advanced to 0.20.

The scheduled contact event still executes.

The viewer therefore applies the hit reaction after the animation has passed the active window.

lastHit.contact records the nominal timestamp, concealing the actual discrepancy.

This is particularly important because the viewer's stated purpose is to validate the game's real combat timing.

Required fix:

Use a time-stepped event scheduler that either:

Splits animation advancement at the scheduled contact timestamp; or

Samples the animation at the exact contact timestamp before applying the event.

Simply adding another active-window check would prevent some false hits but would not provide exact contact playback.

Assessment: The offset validation is useful, but it does not establish the claimed timing equivalence.

4. [MAJOR] stepGame() can completely skip a valid player attack window

File: src/game/sim.ts, updatePlayer() — approximately lines 240–260.

TypeScript
player.actionTime += dt;

if (
  attack &&
  player.actionTime >= attack.activeStart &&
  player.actionTime <= attack.activeEnd + 1e-9
) {
  resolvePlayerHits(state, attack);
}

The active window is evaluated only at the end of the current simulation step.

Consider:

Active window: 0.10–0.15 seconds.

Previous action time: 0.08 seconds.

dt: 0.10 seconds.

The new action time is 0.18 seconds.

The attack never registers, even though the step crossed the entire active window.

This is a genuine simulation correctness problem for variable or sufficiently large timesteps.

The preview has a related problem, but the game simulation and preview fail differently:

Game simulation: can miss the attack entirely.

Preview: can execute the scheduled hit after the active window.

Required fix: Detect interval intersection:

TypeScript
const previousTime = player.actionTime;
player.actionTime += dt;

const crossedActiveWindow =
  previousTime <= attack.activeEnd &&
  player.actionTime >= attack.activeStart;

The implementation must then resolve hits at the appropriate contact time, not merely at the end of the step.

A fixed timestep can reduce exposure but does not replace correct interval handling.

5. [MAJOR] Grounding has a discontinuous correction-weight jump at zero penetration

File: src/character/grounding.ts, groundFeet() — approximately lines 155–175.

TypeScript
if (clearance < 0) {
  const wReq = Math.min(
    1,
    -clearance / (CLEARANCE - clearance) + 0.15,
  );

  if (wReq > st.w) st.w = wReq;
}

This explicitly overrides the gradual exponential interpolation.

Consider two consecutive frames:

Measured clearance

	

Minimum correction weight




+0.001 m

	

No forced correction




-0.001 m

	

0.227

A penetration of only 1 mm can therefore force the correction weight to approximately 0.227 immediately.

The hysteresis and exponential approach do not prevent this jump.

Consequences:

Visible knee snapping.

Sudden ankle orientation changes.

Discontinuous character motion when crossing the floor boundary.

Different results depending on small animation or floating-point variations.

This directly contradicts the stated guarantee that engaging and releasing the IK never pops.

Required fix: Replace the discontinuous minimum-weight override with a continuous penetration-response function. If immediate floor protection is necessary, use a correction that guarantees the required clearance without abruptly changing the entire leg pose.

Do not claim pop-free behavior based solely on hysteresis.

6. [MAJOR] The grounding regression test does not detect one foot floating above the floor

File: tests/enemyFeet.test.ts, motion sampling loop — approximately lines 55–75.

TypeScript
const lowest = Math.min(left, right);

This is the wrong measurement for testing maximum sole gap.

Suppose:

プレーンテキスト
left sole  = 0.012 m
right sole = 0.250 m

The test measures:

プレーンテキスト
lowest = 0.012 m

It reports a perfect result even though the other foot is floating 25 cm above the ground.

The following assertion therefore does not establish that both feet are planted:

TypeScript
expect(worstGap).toBeLessThan(0.04);

The same issue affects the scale-invariance assertion, which also measures only the lower of the two feet.

Required fix:

Measure penetration and gap independently for each foot.

For example:

TypeScript
const worstGap = Math.max(left, right);
const worstSink = Math.max(-left, -right);

If certain motions intentionally lift one foot, define which foot is expected to be grounded at each sampled time. Do not silently treat the lowest of both feet as evidence that both are grounded.

This is a significant test-design defect.

7. [MAJOR] Input received during hitstop is discarded rather than buffered

File: src/game/sim.ts, stepGame() — approximately lines 420–440.

TypeScript
if (state.hitstop > 0) {
  state.hitstop = Math.max(0, state.hitstop - dt);
  return;
}

The return happens before:

TypeScript
updatePlayer(state, input, dt);

Meanwhile, src/game/input.ts consumes the pending attack edge on every read():

TypeScript
const attack = pendingAttack;
pendingAttack = null;

Reproduction:

Player lands a punch.

Hitstop begins.

Player presses J during hitstop.

Input is read and consumed.

stepGame() returns early.

The combo queue is never updated.

The attack press is lost.

This matters because the implementation specifically claims that the one-button combo buffers input during a swing.

Hitstop is part of that swing's execution, not an unrelated gameplay state.

Required fix: Preserve pending attack input across hitstop, or explicitly buffer it before the hitstop early return.

The input must still be consumed only once and must not produce duplicate combo transitions.

8. [MINOR] Grounding tests do not test the transient behavior that the implementation claims to guarantee

File: tests/enemyFeet.test.ts, settledLowestSoleY() — approximately lines 35–45.

TypeScript
for (let i = 0; i < 90; i++) {
  applyPose(rig, pose);
  groundFeet(rig, 0, 1 / 60);
}

Every sample receives 90 correction iterations before measurement.

That is 1.5 seconds of simulated correction.

Consequently, the test primarily establishes a settled-state property.

It does not establish:

No pop when IK first engages.

No overshoot during correction.

No transient floor penetration.

No pop when IK disengages.

Stable behavior when switching rapidly between poses.

Stable behavior during large dt values.

A system can fail all those transient requirements and still pass this test.

Required fix: Add separate transition tests that measure the sole positions and joint rotations after every correction frame, starting from zero IK weight.

Include both engagement and release, and inspect maximum transient deviation rather than only the final settled pose.

9. [MINOR] Boss-scale grounding is not covered by the supplied regression test

File: tests/enemyFeet.test.ts, scale selection — approximately lines 48–50.

TypeScript
const scale = ENEMIES.grunt.scale;

The supplied test exercises the grunt's 1.06 scale.

The project context states that the boss uses 1.12.

The implementation's use of world-space segment lengths is directionally correct for scaled rigs. However, passing the grunt test does not establish the same result for the boss.

In particular, different proportions, pose extremes and joint configurations can affect the IK reach limits.

Required fix: Parameterize the regression test over both enemy scales and verify each rig configuration independently.

This is a coverage gap, not proof that the 1.12 implementation is broken.

10. [MINOR] The preview hit spark continues aging during hitstop

File: src/preview/main.ts, tick() — approximately lines 350–355.

TypeScript
hitFx.update(delta);

const stopped = hitstop > 0;

The hit effect updates before the hitstop check.

src/preview/hitFx.ts then advances its spark age:

TypeScript
spark.age += dt;

Therefore, during hitstop:

Character poses freeze.

Root knockback freezes.

Combat clock freezes.

Hit sparks continue fading and expanding.

The result is not a complete visual contact freeze.

This may be an intentional visual choice, but the current implementation and comments imply consistent freezing.

Required fix: Decide whether hit effects should freeze or continue during hitstop. If the intended behavior is a complete freeze, move the update into the non-stopped branch or pass only the non-stopped portion of the timestep.

Claims verification

Claim

	

Verdict

	

Evidence




Viewer contact equals game's active window

	

Not established

	

Nominal timestamp validation does not guarantee exact sampled contact.




Combo offsets cannot fake hits outside active window

	

Partial

	

Offset validation works, but coarse ticks can execute events after the window.




advance() simulates exactly requested duration

	

False

	

Hitstop boundary loses time; durations above 10 seconds are truncated.




IK works with 1.06x scale

	

Supported

	

World-space segment lengths are appropriate; supplied test gives limited settled-state evidence.




IK cannot pop or overshoot

	

Not established

	

Discontinuous weight override and no transient regression test.




Combo buffers input

	

Partial

	

Buffers during ordinary attack updates, but loses inputs during hitstop.




Combo resets after its window

	

Mostly supported

	

startComboAttack() resets the step when the timer has expired.




Combo cannot get stuck

	

No confirmed defect

	

Normal completion clears attack state and consumes the queued flag.




Hitstop freezes poses and root motion

	

Partial

	

Main pose and knockback freeze, but sparks continue updating.




Hitstop freezes combat clock consistently

	

False for large ticks

	

The entire tick is discarded when hitstop ends partway through it.

Recommended fix order

I would not spend time on cosmetic changes or broad refactoring. Address the demonstrated behavioral defects in this order:

Priority

	

Finding

	

Required work




1

	

#1

	

Correct hitstop boundary integration in tick().




2

	

#3

	

Exact preview contact-time sampling.




3

	

#4

	

Game attack-window interval handling.




4

	

#7

	

Preserve combo input during hitstop.




5

	

#5

	

Remove grounding correction discontinuity.




6

	

#6

	

Correct per-foot regression measurements.




7

	

#8

	

Add transient grounding tests.




8

	

#2

	

Clarify or correct the advance() duration contract.




9

	

#9

	

Add boss-scale regression coverage.




10

	

#10

	

Make hit-FX hitstop behavior consistent with the intended contract.

Final verdict
FIX FIRST

The most serious problem is the time model.

The preview, game simulation and debug advancement currently do not share sufficiently precise timestep semantics. This undermines the central claim that the viewer faithfully represents the combat system.

The grounding implementation has a separate issue: its steady-state test results are being used to imply transient stability that has not actually been tested.

I would not approve this revision as satisfying its stated requirements.

The 49 passing tests demonstrate that the existing test suite passes, not that the advertised timing, buffering and no-pop guarantees hold.

