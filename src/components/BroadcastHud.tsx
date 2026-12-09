import {
  Crosshair,
  FastForward,
  Mic,
  MicOff,
  Music,
  RotateCcw,
  Search,
  Settings,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AudioSettings } from '../audio/soundEngine';
import type { CommentaryMessage } from '../game/commentary';
import { FINAL_SPURT_START_METERS, TRACK_LENGTH_METERS, UNIFORM_PALETTES } from '../game/constants';
import { formatRaceClock } from '../game/raceEngine';
import type { HudSnapshot } from '../three/stadiumScene';

interface BroadcastHudProps {
  hud: HudSnapshot;
  commentary: CommentaryMessage;
  audio: AudioSettings;
  speedMultiplier: 1 | 2 | 4;
  pinnedRunnerId: number | null;
  hoveredRunnerId: number | null;
  onToggleAudioKey: (key: keyof AudioSettings) => void;
  onSetSpeed: (mult: 1 | 2 | 4) => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onPinRunner: (id: number | null) => void;
  onHoverRunner: (id: number | null) => void;
}

export function BroadcastHud({
  hud,
  commentary,
  audio,
  speedMultiplier,
  pinnedRunnerId,
  hoveredRunnerId,
  onToggleAudioKey,
  onSetSpeed,
  onOpenSettings,
  onRestart,
  onPinRunner,
  onHoverRunner,
}: BroadcastHudProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showLeaderboardMobile, setShowLeaderboardMobile] = useState(false);
  const [showRosterMobile, setShowRosterMobile] = useState(false);

  const activeFocusId = hoveredRunnerId ?? pinnedRunnerId;
  const totalRunners = hud.allRunners.length;
  const progressPct = Math.min(100, Math.max(0, (hud.leaderDistance / TRACK_LENGTH_METERS) * 100));

  const top3Runners = useMemo(() => hud.top10.slice(0, 3), [hud.top10]);

  const remainingAlphabetical = useMemo(() => {
    return hud.allRunners
      .filter((r) => r.rank > 3)
      .sort((a, b) => a.name.localeCompare(b.name, 'ko-KR'));
  }, [hud.allRunners]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return hud.allRunners
      .filter((r) => r.name.toLowerCase().includes(q) || String(r.bibNumber) === q)
      .slice(0, 5);
  }, [hud.allRunners, searchQuery]);

  const commentaryBorder =
    commentary.tone === 'spurt'
      ? 'border-rose-500/80'
      : commentary.tone === 'victory'
        ? 'border-amber-400/80'
        : commentary.tone === 'exciting'
          ? 'border-sky-400/70'
          : 'border-white/15';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 md:p-5">
      {/* Peripheral speed vignette during Final Spurt */}
      {hud.finalSpurtActive && (
        <div className="fixed inset-0 pointer-events-none spurt-vignette z-10 transition-opacity duration-500" />
      )}

      {/* TOP ROW: Leaderboard (left), Commentary + Clock (center), Controls (right) */}
      <div className="relative z-20 flex flex-wrap md:flex-nowrap items-start justify-between gap-2 md:gap-3">
        {/* Top-Left: Live Top 3 Leaderboard */}
        <div className="pointer-events-auto shrink-0 order-1">
          <div className="md:hidden mb-1.5">
            <button
              type="button"
              onClick={() => setShowLeaderboardMobile((v) => !v)}
              className="broadcast-panel rounded-lg px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              {showLeaderboardMobile ? '순위표 접기' : `TOP 3 순위표 (${hud.finishedCount}/${totalRunners})`}
            </button>
          </div>

          <div
            className={`${
              showLeaderboardMobile ? 'block' : 'hidden md:block'
            } broadcast-panel rounded-xl w-60 lg:w-64 overflow-hidden`}
            data-testid="live-leaderboard"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-slate-900/80">
              <span className="font-display text-xs font-bold tracking-wider text-amber-400">
                LIVE TOP 3
              </span>
              <span className="text-[11px] text-slate-300 tabular-nums">
                완주 {hud.finishedCount}/{totalRunners}
              </span>
            </div>

            <div className="divide-y divide-white/5">
              {top3Runners.map((r) => {
                const palette = UNIFORM_PALETTES[r.paletteIndex % UNIFORM_PALETTES.length];
                const isSelected = activeFocusId === r.id;
                const rankBadgeClass =
                  r.rank === 1
                    ? 'bg-amber-400 text-slate-950'
                    : r.rank === 2
                      ? 'bg-slate-200 text-slate-950'
                      : 'bg-orange-400 text-slate-950';

                return (
                  <button
                    key={r.id}
                    type="button"
                    onMouseEnter={() => onHoverRunner(r.id)}
                    onMouseLeave={() => onHoverRunner(null)}
                    onClick={() => onPinRunner(pinnedRunnerId === r.id ? null : r.id)}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-sky-500/25' : 'hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded text-[11px] font-display font-bold flex items-center justify-center shrink-0 tabular-nums ${rankBadgeClass}`}
                    >
                      {r.rank}
                    </span>

                    <span
                      className="w-2 h-3.5 rounded-xs shrink-0 border border-white/25"
                      style={{ backgroundColor: palette.jersey }}
                    />

                    <span className="text-xs font-bold text-slate-100 truncate flex-1">
                      {r.name}
                    </span>

                    {r.state === 'boost' && (
                      <span className="text-[10px] font-bold text-amber-300 shrink-0">질주</span>
                    )}

                    {r.rankDelta !== 0 && r.finishTime === null && (
                      <span
                        className={`text-[10px] font-display font-bold tabular-nums shrink-0 ${
                          r.rankDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {r.rankDelta > 0 ? `▲${r.rankDelta}` : `▼${Math.abs(r.rankDelta)}`}
                      </span>
                    )}

                    <span className="text-[11px] font-display text-slate-400 tabular-nums shrink-0 w-11 text-right">
                      {r.finishTime !== null ? '완주' : `${Math.min(TRACK_LENGTH_METERS, Math.floor(r.distance))}m`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Top-Center: Race Clock + Korean Commentary Banner */}
        <div className="w-full md:w-auto md:flex-1 max-w-xl mx-auto flex flex-col items-center gap-1.5 md:gap-2 pointer-events-auto order-3 md:order-2">
          <div className="broadcast-panel rounded-xl px-3 md:px-4 py-1.5 flex items-center gap-3 md:gap-4 whitespace-nowrap">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">TIME</span>
              <span className="font-display text-base md:text-xl font-bold text-white tabular-nums">
                {formatRaceClock(hud.elapsedTime)}
              </span>
            </div>

            <span className="text-slate-600" aria-hidden="true">
              |
            </span>

            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">선두</span>
              <span className="font-display text-sm md:text-base font-bold text-sky-300 tabular-nums">
                {Math.min(TRACK_LENGTH_METERS, Math.floor(hud.leaderDistance))}m
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">/ {TRACK_LENGTH_METERS}m</span>
            </div>

            {hud.finalSpurtActive && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  |
                </span>
                <span className="text-xs font-display font-black tracking-wider text-rose-400 whitespace-nowrap">
                  FINAL SPURT
                </span>
              </>
            )}
          </div>

          {/* Korean Commentary Ticker */}
          <div
            className={`broadcast-panel-strong rounded-xl px-4 md:px-5 py-2 md:py-2.5 w-full text-center border ${commentaryBorder} transition-colors duration-300`}
            aria-live="polite"
            data-testid="commentary-banner"
          >
            <p className="text-xs md:text-base font-bold text-white leading-snug">
              {commentary.text}
            </p>
          </div>
        </div>

        {/* Top-Right: Audio Controls, Speed Multiplier (after 1st finishes), Settings */}
        <div className="flex flex-col items-end gap-2 pointer-events-auto shrink-0 order-2 md:order-3">
          <div className="broadcast-panel rounded-xl p-1.5 flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleAudioKey('bgmEnabled')}
              aria-label={audio.bgmEnabled ? 'BGM 끄기' : 'BGM 켜기'}
              title="BGM 배경음악"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                audio.bgmEnabled && !audio.masterMuted
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">BGM</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleAudioKey('sfxEnabled')}
              aria-label={audio.sfxEnabled ? '효과음 끄기' : '효과음 켜기'}
              title="효과음"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                audio.sfxEnabled && !audio.masterMuted
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">효과음</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleAudioKey('speechEnabled')}
              aria-label={audio.speechEnabled ? '음성중계 끄기' : '음성중계 켜기'}
              title="음성 중계"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                audio.speechEnabled && !audio.masterMuted
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {audio.speechEnabled && !audio.masterMuted ? (
                <Mic className="w-3.5 h-3.5" />
              ) : (
                <MicOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden lg:inline">음성중계</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleAudioKey('masterMuted')}
              aria-label={audio.masterMuted ? '전체 음소거 해제' : '전체 음소거'}
              title="전체 음소거"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                audio.masterMuted ? 'bg-rose-500/30 text-rose-300' : 'text-slate-300 hover:text-white'
              }`}
            >
              {audio.masterMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <span className="w-px h-5 bg-white/10 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="참가자 명단 설정"
              title="참가자 명단 설정"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onRestart}
              aria-label="경기 초기화"
              title="다시 시작"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* 2x / 4x Speed Multiplier activated once 1st place crosses the finish line */}
          {hud.firstFinished && (
            <div
              className="broadcast-panel rounded-xl p-1 flex items-center gap-1"
              data-testid="speed-controls"
            >
              <FastForward className="w-3.5 h-3.5 text-amber-400 ml-1.5 mr-0.5" />
              {([1, 2, 4] as const).map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => onSetSpeed(mult)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-display font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    speedMultiplier === mult
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {mult === 1 ? '1배속' : `${mult}배속`}
                </button>
              ))}
            </div>
          )}

          {/* Top-Right: Remaining Runners (4th+) Sorted Alphabetically (가나다순) with Hover Camera Follow */}
          {remainingAlphabetical.length > 0 && (
            <div className="flex flex-col items-end">
              <div className="md:hidden mb-1">
                <button
                  type="button"
                  onClick={() => setShowRosterMobile((v) => !v)}
                  className="broadcast-panel rounded-lg px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  {showRosterMobile ? '명단 접기' : `전체 명단 (${remainingAlphabetical.length}명)`}
                </button>
              </div>

              <div
                className={`${
                  showRosterMobile ? 'flex' : 'hidden md:flex'
                } flex-col broadcast-panel rounded-xl w-60 lg:w-64 overflow-hidden max-h-[38vh]`}
                data-testid="roster-live-list"
              >
                <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-slate-900/80 shrink-0">
                  <span className="font-display text-xs font-bold tracking-wider text-sky-300">
                    주자 목록 (가나다순)
                  </span>
                  <span className="text-[11px] text-slate-300 tabular-nums">
                    4위~{totalRunners}위 ({remainingAlphabetical.length}명)
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                  {remainingAlphabetical.map((r) => {
                    const palette = UNIFORM_PALETTES[r.paletteIndex % UNIFORM_PALETTES.length];
                    const isSelected = activeFocusId === r.id;

                    return (
                      <button
                        key={r.id}
                        type="button"
                        onMouseEnter={() => onHoverRunner(r.id)}
                        onMouseLeave={() => onHoverRunner(null)}
                        onClick={() => onPinRunner(pinnedRunnerId === r.id ? null : r.id)}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-sky-500/25' : 'hover:bg-white/10'
                        }`}
                      >
                        <span className="w-8 rounded text-[11px] font-display font-bold text-slate-300 bg-slate-800/90 py-0.5 text-center shrink-0 tabular-nums">
                          {r.rank}위
                        </span>

                        <span
                          className="w-2 h-3.5 rounded-xs shrink-0 border border-white/25"
                          style={{ backgroundColor: palette.jersey }}
                        />

                        <span className="text-xs font-bold text-slate-100 truncate flex-1">
                          {r.name}
                        </span>

                        {r.state === 'boost' && (
                          <span className="text-[10px] font-bold text-amber-300 shrink-0">질주</span>
                        )}

                        <span className="text-[11px] font-display text-slate-400 tabular-nums shrink-0 w-11 text-right">
                          {r.finishTime !== null ? '완주' : `${Math.min(TRACK_LENGTH_METERS, Math.floor(r.distance))}m`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ROW: Focused Runner Banner + 50-Runner Track Minimap & Quick Search */}
      <div className="relative z-20 flex flex-col items-center gap-2">
        {/* Focused runner badge & Return to Lead Pack button */}
        {(hud.focusedRunner || pinnedRunnerId !== null) && (
          <div className="broadcast-panel-strong rounded-xl px-4 py-2 flex items-center gap-3 pointer-events-auto">
            <Crosshair className="w-4 h-4 text-sky-400 shrink-0" />
            {hud.focusedRunner && (
              <div className="flex items-center gap-2 text-xs md:text-sm">
                <span className="font-display font-bold text-amber-400 tabular-nums">
                  {hud.focusedRunner.rank}위
                </span>
                <span className="font-black text-white">{hud.focusedRunner.name}</span>
                <span className="text-slate-400 tabular-nums">
                  {Math.min(TRACK_LENGTH_METERS, Math.floor(hud.focusedRunner.distance))}m
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onPinRunner(null);
                onHoverRunner(null);
              }}
              className="px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              선두권 복귀
            </button>
          </div>
        )}

        {/* Track Minimap & Runner Search Bar */}
        <div
          className="broadcast-panel rounded-2xl px-4 py-3 w-full max-w-4xl pointer-events-auto"
          data-testid="track-minimap"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-display font-bold text-white">TRACK MAP</span>
              <span aria-hidden="true">·</span>
              <span>점 클릭 또는 마우스를 올려 주자 1:1 밀착 카메라 전환</span>
            </div>

            {/* Quick Runner Search */}
            <div className="relative">
              <label htmlFor="runner-search" className="sr-only">
                주자 검색
              </label>
              <div className="flex items-center gap-1.5 bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  id="runner-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="이름/번호 검색..."
                  className="bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none w-28 md:w-36"
                />
              </div>

              {searchMatches.length > 0 && (
                <div className="absolute right-0 bottom-9 w-52 broadcast-panel-strong rounded-xl overflow-hidden divide-y divide-white/10 z-30">
                  {searchMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onPinRunner(m.id);
                        setSearchQuery('');
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-sky-500/25 flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-bold text-white">
                        #{m.bibNumber} {m.name}
                      </span>
                      <span className="font-display text-amber-400 tabular-nums">{m.rank}위</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Minimap Distance Ruler */}
          <div className="flex items-center justify-between text-[10px] font-display text-slate-400 px-1 mb-1">
            <span>0m</span>
            <span>450m</span>
            <span className="text-rose-400">720m SPURT</span>
            <span className="text-amber-400 font-bold">FINISH 900m</span>
          </div>

          {/* Minimap Track Rail */}
          <div className="relative h-8 bg-slate-900 rounded-lg border border-white/10 overflow-visible px-2 flex items-center">
            {/* Progress fill up to leader */}
            <div
              className="absolute left-0 top-0 bottom-0 bg-sky-500/15 rounded-l-lg pointer-events-none"
              style={{ width: `${progressPct}%` }}
            />

            {/* Mid-point & 80% Final Spurt lines */}
            <div
              className="absolute top-0 bottom-0 w-px bg-white/10 pointer-events-none"
              style={{ left: '50%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-rose-500/65 pointer-events-none"
              style={{ left: `${(FINAL_SPURT_START_METERS / TRACK_LENGTH_METERS) * 100}%` }}
              title="막판 스퍼트 구간 (720m)"
            />

            {/* All 50 Runner Dots */}
            {hud.allRunners.map((r) => {
              const palette = UNIFORM_PALETTES[r.paletteIndex % UNIFORM_PALETTES.length];
              const leftPct = Math.min(98.5, Math.max(1.5, (r.distance / TRACK_LENGTH_METERS) * 100));
              const topPct = 22 + ((r.laneX + 10) / 20) * 56;
              const isFocus = activeFocusId === r.id;
              const isLeader = r.rank <= 3;

              return (
                <button
                  key={r.id}
                  type="button"
                  aria-label={`${r.rank}위 ${r.name} 추적`}
                  title={`${r.rank}위 ${r.name} (${Math.floor(r.distance)}m)`}
                  onMouseEnter={() => onHoverRunner(r.id)}
                  onMouseLeave={() => onHoverRunner(null)}
                  onClick={() => onPinRunner(pinnedRunnerId === r.id ? null : r.id)}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform cursor-pointer ${
                    isFocus
                      ? 'w-4 h-4 ring-2 ring-white z-30 scale-125'
                      : isLeader
                        ? 'w-3 h-3 ring-1 ring-amber-300 z-20 hover:scale-125'
                        : 'w-2.5 h-2.5 opacity-90 hover:scale-150 z-10'
                  }`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    backgroundColor: palette.jersey,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
