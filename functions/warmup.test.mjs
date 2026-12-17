import assert from 'node:assert/strict';
import test from 'node:test';
import { shelf } from './index.mjs';
import { warmSlots } from './warmup.mjs';

test('the deployed HTTPS function can scale to zero', () => {
  assert.equal(shelf.__endpoint.minInstances, 0);
});

const hour = Date.parse('2026-12-17T09:00:00Z');

test('jitter stays bounded across the hour for every combination of extremes', () => {
  for (let mask = 0; mask < 16; mask++) {
    let index = 0;
    const slots = warmSlots(hour, () => (mask & (1 << index++) ? 60 : -60));
    assert.equal(slots.length, 4);
    const times = [hour, ...slots.map((s) => s.time), hour + 3600000];
    for (let i = 1; i < times.length; i++) {
      const gap = (times[i] - times[i - 1]) / 60000;
      assert(gap >= 10 && gap <= 14);
    }
  }
});

test('retrying cannot multiply tasks or schedule a burst of past slots', () => {
  const keys = (start, offset) => warmSlots(start, () => offset).map((s) => s.id);
  const ids = keys(hour, 60);
  assert.deepEqual(keys(hour + 10000, -60), ids);
  assert.deepEqual(keys(hour + 30 * 60000, 0), ids.slice(2));
  assert.deepEqual(keys(hour + 55 * 60000, 0), []);
  assert.equal(new Set([...ids, ...keys(hour + 3600000, 60)]).size, 8);
});
