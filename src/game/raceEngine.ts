import {
  DEFAULT_RUNNER_NAMES,
  FINAL_SPURT_START_METERS,
  HAIR_COLORS,
  SKIN_TONES,
  TRACK_LENGTH_METERS,
  TRACK_WIDTH_METERS,
  UNIFORM_PALETTES,
} from './constants';

export type RunnerMotionState = 'normal' | 'boost' | 'slump' | 'spurt' | 'finished';

export interface RunnerState {
  id: number;
  bibNumber: number;
  name: string;
  laneX: number;
  targetLaneX: number;
  distance: number;
  speed: number;
  baseSpeed: number;
  phase: number;
  state: RunnerMotionState;
  stateTimer: number;
  rank: number;
  prevRank: number;
  rankDelta: number;
  finishTime: number | null;
  paletteIndex: number;
  hairStyle: number;
  hairColor: string;
  skinTone: string;
}

export type RaceEventType =
  | 'race_start'
  | 'lead_change'
  | 'big_surge'
  | 'final_spurt'
  | 'first_finish'
  | 'all_finish';

export interface RaceEvent {
  type: RaceEventType;
  runnerName?: string;
  runnerId?: number;
  rank?: number;
  time?: number;
}

export interface RaceSimulation {
  runners: RunnerState[];
  elapsedTime: number;
  started: boolean;
  finalSpurtTriggered: boolean;
  firstFinisherId: number | null;
  finishedCount: number;
  allFinished: boolean;
  lastFinishTimestamp: number;
  currentLeaderId: number | null;
  lastCommentaryRankTime: number;
  trackLength: number;
}

export function parseRosterText(input: string): string[] {
  const tokens = input
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return tokens;
}

export function formatFinishTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const adjustedSecs = ms === 1000 ? secs + 1 : secs;
  const adjustedMs = ms === 1000 ? 0 : ms;
  const finalMins = adjustedSecs >= 60 ? mins + 1 : mins;
  const finalSecs = adjustedSecs >= 60 ? adjustedSecs - 60 : adjustedSecs;
  return `${String(finalMins).padStart(2, '0')}:${String(finalSecs).padStart(2, '0')}.${String(
    adjustedMs,
  ).padStart(3, '0')}`;
}

export function formatRaceClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(
    2,
    '0',
  )}`;
}

export function formatRankingsText(runners: RunnerState[]): string {
  const sorted = [...runners].sort((a, b) => a.rank - b.rank);
  const lines = [
    '🏆 3D 실시간 마라톤 챔피언십 최종 순위표',
    '========================================',
    ...sorted.map((r) => {
      const timeStr = r.finishTime !== null ? formatFinishTime(r.finishTime) : `${r.distance.toFixed(1)}m`;
      return `${String(r.rank).padStart(2, ' ')}위 | #${String(r.bibNumber).padStart(2, '0')} ${r.name} | ${timeStr}`;
    }),
  ];
  return lines.join('\n');
}

export function createRaceState(
  names: string[] = DEFAULT_RUNNER_NAMES,
  rng: () => number = Math.random,
  trackLength: number = TRACK_LENGTH_METERS,
): RaceSimulation {
  const validNames = names.length >= 2 ? names : DEFAULT_RUNNER_NAMES;
  const count = validNames.length;
  const usableHalfWidth = TRACK_WIDTH_METERS * 0.44;
  const cols = Math.min(10, count);
  const rows = Math.ceil(count / cols);

  const runners: RunnerState[] = validNames.map((name, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const colFrac = cols > 1 ? col / (cols - 1) : 0.5;
    const jitterX = (rng() - 0.5) * 0.45;
    const laneX = -usableHalfWidth + colFrac * usableHalfWidth * 2 + jitterX;
    // Slight staggered grid at start (within 0..1.5m behind start line) so everyone starts together cleanly
    const startOffset = rows > 1 ? -(row * 0.75) : 0;

    return {
      id: idx + 1,
      bibNumber: idx + 1,
      name,
      laneX,
      targetLaneX: laneX,
      distance: startOffset,
      speed: 0,
      baseSpeed: 11.95 + (rng() - 0.5) * 0.45, // ~70s total finish across 900m
      phase: rng() * Math.PI * 2,
      state: 'normal',
      stateTimer: 0.6 + rng() * 1.8,
      rank: idx + 1,
      prevRank: idx + 1,
      rankDelta: 0,
      finishTime: null,
      paletteIndex: idx % UNIFORM_PALETTES.length,
      hairStyle: Math.floor(rng() * 5),
      hairColor:
        name.trim() === '류인식'
          ? '#2563eb'
          : HAIR_COLORS[Math.floor(rng() * HAIR_COLORS.length)],
      skinTone: SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)],
    };
  });

  return {
    runners,
    elapsedTime: 0,
    started: false,
    finalSpurtTriggered: false,
    firstFinisherId: null,
    finishedCount: 0,
    allFinished: false,
    lastFinishTimestamp: 0,
    currentLeaderId: runners[0]?.id ?? null,
    lastCommentaryRankTime: 0,
    trackLength,
  };
}

export function stepRace(
  sim: RaceSimulation,
  rawDt: number,
  rng: () => number = Math.random,
): RaceEvent[] {
  if (!sim.started || sim.allFinished) {
    return [];
  }

  const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
  const prevElapsed = sim.elapsedTime;
  sim.elapsedTime += dt;

  const events: RaceEvent[] = [];
  const totalRunners = sim.runners.length;
  const spurtThreshold = sim.trackLength * (FINAL_SPURT_START_METERS / TRACK_LENGTH_METERS);
  const halfWidth = TRACK_WIDTH_METERS * 0.44;

  // Determine current max distance to compute pack dynamics
  let maxDist = 0;
  for (const r of sim.runners) {
    if (r.distance > maxDist) maxDist = r.distance;
  }

  if (!sim.finalSpurtTriggered && maxDist >= spurtThreshold) {
    sim.finalSpurtTriggered = true;
    events.push({ type: 'final_spurt', time: sim.elapsedTime });
  }

  // Track runners who cross the finish line this step so we can resolve exact sub-frame crossing order
  const newFinishers: { runner: RunnerState; exactCrossTime: number }[] = [];

  for (const r of sim.runners) {
    if (r.finishTime !== null) {
      // Slow down smoothly past the finish line
      r.speed = Math.max(0, r.speed - dt * 6.5);
      r.distance += r.speed * dt;
      r.phase += r.speed * dt * 2.2;
      r.state = 'finished';
      continue;
    }

    const prevDist = r.distance;
    const inFinalSpurt = r.distance >= spurtThreshold || sim.finalSpurtTriggered;

    // Update motion state timer (boost / slump / normal / spurt)
    r.stateTimer -= dt;
    if (r.stateTimer <= 0) {
      const roll = rng();
      const rankRatio = r.rank / Math.max(1, totalRunners); // higher = trailing runner

      if (inFinalSpurt) {
        // Dramatic comeback probabilities in Final Spurt!
        const surgeChance = 0.24 + rankRatio * 0.32;
        if (roll < surgeChance) {
          r.state = 'boost';
          r.stateTimer = 1.8 + rng() * 2.4;
        } else if (roll < surgeChance + 0.15) {
          r.state = 'slump';
          r.stateTimer = 1.0 + rng() * 1.3;
        } else {
          r.state = 'spurt';
          r.stateTimer = 1.2 + rng() * 1.8;
        }
      } else {
        // Regular mid-race intense pack battles
        const boostChance = 0.14 + rankRatio * 0.12;
        const slumpChance = 0.14 + (1 - rankRatio) * 0.08;
        if (roll < boostChance) {
          r.state = 'boost';
          r.stateTimer = 1.8 + rng() * 2.5;
        } else if (roll < boostChance + slumpChance) {
          r.state = 'slump';
          r.stateTimer = 1.2 + rng() * 1.8;
        } else {
          r.state = 'normal';
          r.stateTimer = 1.1 + rng() * 2.1;
        }
      }

      // Gently shift target lane for natural weaving and overtaking
      r.targetLaneX = Math.max(
        -halfWidth,
        Math.min(halfWidth, r.laneX + (rng() - 0.5) * 3.6),
      );
    }

    // Rubber-banding + stochastic speed target so all 50 runners finish competitively near ~70s
    const gapFromLeader = Math.max(0, maxDist - r.distance);
    const catchupAssist = Math.min(2.6, gapFromLeader * 0.065);
    const noise = (rng() - 0.5) * 1.9;

    let stateModifier = 0;
    if (r.state === 'boost') stateModifier = inFinalSpurt ? 3.2 : 2.6;
    else if (r.state === 'slump') stateModifier = -2.1;
    else if (r.state === 'spurt') stateModifier = 1.35;

    // Slight startup acceleration over first 2 seconds
    const startRamp = Math.min(1, sim.elapsedTime / 2.0);
    const desiredSpeed = Math.max(
      7.5,
      (r.baseSpeed + stateModifier + catchupAssist + noise) * (0.48 + 0.52 * startRamp),
    );

    const accelRate = r.state === 'boost' ? 4.6 : 3.1;
    r.speed += (desiredSpeed - r.speed) * Math.min(1, dt * accelRate);

    // Move forward & laterally
    r.distance += r.speed * dt;
    r.laneX += (r.targetLaneX - r.laneX) * Math.min(1, dt * 1.6);
    r.phase += r.speed * dt * 2.45;

    // Check finish line crossing
    if (r.distance >= sim.trackLength) {
      const traveled = r.distance - prevDist;
      const frac = traveled > 0.0001 ? (sim.trackLength - prevDist) / traveled : 1;
      const clampedFrac = Math.max(0, Math.min(1, frac));
      const exactCrossTime = prevElapsed + clampedFrac * dt;
      newFinishers.push({ runner: r, exactCrossTime });
    }
  }

  // Resolve finishers in exact crossing-time order with strict >= 0.001s separation (no ties allowed!)
  if (newFinishers.length > 0) {
    newFinishers.sort((a, b) => {
      if (a.exactCrossTime !== b.exactCrossTime) {
        return a.exactCrossTime - b.exactCrossTime;
      }
      return b.runner.speed - a.runner.speed;
    });

    for (const item of newFinishers) {
      const rounded = Math.round(item.exactCrossTime * 1000) / 1000;
      const strictTime = Math.max(rounded, sim.lastFinishTimestamp + 0.001);
      const finalTime = Math.round(strictTime * 1000) / 1000;
      item.runner.finishTime = finalTime;
      item.runner.state = 'finished';
      sim.lastFinishTimestamp = finalTime;
      sim.finishedCount += 1;

      if (sim.firstFinisherId === null) {
        sim.firstFinisherId = item.runner.id;
        events.push({
          type: 'first_finish',
          runnerName: item.runner.name,
          runnerId: item.runner.id,
          rank: 1,
          time: finalTime,
        });
      }
    }
  }

  // Compute definitive standings: finished runners ordered by finishTime ascending, unfinished by distance descending
  const ordered = [...sim.runners].sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) {
      return a.finishTime - b.finishTime;
    }
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.distance - a.distance;
  });

  let biggestSurgeRunner: RunnerState | null = null;
  let biggestSurgeGain = 0;

  ordered.forEach((runner, idx) => {
    const newRank = idx + 1;
    runner.prevRank = runner.rank;
    runner.rankDelta = runner.rank - newRank; // positive means climbed up!
    runner.rank = newRank;

    if (runner.rankDelta > biggestSurgeGain && runner.rank <= 15 && runner.finishTime === null) {
      biggestSurgeGain = runner.rankDelta;
      biggestSurgeRunner = runner;
    }
  });

  const newLeader = ordered[0];
  if (
    newLeader &&
    sim.currentLeaderId !== newLeader.id &&
    newLeader.finishTime === null &&
    sim.elapsedTime > 2.5
  ) {
    sim.currentLeaderId = newLeader.id;
    events.push({
      type: 'lead_change',
      runnerName: newLeader.name,
      runnerId: newLeader.id,
      rank: 1,
      time: sim.elapsedTime,
    });
  } else if (
    biggestSurgeRunner !== null &&
    biggestSurgeGain >= 3 &&
    sim.elapsedTime - sim.lastCommentaryRankTime > 4.5
  ) {
    sim.lastCommentaryRankTime = sim.elapsedTime;
    events.push({
      type: 'big_surge',
      runnerName: (biggestSurgeRunner as RunnerState).name,
      runnerId: (biggestSurgeRunner as RunnerState).id,
      rank: (biggestSurgeRunner as RunnerState).rank,
      time: sim.elapsedTime,
    });
  }

  if (sim.finishedCount >= sim.runners.length && !sim.allFinished) {
    sim.allFinished = true;
    events.push({ type: 'all_finish', time: sim.elapsedTime });
  }

  return events;
}
