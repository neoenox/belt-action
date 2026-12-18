Round 3 adversarial review — belt-action
Verdict: fix first

The round-2 changes address several real defects, but the supplied evidence does not establish that the grounding regression is adequately tested under motion, and there is still a simulation-time defect in stepGame().

I am distinguishing implementation defects from test-coverage defects. Passing 61 tests, typecheck, and production build does not establish that the runtime behavior is correct.

1. Round-2 findings: disposition

#

	

Previous finding

	

Verdict

	

Assessment




1

	

advance() lost simulation time crossing hitstop end

	

Fixed in preview

	

tick() consumes the frozen portion and processes the remaining delta. advance() delegates to tick(), including its final partial step.




2

	

advance() silently truncated durations over 10 seconds

	

Fixed

	

Durations over 10 seconds now throw instead of silently truncating.




3

	

Contact validation checked nominal rather than sampled contact time

	

Fixed in principle

	

The scheduled event checks the elapsed playback time when it executes, rather than trusting only the nominal scheduled time.




4

	

stepGame() could skip a valid player active window with coarse dt

	

Fixed

	

The interval-overlap condition detects an active window crossed between the previous and current action times.




5

	

Grounding correction weight jumped discontinuously at zero penetration

	

Fixed in the shown weighting logic

	

The continuous target weight is evaluated across the zero-clearance boundary. The additional penetration response does not, by itself, establish a new discontinuity in the resulting weight because the target is already clamped to 1 near zero clearance.




6

	

Grounding regression test only checked the lowest foot

	

Fixed for planted motions

	

worstFoot checks the higher foot for idle and attack. It does not impose that condition on walk, which is reasonable if the gait is expected to lift a foot.




7

	

Attack input during hitstop was discarded

	

Fixed for the hitstop path

	

stepGame() stores an attack input in bufferedAttack while hitstop is active.




8

	

Grounding tests lacked transient behaviour

	

Not fixed

	

The new convergence test exercises repeated correction of one static pose. The motion tests repeatedly settle individual sampled poses. Neither tests grounding while a pose is continuously changing from frame to frame.




9

	

Boss-scale grounding was not covered

	

Fixed

	

The tests include ENEMIES.boss.scale (1.12), as well as grunt scale and the unscaled rig.




10

	

Hit spark aged during hitstop

	

Fixed in the shown preview tick

	

The spark update is inside the non-frozen time advancement path.

2. Remaining findings
Major — stepGame() discards simulation time when a frame crosses the end of hitstop

Location: src/game/sim.ts, stepGame() hitstop branch.

The hitstop branch subtracts dt from the remaining hitstop and returns immediately. That means a frame whose dt exceeds the remaining hitstop duration loses the portion of the frame after hitstop should have ended.

Example:

Remaining hitstop: 0.02 seconds.

Incoming simulation step: 0.05 seconds.

Expected: 0.02 seconds frozen, then 0.03 seconds of normal simulation.

Actual: the whole step returns without advancing normal simulation.

This is the same class of time-loss defect that was addressed in the preview's tick() implementation, but the game simulation path still needs equivalent handling.

Required fix: Consume min(hitstop, dt) as frozen time, then pass the remaining positive delta through the normal simulation update. Preserve the intended input-buffer behavior across the transition.

Required regression test: Set hitstop to a known remaining duration, call stepGame() with a larger dt, and verify that normal simulation advances by precisely the excess duration.

Major — Grounding tests still do not test grounding during animation transitions

Location: tests/enemyFeet.test.ts, settledLowestSoleY() and the enemy grounding motion loop.

The test repeatedly applies the same sampled pose for 90 iterations:

TypeScript
for (let i = 0; i < 90; i++) {
  applyPose(rig, pose);
  groundFeet(rig, 0, 1 / 60);
}

That verifies convergence toward a static pose. It does not verify the behavior that matters during gameplay: the animation changes the authored joint rotations every frame, while grounding has to track those changes without visible pops, excessive lag, or transient penetration.

The 24 samples per motion are also independently settled. They do not form a continuous animation sequence.

Consequently, the test can pass even if the grounding system behaves badly during:

A transition from idle into an attack.

A transition from attack into idle.

A walking foot planting or lifting.

A rapid change in ankle orientation.

A motion whose worst penetration occurs between the 24 sampled times.

The existing monotonic test does not close this gap: it repeatedly corrects one fixed pose, rather than applying changing poses.

Required fix: Add a time-sequential test. Sample the motion in chronological order, apply each new pose once per frame, run grounding once per frame, and measure both feet after every update. Include motion transitions, not just individual settled poses.

The test should record maximum penetration, maximum clearance, and maximum frame-to-frame sole displacement. The tolerances should be based on the intended animation behavior, not on a test that allows the solver to settle for 90 frames before measurement.

Minor — advance() does not fully honor its exact-duration contract for tiny remainders

Location: src/preview/main.ts, advance().

The implementation returns total, but only simulates the remainder when:

TypeScript
if (rest > 1e-9) tick(rest);

For a positive remainder at or below that threshold, the method reports the full requested duration without simulating all of it.

The discrepancy is tiny, but the API comment explicitly promises deterministic advancement by exactly the requested duration. The return value is therefore not necessarily the actual simulated advancement.

Required fix: Either process every positive remainder, or explicitly define and return the duration actually simulated. Do not report a duration that was not advanced.

3. Areas not established as defective

These are not additional findings, but they are worth keeping separate from the confirmed defects.

Combo timer and chain progression: The supplied evidence does not establish that the combo window is shorter than the attack duration. I cannot call this a defect without the relevant rule values and a test demonstrating the timing failure.

Buffered input after being hit: The hitstop buffer is cleared when updatePlayer() processes the next applicable player state. The supplied implementation does not establish that a buffered attack incorrectly executes after recovery.

Boss grounding: Boss scale is now explicitly included. That fixes the missing scale coverage, but does not compensate for the missing sequential-motion test.

Grounding convergence: The static convergence test is useful evidence for that narrow case. It is not evidence of stable behavior under continuously changing animation poses.

4. Required work before shipping

Fix the stepGame() hitstop boundary so the post-hitstop remainder is simulated.

Add sequential, per-frame grounding tests for changing animation poses and transitions.

Resolve the advance() sub-nanosecond remainder contract discrepancy.

Rerun the 61 tests, typecheck, and production build, then report the new test count and the specific regression cases added.

Final verdict: fix first. The preview's time advancement and several earlier defects are materially improved, but the game simulation still drops time at the hitstop boundary, and the grounding tests still do not validate the transient behavior required by the runtime.

