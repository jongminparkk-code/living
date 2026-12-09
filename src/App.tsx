import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine, type AudioSettings } from './audio/soundEngine';
import { BroadcastHud } from './components/BroadcastHud';
import { ResultsOverlay } from './components/ResultsOverlay';
import { RosterModal } from './components/RosterModal';
import { TitleOverlay } from './components/TitleOverlay';
import { buildEventCommentary, buildPeriodicCommentary, type CommentaryMessage } from './game/commentary';
import { DEFAULT_RUNNER_NAMES } from './game/constants';
import { createRaceState, type RaceEvent, type RaceSimulation } from './game/raceEngine';
import { MarathonStage, type GamePhase, type HudSnapshot } from './three/stadiumScene';

const ROSTER_STORAGE_KEY = 'marathon3d_roster_v1';

function loadInitialRoster(): string[] {
  try {
    const raw = localStorage.getItem(ROSTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= 2) {
        return parsed.map((s) => String(s));
      }
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_RUNNER_NAMES;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<MarathonStage | null>(null);

  const [runnerNames, setRunnerNames] = useState<string[]>(loadInitialRoster);
  const [phase, setPhase] = useState<GamePhase>('title');
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 4>(1);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [pinnedRunnerId, setPinnedRunnerId] = useState<number | null>(null);
  const [hoveredRunnerId, setHoveredRunnerId] = useState<number | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    bgmEnabled: true,
    sfxEnabled: true,
    speechEnabled: true,
    masterMuted: false,
  });

  const [commentary, setCommentary] = useState<CommentaryMessage>({
    id: 0,
    text: '50명의 주자가 출발선에서 신호를 기다리고 있습니다!',
    tone: 'neutral',
  });

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const initialSim = createRaceState(runnerNames);
    return {
      elapsedTime: 0,
      top10: initialSim.runners.slice(0, 10),
      allRunners: initialSim.runners,
      leaderDistance: 0,
      finishedCount: 0,
      firstFinished: false,
      finalSpurtActive: false,
      allFinished: false,
      focusedRunner: null,
    };
  });

  const commentaryIdRef = useRef(1);
  const lastPeriodicCommRef = useRef(0);
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const pushCommentary = useCallback(
    (
      text: string,
      tone: CommentaryMessage['tone'],
      priority: 'low' | 'medium' | 'high' | 'critical',
    ) => {
      commentaryIdRef.current += 1;
      setCommentary({ id: commentaryIdRef.current, text, tone });
      soundEngine.speakCommentary(text, priority);
    },
    [],
  );

  const handleRaceEvents = useCallback(
    (events: RaceEvent[], sim: RaceSimulation) => {
      for (const ev of events) {
        const built = buildEventCommentary(ev, sim.runners.length);
        if (built) {
          pushCommentary(built.text, built.tone, built.priority);
        }

        if (ev.type === 'lead_change') {
          soundEngine.playLeadChangeChime();
        } else if (ev.type === 'big_surge') {
          soundEngine.triggerCrowdCheer('medium');
        } else if (ev.type === 'final_spurt') {
          soundEngine.playFinalSpurtAlert();
          soundEngine.setFinalSpurtTempo(true);
        } else if (ev.type === 'first_finish') {
          soundEngine.playFirstFinishFanfare();
        } else if (ev.type === 'all_finish') {
          soundEngine.setFinalSpurtTempo(false);
          soundEngine.playPodiumOvation();
          setPhase('gameover');
        }
      }
    },
    [pushCommentary],
  );

  const handleHudUpdate = useCallback(
    (snapshot: HudSnapshot) => {
      setHud(snapshot);

      if (phaseRef.current === 'playing' && !snapshot.allFinished) {
        const now = performance.now();
        const avgSpeed = snapshot.top10[0]?.speed ?? 8;
        soundEngine.tickFootsteps(now, avgSpeed);

        // Periodic live broadcast color commentary every ~8.5s when quiet
        if (
          snapshot.elapsedTime > 4 &&
          now - lastPeriodicCommRef.current > 8500 &&
          snapshot.top10.length >= 2 &&
          !snapshot.firstFinished
        ) {
          lastPeriodicCommRef.current = now;
          const line = buildPeriodicCommentary(snapshot.top10[0].name, snapshot.top10[1].name);
          pushCommentary(line, 'neutral', 'low');
        }
      }
    },
    [pushCommentary],
  );

  const startRaceAction = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPinnedRunnerId(null);
    setHoveredRunnerId(null);
    setSpeedMultiplier(1);
    setPhase('playing');
    lastPeriodicCommRef.current = performance.now();

    soundEngine.stopVoicePreview();
    soundEngine.setFinalSpurtTempo(false);
    soundEngine.startBgm();
    soundEngine.playGunshot();

    const startLine = `탕! ${runnerNames.length}명의 주자가 힘차게 출발합니다!`;
    pushCommentary(startLine, 'exciting', 'critical');

    stageRef.current?.startRace();
  }, [pushCommentary, runnerNames.length]);

  const restartToFreshRace = useCallback(
    (autoPlay: boolean, customNames: string[] = runnerNames) => {
      const freshSim = createRaceState(customNames);
      setPinnedRunnerId(null);
      setHoveredRunnerId(null);
      setSpeedMultiplier(1);
      soundEngine.setFinalSpurtTempo(false);

      stageRef.current?.resetRace(freshSim, autoPlay);
      if (autoPlay) {
        setPhase('playing');
        soundEngine.startBgm();
        soundEngine.playGunshot();
        lastPeriodicCommRef.current = performance.now();
        pushCommentary(`탕! ${customNames.length}명의 주자가 힘차게 출발합니다!`, 'exciting', 'critical');
      } else {
        setPhase('title');
        soundEngine.stopAll();
        setCommentary({
          id: commentaryIdRef.current + 1,
          text: `${customNames.length}명의 주자가 출발선에서 신호를 기다리고 있습니다!`,
          tone: 'neutral',
        });
      }
    },
    [pushCommentary, runnerNames],
  );

  // Sync body[data-state] for automated verification and accessibility
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Mount Three.js MarathonStage once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const params = new URLSearchParams(window.location.search);
    const autoStart = params.get('autostart') === '1';
    const fastFinish = params.get('fastfinish') === '1';

    const initialSim = createRaceState(runnerNames);
    const stage = new MarathonStage(mountEl, initialSim, {
      onHudUpdate: handleHudUpdate,
      onRaceEvents: handleRaceEvents,
      onContextLost: () => setWebglLost(true),
    });
    stageRef.current = stage;

    if (fastFinish) {
      stage.fastForwardToPodium();
      setPhase('gameover');
    } else if (autoStart) {
      setPhase('playing');
      stage.startRace();
      pushCommentary(`탕! ${runnerNames.length}명의 주자가 힘차게 출발합니다!`, 'exciting', 'critical');
    }

    return () => {
      soundEngine.stopAll();
      stage.dispose();
      stageRef.current = null;
    };
    // Intentionally mounted once so React HUD updates never tear down WebGL canvas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts (Enter / Space starts from Title)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSettingsOpen) return;
      if (phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        startRaceAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSettingsOpen, phase, startRaceAction]);

  // Sync camera focus target whenever hover or pin changes
  useEffect(() => {
    const targetId = hoveredRunnerId ?? pinnedRunnerId;
    stageRef.current?.setFocusedRunner(targetId);
  }, [hoveredRunnerId, pinnedRunnerId]);

  const handleToggleAudioKey = (key: keyof AudioSettings) => {
    setAudioSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      soundEngine.updateSettings(next);
      return next;
    });
  };

  const handleSetSpeed = (mult: 1 | 2 | 4) => {
    setSpeedMultiplier(mult);
    stageRef.current?.setSpeedMultiplier(mult);
  };

  const handleApplyRoster = (newNames: string[]) => {
    setRunnerNames(newNames);
    try {
      localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify(newNames));
    } catch {
      // Ignore storage failures
    }
    restartToFreshRace(false, newNames);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        data-testid="marathon-canvas-mount"
        className="absolute inset-0 w-full h-full"
      />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6">
          <div className="broadcast-panel-strong rounded-2xl p-6 max-w-sm text-center">
            <h2 className="text-lg font-black text-white mb-2">3D 그래픽 컨텍스트가 중단되었습니다</h2>
            <p className="text-xs text-slate-300 mb-4">페이지를 새로고침하면 경기장을 다시 불러옵니다.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              새로고침
            </button>
          </div>
        </div>
      )}

      {phase === 'title' && (
        <TitleOverlay
          runnerCount={runnerNames.length}
          audio={audioSettings}
          onStart={startRaceAction}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onToggleMuteAll={() => handleToggleAudioKey('masterMuted')}
        />
      )}

      {phase === 'playing' && (
        <BroadcastHud
          hud={hud}
          commentary={commentary}
          audio={audioSettings}
          speedMultiplier={speedMultiplier}
          pinnedRunnerId={pinnedRunnerId}
          hoveredRunnerId={hoveredRunnerId}
          onToggleAudioKey={handleToggleAudioKey}
          onSetSpeed={handleSetSpeed}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onRestart={() => restartToFreshRace(false)}
          onPinRunner={setPinnedRunnerId}
          onHoverRunner={setHoveredRunnerId}
        />
      )}

      {phase === 'gameover' && (
        <ResultsOverlay
          runners={hud.allRunners}
          onPlayAgain={() => restartToFreshRace(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      )}

      <RosterModal
        isOpen={isSettingsOpen}
        currentNames={runnerNames}
        onClose={() => setIsSettingsOpen(false)}
        onApply={handleApplyRoster}
      />
    </main>
  );
}
