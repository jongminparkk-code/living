import { Award, Check, Copy, Eye, EyeOff, RotateCcw, Trophy } from 'lucide-react';
import { useState } from 'react';
import { UNIFORM_PALETTES } from '../game/constants';
import { formatFinishTime, formatRankingsText, type RunnerState } from '../game/raceEngine';

interface ResultsOverlayProps {
  runners: RunnerState[];
  onPlayAgain: () => void;
  onOpenSettings: () => void;
}

export function ResultsOverlay({ runners, onPlayAgain, onOpenSettings }: ResultsOverlayProps) {
  const [copied, setCopied] = useState(false);
  const [podiumOnlyView, setPodiumOnlyView] = useState(false);

  const sorted = [...runners].sort((a, b) => a.rank - b.rank);
  const podium = sorted.slice(0, 3);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatRankingsText(sorted));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = formatRankingsText(sorted);
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none flex flex-col lg:flex-row items-stretch justify-between p-4 md:p-8 gap-4"
      data-testid="results-overlay"
    >
      {/* Left half keeps 3D Podium & Fireworks unobstructed with compact summary card */}
      <div className="flex flex-col justify-between lg:w-1/2 pointer-events-none">
        <div className="broadcast-panel-strong rounded-2xl p-4 md:p-5 max-w-md pointer-events-auto">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold tracking-wider">
              <Trophy className="w-4 h-4" />
              <span>OFFICIAL PODIUM</span>
            </div>

            <button
              type="button"
              onClick={() => setPodiumOnlyView((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-sky-300 flex items-center gap-1 border border-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {podiumOnlyView ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{podiumOnlyView ? '순위표 보기' : '포디움만 보기'}</span>
            </button>
          </div>

          <h2 className="text-xl md:text-2xl font-black text-white">
            전원 완주 최종 시상식
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            {sorted.length}명의 주자 모두 0.001초 단위로 순위가 확정되었습니다.
          </p>

          {/* Visual 3D-style Podium Stepper Summary (2nd - 1st - 3rd) */}
          <div className="grid grid-cols-3 items-end gap-2 mt-4">
            {[2, 1, 3].map((targetRank) => {
              const r = podium.find((item) => item.rank === targetRank);
              if (!r) return <div key={targetRank} />;
              const style =
                r.rank === 1
                  ? 'border-amber-400/80 bg-amber-500/20 text-amber-300 min-h-[96px]'
                  : r.rank === 2
                    ? 'border-slate-300/60 bg-slate-400/15 text-slate-200 min-h-[82px]'
                    : 'border-orange-400/60 bg-orange-500/15 text-orange-300 min-h-[72px]';
              return (
                <div key={r.id} className={`rounded-xl border p-2.5 flex flex-col justify-between ${style}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold">{r.rank}위</span>
                    <Award className="w-3.5 h-3.5 shrink-0" />
                  </div>
                  <div className="font-black text-sm text-white truncate mt-1">{r.name}</div>
                  <div className="font-display text-[11px] tabular-nums mt-0.5">
                    {r.finishTime !== null ? formatFinishTime(r.finishTime) : '-'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right panel: Complete 1st–50th Final Standings Table */}
      {!podiumOnlyView && (
        <div className="lg:w-[460px] xl:w-[500px] broadcast-panel-strong rounded-2xl flex flex-col max-h-[44vh] lg:max-h-full pointer-events-auto overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h3 className="text-base font-black text-white">
                최종 순위표 (1위 ~ {sorted.length}위)
              </h3>
              <p className="text-[11px] text-slate-400">0.001초 단위 공식 완주 기록</p>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 flex items-center gap-1.5 border border-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
              <span>{copied ? '복사 완료!' : '결과 복사하기'}</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-white/5 px-2">
            {sorted.map((r) => {
              const palette = UNIFORM_PALETTES[r.paletteIndex % UNIFORM_PALETTES.length];
              const rankClass =
                r.rank === 1
                  ? 'bg-amber-400 text-slate-950'
                  : r.rank === 2
                    ? 'bg-slate-200 text-slate-950'
                    : r.rank === 3
                      ? 'bg-orange-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300';
              return (
                <div
                  key={r.id}
                  className="flex items-center gap-3 px-3 py-2 text-sm"
                >
                  <span
                    className={`w-7 h-7 rounded-md font-display font-bold text-xs flex items-center justify-center shrink-0 tabular-nums ${rankClass}`}
                  >
                    {r.rank}
                  </span>

                  <span
                    className="w-2.5 h-4 rounded-xs shrink-0 border border-white/20"
                    style={{ backgroundColor: palette.jersey }}
                  />

                  <span className="text-xs font-display text-slate-400 tabular-nums w-8 shrink-0">
                    #{String(r.bibNumber).padStart(2, '0')}
                  </span>

                  <span className="font-bold text-slate-100 truncate flex-1">{r.name}</span>

                  <span className="font-display text-xs md:text-sm font-bold text-sky-300 tabular-nums shrink-0">
                    {r.finishTime !== null ? formatFinishTime(r.finishTime) : '-'}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="p-4 border-t border-white/10 flex items-center justify-between gap-3 bg-slate-900/60 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              명단 수정
            </button>

            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex-1 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>다시 하기</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
