# Web ChatGPT adversarial review — round 4 (2026-12-21)

Subject: commits #33..#42 (combat variety, FX, special/finisher, viewer cinematics)
Source: chatgpt.com via Browse CLI; full transcript reply saved verbatim below.

---

Verdict: FIX FIRST

The simulation has two concrete state-management defects, plus an enemy-combo contact-validation defect. These affect gameplay correctness, not presentation. The current 101 passing tests do not establish correctness of the new attack queueing, multi-hit interactions, or hitstop boundaries.

I would not accept commits #33–#42 as production-ready until the first three findings are addressed.

1. Findings
[MAJOR] 1. Combo and direct attack queues can coexist, causing phantom attacks

Location: src/game/sim.ts:350–355, attack completion block around lines 370–383.

Problem

While attacking, combo requests set:

TypeScript
player.comboQueued = true;
player.comboQueuedChain = attackInput;

Direct attacks independently set:

TypeScript
player.queuedAttack = attackInput;

Neither branch clears the other queue.

At attack completion, combo has unconditional priority:

TypeScript
if (player.comboQueued) {
  // Start combo
} else if (player.queuedAttack) {
  // Start direct attack
}

The losing queue is not cleared.

Reproduction

Start a J combo.

While the first punch is playing, press L.

Press J again before the punch finishes.

The punch completes.

The queued J combo starts.

The second combo attack completes.

The previously queued L uppercut unexpectedly starts.

The direct attack survives across an unrelated combo transition.

The reverse ordering also produces surprising behavior: a queued combo overrides a previously queued direct attack.

Minimal fix

Make the queues mutually exclusive.

When receiving a combo request:

TypeScript
player.queuedAttack = null;
player.comboQueued = true;
player.comboQueuedChain = attackInput;

When receiving a direct request:

TypeScript
player.comboQueued = false;
player.comboQueuedChain = null;
player.queuedAttack = attackInput;

Also clear both queues when consuming either one at attack completion.

Missing tests

Direct → combo during one attack.

Combo → direct during one attack.

Multiple direct inputs during one attack.

Combo chain transition followed by verification that no stale direct attack starts.

Queue cancellation after enemy interruption.

[MAJOR] 2. Boss combo second strike uses stale player position

Location: src/game/sim.ts, updateEnemies(), enemy attack second-strike block.

Problem

The enemy's player-relative measurements are calculated before processing the first strike:

TypeScript
const dxPlayer = player.x - enemy.x;
const dist = Math.abs(dxPlayer);
enemy.facing = dxPlayer >= 0 ? 1 : -1;

The first strike can then call:

TypeScript
applyEnemyHit(state, enemy, def, move);

That function changes:

player.x through knockback.

player.facing.

player.action.

However, the second strike subsequently checks the old inFront and dist values.

TypeScript
if (inFront && dist <= move.reach && player.action !== 'down') {
  applyEnemyHit(...);
}

The second strike therefore does not validate actual contact at its own impact.

Reproduction

Start a boss combo attack.

Allow the first strike to connect near the edge of its reach.

The first strike pushes the player outside the second strike's reach.

Advance simulation until the second strike.

The second strike can still connect using the original distance.

This also means a player repositioned between strikes can be hit using obsolete contact information.

Minimal fix

Recalculate player-relative distance and facing at the second impact.

For example:

TypeScript
const secondDx = player.x - enemy.x;
const secondDist = Math.abs(secondDx);
const secondInFront = secondDx * enemy.facing > 0;

if (
  secondInFront &&
  secondDist <= move.reach &&
  player.action !== 'down'
) {
  applyEnemyHit(
    state,
    enemy,
    def,
    move,
    move.second.damage,
    move.second.knockback,
  );
}

The exact facing policy should remain consistent with the intended attack direction.

Missing tests

First strike connects; knockback moves player outside second-strike reach.

First strike connects; player moves behind enemy before second strike.

First strike connects; player remains within reach.

First strike misses; second strike must not connect.

First strike kills player; second strike must not execute.

[MAJOR] 3. Hitstop does not freeze the remainder of the frame in which it is triggered

Location: src/game/sim.ts, stepGame().

Problem

Hitstop is generated inside updatePlayer() through resolvePlayerHits():

TypeScript
state.hitstop = Math.max(
  state.hitstop,
  attack.hitstop + killFreeze,
);

But the current simulation order is:

TypeScript
updatePlayer(state, input, dt);
updateWaves(state);
updateEnemies(state, dt);

Consequently, when a player attack establishes hitstop, enemy simulation still advances by the full dt in that same step.

The hitstop check only happens at the beginning of the next stepGame() call.

Reproduction

Arrange a player hit and an enemy attack whose active frame occurs during the same simulation step.

Let the player hit establish hitstop.

updateEnemies() still advances the enemy by the entire step duration.

The enemy can execute its attack during the newly established hitstop.

This produces an inconsistent freeze boundary: the player attack registers, but other simulation actors continue advancing.

The discrepancy is particularly visible with coarse fixed-step advancement and simultaneous combat events.

Minimal fix

Define an explicit simulation ordering for hitstop generated during a step.

The simulation should not advance the remaining world time after hitstop becomes active.

One approach is to split the step at the combat event boundary. Another is to defer all world updates consistently to the next fixed tick, if that is the intended hitstop model.

Do not simply skip updateEnemies() after updatePlayer() without accounting for elapsed simulation time and other state updates.

Missing tests

Hitstop generated by a normal hit.

Hitstop generated by a kill.

Enemy attack active frame coinciding with player hit.

Multiple enemies attacking during the hitstop-triggering frame.

Large dt crossing the hitstop boundary.

Identical simulated outcomes under different render-frame batching.

[MINOR] 4. Window blur does not clear pending attack or primary-button edges

Location: src/game/input.ts, onBlur().

Current implementation:

TypeScript
const onBlur = (): void => {
  down.clear();
};

Problem

The handler clears held movement keys but leaves:

TypeScript
pendingAttack
primaryPressed

untouched.

Reproduction

Press J.

Before the game consumes the input, switch browser tabs.

Return to the game.

Call read().

The previously pending J attack is delivered.

The same issue applies to Enter/R through consumePrimary().

This can produce unexpected attacks or unintended start/retry actions after focus changes.

Minimal fix

TypeScript
const onBlur = (): void => {
  down.clear();
  pendingAttack = null;
  primaryPressed = false;
};

Missing tests

Attack keydown followed by blur before read().

Enter keydown followed by blur before consumePrimary().

Held movement key followed by blur.

Blur followed by a fresh keydown.

2. Areas requiring additional verification

These are not confirmed defects. The supplied excerpts do not contain enough implementation to establish them.

Area

	

Status

	

Missing evidence




Player attack active windows

	

Partially verified

	

Tests for every new attack's exact active boundaries




Rush punch movement

	

Partially verified

	

Tests for coarse-step movement across active-window boundaries




Special gauge

	

Partially verified

	

Tests for multiple simultaneous kills, gauge saturation and special cancellation




Special super armour

	

Partially verified

	

Tests for enemy attacks during the complete special animation




Grab/throw

	

Partially verified

	

Tests for holder death, interruption, simultaneous grabs and release




Enemy stun

	

Partially verified

	

Tests for repeated stagger application and recovery timing




Kill freeze

	

Partially verified

	

Tests for multiple kills during one swing and freeze duration




Trail geometry

	

Incomplete

	

Full updateTrailGeometry, creation and disposal implementations




Sparks/slashes/rings/bolts

	

Incomplete

	

Spawn functions, lifetime limits and disposal implementations




Point lights

	

Incomplete

	

Pool initialization, allocation and reuse




Viewer overlay lifecycle

	

Incomplete

	

Complete preview update loop and reset/dispose implementation




Sim/view event ordering

	

Incomplete

	

Complete view.update() implementation




Animation timing

	

Incomplete

	

Full motion definitions and animation mixer update code

3. Specific test gaps

The reported 101 passing tests are insufficient for this change set.

I would add the following regression coverage before accepting these commits.

Test group

	

Required cases




Attack queue

	

Combo/direct mutual exclusion, stale queue prevention, interruption




Combo chains

	

J→J→J, K→K→K, chain switching, expired combo window




Contact

	

Exact activeStart, exact activeEnd, just outside both boundaries




Fixed timestep

	

Coarse-step attack windows, rush displacement, hitstop boundary




Enemy combo

	

First-hit knockback, second-hit reach recalculation, first-hit miss




Grab

	

Successful throw, interrupted grab, dead holder, release exactly once




Stun

	

Repeated low kicks, knockdown during hurt, recovery boundary




Gauge

	

99→100, saturation, multiple kills, special cost, insufficient gauge




Reset

	

Reset during special, reset during kill freeze, reset during active grab




View lifecycle

	

Repeated attack effects, repeated reset, dispose with active effects




Viewer

	

Replay special during active banner, finish during special, repeated finish

4. Acceptance priority

P0 — Fix before further acceptance

Required

Queue mutual exclusion and stale queue cleanup.

Recalculate contact for the boss's second strike.

Establish consistent hitstop timing across the simulation step.

P1 — Fix before release

Required

Clear pending input edges on blur.

Add the missing regression tests.

Complete FX and viewer lifecycle inspection.

Scope limitation: This review is based exclusively on the supplied payload. I have not inspected the repository itself. In particular, I am not declaring the omitted FX spawn functions, animation loop, or preview update loop leak-free.

Final decision: FIX FIRST. The two attack-queue fields currently permit contradictory pending state, and the boss's second strike does not perform a fresh contact check. Those are independently reproducible simulation defects. Passing typecheck, build, and the existing 101 tests does not resolve either one.