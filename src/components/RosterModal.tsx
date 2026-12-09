import { RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_RUNNER_NAMES } from '../game/constants';
import { parseRosterText } from '../game/raceEngine';

interface RosterModalProps {
  isOpen: boolean;
  currentNames: string[];
  onClose: () => void;
  onApply: (names: string[]) => void;
}

export function RosterModal({ isOpen, currentNames, onClose, onApply }: RosterModalProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setText(currentNames.join(', '));
      setError(null);
    }
  }, [isOpen, currentNames]);

  if (!isOpen) return null;

  const parsedPreview = parseRosterText(text);

  const handleApply = () => {
    const parsed = parseRosterText(text);
    if (parsed.length < 2) {
      setError('최소 2명 이상의 참가자 이름을 입력해 주세요.');
      return;
    }
    onApply(parsed);
    onClose();
  };

  const handleResetDefault = () => {
    setText(DEFAULT_RUNNER_NAMES.join(', '));
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roster-modal-title"
    >
      <div className="broadcast-panel-strong rounded-2xl w-full max-w-xl p-6 text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 id="roster-modal-title" className="text-xl font-black text-white">
              참가자 명단 설정
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              쉼표(,) 또는 줄바꿈으로 이름을 구분해 입력하세요 · 현재 {parsedPreview.length}명
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="참가자 설정 닫기"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label htmlFor="roster-textarea" className="sr-only">
          참가자 이름 목록
        </label>
        <textarea
          id="roster-textarea"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          rows={9}
          placeholder="예: 류인식, 김진향, 김성진..."
          className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 focus:outline-none p-3.5 text-sm text-slate-100 leading-relaxed custom-scrollbar"
        />

        {error && (
          <p className="mt-2 text-xs font-semibold text-rose-400" role="alert">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleResetDefault}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>기본 49명 복원</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              적용 및 새 경기 준비
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
