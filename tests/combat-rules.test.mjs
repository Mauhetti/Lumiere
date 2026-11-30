import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceJumpTime, JUMP_OUTBOUND_SPEED, JUMP_TAKEOFF, LANDING_TIME, relicWindowOpenAt, RETURN_TAKEOFF } from '../src/dragon/jumpTiming.ts'
import { HITS_TO_PROVOKE_JUMP, recordRelicStoneHit } from '../src/dragon/relicProgress.ts'
import { attackContactAt } from '../src/duel/attackTiming.ts'
import { defenseOutcome, gradeDefense, lightPunchOpensDoor } from '../src/duel/rules.ts'
import { shieldCounterDamage, SHIELD_COUNTER_SHOTS } from '../src/duel/shieldCounterTiming.ts'

test('Light Punch needs three successful beats across the full sequence', () => {
  assert.equal(lightPunchOpensDoor([true, false, true, false, true, false]), true)
  assert.equal(lightPunchOpensDoor([true, true, false, false, false, false]), false)
  assert.equal(lightPunchOpensDoor([true, true, true]), false)
})

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('five separate hits provoke the jump and further hits do not carry over', () => {
  let hits = 0
  for (let i = 1; i <= 5; i++) {
    hits = recordRelicStoneHit(hits, false)
    assert.equal(hits, i)
  }
  assert.equal(hits, HITS_TO_PROVOKE_JUMP)
  assert.equal(recordRelicStoneHit(4, true), 4)
  assert.equal(recordRelicStoneHit(hits, false), 5)
})

test('the relic window covers takeoff and exactly three seconds on the ground', () => {
  assert.equal(relicWindowOpenAt(1.999), false)
  assert.equal(relicWindowOpenAt(2), true)
  assert.equal(relicWindowOpenAt(advanceJumpTime(LANDING_TIME, 2.999)), true)
  near(advanceJumpTime(LANDING_TIME, 3), RETURN_TAKEOFF)
  assert.equal(relicWindowOpenAt(RETURN_TAKEOFF), false)
  near(advanceJumpTime(JUMP_TAKEOFF, 1), JUMP_TAKEOFF + JUMP_OUTBOUND_SPEED)
  near(advanceJumpTime(LANDING_TIME - 0.1, 3.3), RETURN_TAKEOFF + 0.3 - 0.1 / JUMP_OUTBOUND_SPEED)
})

test('perfect blocks gain one charge, partial blocks retain charges, and failed blocks clear them', () => {
  assert.equal(gradeDefense(0.64, 'block'), 'orange')
  assert.equal(gradeDefense(0.64, 'dodge'), 'green')
  assert.deepEqual(defenseOutcome('green', 'block', 2), { damage: 0, shields: 3 })
  assert.deepEqual(defenseOutcome('orange', 'block', 2), { damage: 7, shields: 2 })
  assert.deepEqual(defenseOutcome('red', 'block', 2), { damage: 15, shields: 0 })
  assert.deepEqual(defenseOutcome('green', 'dodge', 2), { damage: 0, shields: 2 })
})

test('defense and VFX share the three distinct breath contact times', () => {
  near(attackContactAt('charged'), 1.41)
  near(attackContactAt('volley', 0), 1.41)
  near(attackContactAt('volley', 1), 1.59)
  near(attackContactAt('volley', 2), 1.77)
  near(attackContactAt('bite'), 1.23)
})

test('a missed Shield Counter still fires and a perfect combo deals the full four hits', () => {
  const damage = (hits) => SHIELD_COUNTER_SHOTS.map(shot => shieldCounterDamage(shot.damage, hits))
  assert.deepEqual(damage(0), [5, 1, 1, 1])
  assert.deepEqual(damage(2), [15, 2, 2, 2])
  assert.deepEqual(damage(4), [25, 3, 3, 3])
})
