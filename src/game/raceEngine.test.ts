import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RUNNER_NAMES, TRACK_LENGTH_METERS } from './constants';
import {
  createRaceState,
  formatFinishTime,
  parseRosterText,
  stepRace,
} from './raceEngine';

function createSeededRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('default roster contains 49 runners, excludes 김도현, and assigns blue hair to 류인식', () => {
  assert.equal(DEFAULT_RUNNER_NAMES.length, 49);
  assert.equal(DEFAULT_RUNNER_NAMES[0], '류인식');
  assert.equal(DEFAULT_RUNNER_NAMES[48], '루디');
  assert.equal(DEFAULT_RUNNER_NAMES.includes('김도현'), false);

  const sim = createRaceState(DEFAULT_RUNNER_NAMES, createSeededRng(99));
  const ryu = sim.runners.find((r) => r.name === '류인식');
  assert.ok(ryu);
  assert.equal(ryu!.hairColor, '#2563eb');
});

test('parseRosterText supports newline and comma-separated names', () => {
  const parsed = parseRosterText('김철수, 이영희\n박민수 ,  최지우\n\n');
  assert.deepEqual(parsed, ['김철수', '이영희', '박민수', '최지우']);
});

test('49-runner race completes around ~70s total with strictly unique 0.001s finish times', () => {
  const rng = createSeededRng(12345);
  const sim = createRaceState(DEFAULT_RUNNER_NAMES, rng, TRACK_LENGTH_METERS);
  sim.started = true;

  let sawLeadChange = false;
  let sawFinalSpurt = false;
  let firstFinishTime: number | null = null;
  let allFinishTime: number | null = null;
  let steps = 0;

  while (!sim.allFinished && steps < 10000) {
    const events = stepRace(sim, 0.05, rng);
    for (const ev of events) {
      if (ev.type === 'lead_change') sawLeadChange = true;
      if (ev.type === 'final_spurt') sawFinalSpurt = true;
      if (ev.type === 'first_finish' && firstFinishTime === null) {
        firstFinishTime = ev.time ?? null;
      }
      if (ev.type === 'all_finish' && allFinishTime === null) {
        allFinishTime = ev.time ?? null;
      }
    }
    steps++;
  }

  assert.equal(sim.allFinished, true, 'All 49 runners should finish the race');
  assert.equal(sim.finishedCount, 49);
  assert.equal(sawLeadChange, true, 'Should experience lead changes during the race');
  assert.equal(sawFinalSpurt, true, 'Should trigger final spurt at 80% track mark');

  assert.ok(firstFinishTime !== null, 'First finisher time should be recorded');
  assert.ok(allFinishTime !== null, 'All-finish time should be recorded');
  assert.ok(
    allFinishTime! >= 66 && allFinishTime! <= 74,
    `Expected total race completion near ~70s, got ${allFinishTime}s (first at ${firstFinishTime}s)`,
  );

  // Verify strictly zero ties across all 49 runners!
  const sorted = [...sim.runners].sort((a, b) => a.rank - b.rank);
  const seenTimes = new Set<number>();
  for (let i = 0; i < sorted.length; i++) {
    const runner = sorted[i];
    assert.equal(runner.rank, i + 1);
    assert.ok(runner.finishTime !== null);
    assert.equal(seenTimes.has(runner.finishTime!), false, `Duplicate finish time: ${runner.finishTime}`);
    seenTimes.add(runner.finishTime!);
    if (i > 0) {
      assert.ok(
        runner.finishTime! > sorted[i - 1].finishTime!,
        `Rank ${runner.rank} time must be strictly greater than rank ${i}`,
      );
    }
  }
});

test('formatFinishTime formats mm:ss.mmm accurately', () => {
  assert.equal(formatFinishTime(90.432), '01:30.432');
  assert.equal(formatFinishTime(5.007), '00:05.007');
});
