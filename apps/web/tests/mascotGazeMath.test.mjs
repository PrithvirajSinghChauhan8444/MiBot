import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCursorGaze } from '../src/components/mascot/mascotGazeMath.ts';

const rect = { left: 100, top: 100, width: 120, height: 120 };

test('returns null for a non-rendered avatar rect', () => {
  assert.equal(computeCursorGaze({ left: 0, top: 0, width: 0, height: 0 }, 10, 10), null);
});

test('looks right and down with positive gaze offsets, limiting the downward roll', () => {
  const farRight = computeCursorGaze(rect, 900, 100 + 120 * 0.44);
  const farDown = computeCursorGaze(rect, 160, 900);
  assert.ok(farRight && farRight.x > 24 && Math.abs(farRight.y) < 0.01);
  assert.ok(farDown && farDown.y > 9 && Math.abs(farDown.x) < 0.01);
  assert.ok(farDown && farDown.y <= 10.5 + 0.001);
});

test('looks left and up with wide vertical range', () => {
  const farLeft = computeCursorGaze(rect, -500, 100 + 120 * 0.44);
  const farUp = computeCursorGaze(rect, 160, -500);
  assert.ok(farLeft && farLeft.x < -24);
  assert.ok(farUp && farUp.y < -18);
  assert.ok(farUp && Math.abs(farUp.y) > 10.5);
});

test('scales subtle near-center glances and clamps far cursor range', () => {
  const near = computeCursorGaze(rect, 160 + 10, 100 + 120 * 0.44);
  const far = computeCursorGaze(rect, 5000, 100 + 120 * 0.44);
  assert.ok(near && near.x > 0 && near.x < 3);
  assert.ok(far && Math.abs(far.x - 26) < 0.001);
});

test('returns neutral gaze at the exact face center', () => {
  const center = computeCursorGaze(rect, 160, 100 + 120 * 0.44);
  assert.deepEqual(center, { x: 0, y: 0 });
});
