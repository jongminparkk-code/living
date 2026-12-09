import { Download, Flag, Settings, Volume2, VolumeX } from 'lucide-react';
import type { AudioSettings } from '../audio/soundEngine';

interface TitleOverlayProps {
  runnerCount: number;
  audio: AudioSettings;
  onStart: () => void;
  onOpenSettings: () => void;
  onToggleMuteAll: () => void;
}

export function TitleOverlay({
  runnerCount,
  audio,
  onStart,
  onOpenSettings,
  onToggleMuteAll,
}: TitleOverlayProps) {
  const isStandaloneHtml =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __STANDALONE_HTML__?: boolean }).__STANDALONE_HTML__);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Top minimal controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="broadcast-panel rounded-lg px-3.5 py-2 pointer-events-auto flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-amber-400 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
            <line x1="4" y1="22" x2="4" y2="15" />
          </svg>
          <span className="font-display font-bold tracking-wider text-xs sm:text-sm text-slate-100 whitespace-nowrap">
            LIVE MARATHON 3D
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleMuteAll}
            aria-label={audio.masterMuted ? '전체 음소거 해제' : '전체 음소거'}
            className="broadcast-panel rounded-lg px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:border-sky-400/60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {audio.masterMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
            <span>{audio.masterMuted ? '음소거됨' : '사운드 켜짐'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="참가자 명단 설정"
            className="broadcast-panel rounded-lg px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white hover:border-amber-400/60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-amber-400" />
            <span>
              <span className="hidden sm:inline">참가자 </span>명단 ({runnerCount}명)
            </span>
          </button>
        </div>
      </div>

      {/* Left-third negative-space title lockup leaving center/right 3D starting line visible */}
      <div className="max-w-lg my-auto pointer-events-auto">
        <div className="broadcast-panel-strong rounded-2xl p-6 md:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 tracking-wider mb-3">
            <span>900M REAL-TIME RACE</span>
            <span aria-hidden="true">·</span>
            <span>{runnerCount}명의 주자</span>
            <span aria-hidden="true">·</span>
            <span>0.001초 계측</span>
          </div>

          <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white leading-snug mb-3">
            세비앙배
            <br />
            행운의 마라톤
          </h1>

          <p className="text-sm md:text-base text-slate-300 leading-relaxed mb-6">
            출발 총성과 함께 시작되는 치열한 순위 경쟁. 폭풍 질주와 막판 스퍼트, 관중의 환호가 어우러진 70초간의 대역전 레이스를 실시간 중계로 확인하세요.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-7 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base tracking-tight transition-transform active:scale-95 flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              <Flag className="w-5 h-5" />
              <span>경기 시작</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="px-4 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              명단 수정
            </button>

            {!isStandaloneHtml && (
              <a
                href="/sebiang-marathon.html"
                download="세비앙배_행운의_마라톤.html"
                className="px-4 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-semibold text-sm border border-sky-400/25 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>HTML 저장</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Bottom flat hint */}
      <div className="flex items-center justify-center">
        <div className="broadcast-panel rounded-lg px-4 py-1.5 text-xs text-slate-300 tracking-wide text-center">
          Enter / Space 경기 시작 · 주자 이름 또는 미니맵에 마우스를 올리면 1:1 밀착 카메라 추적
        </div>
      </div>
    </div>
  );
}
