import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isQuiet, nextSendTime, toClock, toMinutes } from '../src/quiet-hours.ts';

const overnight = { start: '21:00', end: '08:00' };
const lunch = { start: '12:00', end: '13:30' };

test('toMinutes parses H:MM and HH:MM', () => {
  assert.equal(toMinutes('08:30'), 510);
  assert.equal(toMinutes('7:05'), 425);
  assert.throws(() => toMinutes('24:00'));
});

test('toClock pads hours and minutes', () => {
  assert.equal(toClock(425), '07:05');
  assert.equal(toClock(0), '00:00');
});

test('a daytime window includes its start and excludes its end', () => {
  assert.equal(isQuiet('12:00', lunch), true);
  assert.equal(isQuiet('13:29', lunch), true);
  assert.equal(isQuiet('13:30', lunch), false);
  assert.equal(isQuiet('11:59', lunch), false);
});

test('an overnight window covers the late evening and the early morning', () => {
  assert.equal(isQuiet('21:00', overnight), true);
  assert.equal(isQuiet('23:45', overnight), true);
  assert.equal(isQuiet('03:10', overnight), true);
});

test('an overnight window does not cover the daytime', () => {
  assert.equal(isQuiet('08:00', overnight), false);
  assert.equal(isQuiet('14:00', overnight), false);
  assert.equal(isQuiet('20:59', overnight), false);
});

test('a message outside quiet hours goes out at once', () => {
  assert.deepEqual(nextSendTime('9:15', overnight), { time: '09:15', nextDay: false });
});

test('a message queued during lunch waits for the end of the window', () => {
  assert.deepEqual(nextSendTime('12:10', lunch), { time: '13:30', nextDay: false });
});

test('a message queued late in the evening waits until the next morning', () => {
  assert.deepEqual(nextSendTime('22:30', overnight), { time: '08:00', nextDay: true });
});

test('a message queued after midnight goes out the same morning', () => {
  assert.deepEqual(nextSendTime('01:15', overnight), { time: '08:00', nextDay: false });
});
