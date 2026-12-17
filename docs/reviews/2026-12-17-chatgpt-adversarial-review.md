

Worked for 12s
Adversarial code review

Request
changes
 Overall assessment: Major correctness problems.

This commit makes a useful architectural move by deriving preview configuration from game/rules.ts, but the implementation does not actually reproduce the game's timing semantics. There are several places where the viewer claims to show real combat behavior while producing a different sequence of events.

The biggest problems are:

The contact freeze prevents the attack animation from reaching its actual contact frame.

The enemy-attack combo never plays an enemy attack.

The simulation clock and animation clocks diverge during hitstop.

Enemy reaction timing is derived from the wrong game rule.

The debug controls can create inconsistent states that the viewer reports as valid.

I would not trust this viewer for combat timing validation until the first four issues are fixed.

Findings
1. [major] Hitstop freezes the attack before its actual contact frame

File: src/preview/main.ts, approximately lines 255–270 and 295–310.

This is the most important bug in the commit.

The scheduling clock and animation clock are separate:

ts
elapsed += delta;

for (let i = scheduled.length - 1; i >= 0; i--) {
  if (scheduled[i]!.at <= elapsed) {
    const [event] = scheduled.splice(i, 1);
    event!.fn();
  }
}

Later:

ts
const stopped = hitstop > 0;
if (stopped) {
  hitstop = Math.max(0, hitstop - delta);
} else {
  // animator.update(delta)
}

Consider a punch with:

ts
activeStart = 0.22 / 1.7; // ~0.1294 seconds
hitstop = 0.055;

When elapsed first crosses 0.1294 seconds, the scheduled event fires.

However, the animator has only advanced through the previous frame. The current frame's animator.update(delta) is skipped because the event has just set hitstop.

Consequently, the viewer freezes the player before the animation reaches the nominal contact time.

At 60 FPS, this is approximately one frame early.

The error is especially problematic because the entire purpose of this change is to synchronize hit effects with actual animation contact.

Required fix:

Define one authoritative simulation clock and make contact events occur at the corresponding animation time.

At minimum, establish whether the contact event is evaluated before or after animation advancement. Do not use a clock that advances independently of the animation clock.

Add a deterministic test asserting that the player's animation time at contact equals the expected active-frame time, within a documented tolerance.

2. [major] The enemy-attack combo never plays the enemy attack animation

File: src/preview/main.ts, approximately lines 135–153 and 255–280.

The enemy-attack configuration is:

ts
'enemy-attack': {
  player: 'idle',
  playerSpeed: 1,
  contact: ENEMIES.grunt.attackActive,
  target: 'player',
  reaction: 'hurt',
  // ...
},

But combo() always executes:

ts
enemyPlay('idle', 0);
selectMotion(c.player, c.playerSpeed);

Then, at contact:

ts
if (c.target === 'enemy') {
  enemyKnock = c.knockback;
  enemyPlay(c.reaction, ...);
} else {
  playerKnock = c.knockback;
  selectMotion(c.reaction, c.reactionSpeed);
}

There is no call to:

ts
enemyPlay('attack');

The actual sequence is:

Enemy plays idle.

Player plays idle.

After 0.34 seconds, the player gets hurt.

The enemy remains idle.

The UI advertises ATTACK → HURT, but the attack itself is completely absent.

This is not a visual discrepancy. It means the enemy-attack preview cannot validate enemy attack animation timing at all.

Required fix:

Represent the attacker's motion separately from the target's reaction.

For example:

ts
attacker: 'enemy',
attackMotion: 'attack',
targetReaction: 'hurt',

Start the enemy attack when the combo starts. Schedule the player's reaction at the correct contact frame.

Also test that the enemy animator actually reaches attack before the player transitions to hurt.

3. [major] Hitstop does not stop the simulation clock

File: src/preview/main.ts, approximately lines 288–320.

The implementation explicitly says:

ts
// Contact freeze: hold both poses exactly as they are during the hit window.

But the simulation clock continues advancing:

ts
elapsed += delta;

The animator clocks stop:

ts
if (stopped) {
  hitstop = Math.max(0, hitstop - delta);
}

This creates two different notions of time.

elapsed advances during hitstop.

animator.currentTime does not.

enemyAnimator.currentTime does not.

Scheduled events continue to become eligible.

Currently there is only one scheduled event per combo, so this is partly masked. But the architecture is already incorrect for extending combos with multiple contacts, chained hits, or timed enemy actions.

For example, a future two-hit sequence could have its second event execute while both characters are still frozen.

Worse, the second event could change the animation while the first contact is supposedly still being held.

Required fix:

Use simulation time that pauses during hitstop, or explicitly distinguish wall-clock time from combat simulation time.

All gameplay-related scheduled events must use the combat clock.

Add a test that schedules an event during hitstop and verifies that it cannot execute until the simulation resumes.

4. [major] Enemy hurt animation uses the player's hurt duration

File: src/preview/main.ts, approximately lines 105–135.

The shared speed is calculated as:

ts
const HURT_SPEED =
  (REACTIONS.find((m) => m.id === 'hurt')?.duration ?? 0.42)
  / STAGE.hurtTime;

This is then used for both:

Player receiving an enemy attack.

Enemy receiving a player attack.

But the rules explicitly define different durations:

ts
STAGE.hurtTime = 0.38
ts
ENEMIES.grunt.hurtTime = 0.34

The enemy hurt animation is therefore configured to play at the player's reaction duration rather than the grunt's.

Assuming the reaction clip duration is the same, the enemy's animation takes 0.38 seconds instead of 0.34 seconds.

That's approximately a 12% discrepancy.

This directly contradicts the comment claiming the viewer uses the same rules as the game.

Required fix:

Calculate reaction speeds independently:

ts
playerHurtSpeed = hurtClipDuration / STAGE.hurtTime;
enemyHurtSpeed = hurtClipDuration / ENEMIES.grunt.hurtTime;

Do not share a timing constant just because both reactions use the same motion ID.

Also consider the boss separately if boss reaction timing is ever exposed in the viewer.

5. [major] Knockback continues during hitstop, but the character's animation and transform are updated on different clocks

File: src/preview/main.ts, approximately lines 298–315.

The code says:

ts
// Knockback decays independently of animation time (and keeps running during hitstop).
const decay = Math.exp(-delta * 9);
enemyKnock *= decay;
playerKnock *= decay;
enemyRig.root.position.z = enemyBaseZ + enemyKnock;
rig.root.position.z = -playerKnock;

This is a questionable simulation decision.

During hitstop:

Character animation is frozen.

Character root translation continues.

Knockback decays.

The VRM group continues receiving root transform updates.

The result is that the characters visibly move while their poses are frozen.

That might be intentional for a particular hit effect, but it is not equivalent to a conventional combat hitstop where the affected simulation is paused.

There is also an asymmetry in how this is presented: the comment claims the poses are held exactly, but the characters' world transforms are changing.

Required fix:

Decide whether hitstop freezes:

Animation only.

Animation and character movement.

All combat simulation except visual effects.

Then implement and document that behavior consistently.

Right now the implementation mixes all three interpretations.

At minimum, add a deterministic test checking character positions throughout hitstop.

6. [major] The viewer automatically gets enemies up immediately after their down animation

File: src/preview/main.ts, approximately lines 215–230.

The enemy playback completion handler does this:

ts
const onComplete = motion.loop
  ? undefined
  : id === 'down'
    ? () => enemyAnimator.play('getup', {
        blendDuration: 0,
        onComplete: toIdle
      })
    : toIdle;

There is no use of:

ts
ENEMIES.grunt.downTime
ENEMIES.grunt.getupTime

The game rules specify:

ts
downTime: 1.4,
getupTime: 0.66,

But the viewer chains directly from the down animation to getup.

This means the viewer cannot reproduce the actual knockdown recovery sequence.

A viewer intended to tune fight combos should not silently replace a 1.4-second recovery period with immediate recovery.

This also affects the player-side selectMotion() implementation, which similarly chains down into getup without a configurable ground recovery interval.

Required fix:

Model down duration separately from animation duration.

The down animation should settle into the down pose, remain there for the configured recovery interval, and then transition into getup.

If the viewer intentionally uses a simplified sequence, do not claim that it reproduces the game's actual combat behavior.

7. [major] The distance debug control is misleading and does not control the actual contact geometry

File: src/preview/main.ts, approximately lines 255–280 and 405–415.

The debug API says:

ts
/** Set the enemy's resting distance in metres (also the spark position). */
distance(z: number): void {
  enemyBaseZ = z;
  enemyRig.root.position.z = z + enemyKnock;
}

But the combo's contact spark uses:

ts
c.target === 'enemy' ? c.distance * 0.55 : 0.12

It does not use enemyBaseZ.

Furthermore, combo() resets the enemy distance:

ts
enemyBaseZ = c.distance;
enemyRig.root.position.z = c.distance;

Therefore:

Setting the distance before starting a combo has no effect.

Setting it after starting a combo moves the enemy but does not move the spark.

The debug documentation implies the spark follows the configured distance, but it does not.

The distance setter also accepts arbitrary values, including negative, infinite, and NaN values.

Required fix:

Have one authoritative enemy position and derive the contact location from the actual attacker/target positions.

Validate the distance input.

If distance is intended to be a temporary override for testing attack reach, do not overwrite it unconditionally when starting a combo.

8. [major] The contact offset can manufacture hits outside the actual active window

File: src/preview/main.ts, approximately lines 255–280.

The debug API exposes:

ts
combo(name: ComboName, contactOffset = 0)

And schedules:

ts
schedule(c.contact + contactOffset, () => {
  // Always produce a hit.
});

There is no validation against:

ts
ATTACKS[attackId].activeStart
ATTACKS[attackId].activeEnd

A caller can shift the contact by several seconds and still get:

A hit spark.

Hitstop.

Knockback.

A hurt reaction.

Even when the attack animation has already completed.

That is not timing validation. It is an unconditional scripted hit with a movable timestamp.

This is particularly misleading because the documentation calls these timings the real active windows.

Required fix:

Either:

Restrict contact offsets to the actual active window, or

Explicitly label the feature as an artificial timing override that bypasses hit detection.

For genuine combat validation, the hit should only occur when the attack is active and the target is within reach.

9. [minor] player and reaction are typed as arbitrary strings

File: src/preview/main.ts, approximately lines 80–105.

ts
interface Combo {
  player: string;
  reaction: string;
}

This defeats the type safety available from the motion maps.

A typo such as:

ts
player: 'gyaku-zukii'

will compile.

Then:

ts
selectMotion(c.player, c.playerSpeed);

silently returns because the motion cannot be found.

The scheduled hit still executes.

The viewer can therefore display a successful combo despite the attacker never playing the intended animation.

The same problem exists for reaction.

Required fix:

Use derived ID types:

ts
type PlayerMotionId = typeof ALL_MOTIONS[number]['id'];
type EnemyMotionId = typeof ENEMY_MOTIONS[number]['id'];

Use separate types for player and enemy reactions.

Do not make invalid animation IDs a runtime-only failure.

10. [minor] Invalid or negative contact offsets are not handled

File: src/preview/main.ts, approximately lines 255–280.

This is accepted:

ts
combo('punch', -10);

The event is scheduled in the past and executes on the next tick.

This is also accepted:

ts
combo('punch', Number.NaN);

The scheduled event never executes because comparisons against NaN are false.

The result is a combo that plays indefinitely without ever producing its expected contact.

Infinite offsets have similar problems.

Required fix:

Validate all public debug API arguments:

Number.isFinite(contactOffset)

Valid combo name.

Valid distance.

Positive finite step size.

Nonnegative finite advancement duration.

Reject invalid inputs explicitly rather than silently producing broken playback.

11. [minor] advance() does not advance the requested duration

File: src/preview/main.ts, approximately lines 420–425.

ts
const steps = Math.max(
  1,
  Math.round(Math.min(seconds, 10) / step)
);

for (let i = 0; i < steps; i++) tick(step);

There are several problems:

The requested duration is rounded to a number of steps.

The actual advancement is steps * step, not seconds.

Negative durations still advance at least one step.

A zero step produces an infinite loop.

A negative step can move simulation time backwards.

NaN can result in zero iterations.

For a deterministic debug API, this is unnecessarily unreliable.

For example, requesting 0.01 seconds with a 1/60 step advances approximately 0.0167 seconds.

That matters when testing contact boundaries.

Required fix:

Validate the inputs and explicitly handle the remaining fractional timestep.

A deterministic advance API should have a clearly documented relationship between requested and actual simulated duration.

12. [minor] reset() does not dispose the shared geometries

File: src/preview/hitFx.ts, approximately lines 35–50 and 95–110.

The materials are disposed:

ts
spark.starMat.dispose();
spark.ringMat.dispose();

But these geometries remain allocated:

ts
const starGeo = starGeometry(5, 1, 0.4);
const ringGeo = new THREE.RingGeometry(0.34, 0.46, 28);

There is no disposal method in the HitFx interface.

This is not an immediate per-spark leak because the geometries are shared and created only once.

However, the component has no proper lifecycle cleanup. If the preview scene is recreated or the effect is reused in a different lifecycle, those GPU resources cannot be released through the interface.

Required fix:

Add a dispose() method that:

Resets active sparks.

Disposes shared geometries.

Removes the effect group from the scene.

This is lower priority than the timing defects.

Cross-cutting problems

These are issues that make the commit harder to trust beyond individual bugs.

A. The viewer is not actually using the complete game combat rules

The code imports:

ts
ATTACKS, ENEMIES, STAGE

But the implementation only partially consumes those definitions.

Game rule

	

Viewer behavior




Attack active start

	

Used for scheduling




Attack active end

	

Ignored




Attack duration

	

Ignored




Attack reach

	

Used to initialize distance




Attack knockback

	

Used




Attack hitstop

	

Used




Enemy attack active

	

Used for scheduling




Enemy attack animation

	

Never started




Enemy hurt time

	

Ignored




Enemy down time

	

Ignored




Enemy getup time

	

Ignored




Player hurt time

	

Used

The viewer is sharing configuration values, not reproducing the combat system.

That distinction needs to be made explicit.

B. There is no preview test coverage

The repository has tests for animation, grounding, joint limits, and simulation, but nothing for src/preview.

This commit introduces:

A new effect lifecycle.

A second animation controller.

A scheduler.

A hitstop implementation.

Four combo definitions.

A public debug API.

Cross-system timing calculations.

None of those new behaviors have automated coverage.

The bugs above are exactly the sort of problems that deterministic tests should catch.

I would add tests for:

Contact occurs at the intended animation time.

Hitstop freezes the intended clocks.

Enemy attacks actually play.

Player and enemy hurt durations are independently correct.

Knockdown recovery respects the game rules.

Contact outside the active window does not register as a real hit.

Distance changes affect both collision/contact position and visual feedback.

Invalid debug API arguments are rejected.

Recommended fix order

Priority

	

Finding

	

Severity




1

	

Contact freezes animation early

	

Major




2

	

Enemy attack animation never plays

	

Major




3

	

Simulation clock continues through hitstop

	

Major




4

	

Wrong hurt duration for enemies

	

Major




5

	

Knockback behavior contradicts freeze semantics

	

Major




6

	

Down/getup recovery ignores game timings

	

Major




7

	

Distance setter does not control spark position

	

Major




8

	

Contact offset bypasses active windows

	

Major




9

	

Motion IDs are untyped strings

	

Minor




10

	

Invalid offsets accepted

	

Minor




11

	

advance() is not duration-accurate

	

Minor




12

	

Shared geometries lack disposal

	

Minor

Final verdict
Do not merge without fixes

The fundamental problem is that this commit presents itself as a game-rule-driven combat preview, but it is still primarily a collection of scripted animation transitions.

The shared constants create an appearance of synchronization without guaranteeing that the animations, hit events, hitstop, and reactions actually occur on the same simulation timeline.

My minimum acceptance criteria would be:

Fix contact-frame synchronization.

Implement the missing enemy attack.

Separate combat time from wall-clock time and define hitstop semantics.

Use the correct reaction timing for each target.

Respect knockdown recovery timings.

Add deterministic tests for all four combos.

Until those are done, the viewer can produce convincing-looking fight sequences that are mechanically wrong. That's worse than having no combat preview at all, because it gives developers false confidence when tuning the actual game.

