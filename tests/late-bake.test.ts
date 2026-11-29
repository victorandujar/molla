import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lateBakeOpen, madridIso } from '../src/lib/domain';

// Wednesday's bake closes on Monday at 20:00 (Madrid).
const closed = {
  status: 'CLOSED' as const,
  deadline: madridIso('2026-11-30', '20:00'),
};
const at = (date: string, time: string) => Date.parse(madridIso(date, time));

test('a bake closed earlier today still takes the owner’s late orders', () => {
  assert.equal(lateBakeOpen(closed, at('2026-11-30', '21:00')), true);
  assert.equal(lateBakeOpen(closed, at('2026-11-30', '23:59')), true);
});

test('not before its close, nor from the next day on', () => {
  assert.equal(lateBakeOpen(closed, at('2026-11-30', '19:59')), false);
  assert.equal(lateBakeOpen(closed, at('2026-12-01', '00:01')), false);
  assert.equal(lateBakeOpen(closed, at('2026-12-01', '09:00')), false);
});

test('never a completed bake', () => {
  assert.equal(
    lateBakeOpen({ ...closed, status: 'COMPLETED' }, at('2026-11-30', '21:00')),
    false,
  );
});
