export type CountdownValue = '3' | '2' | '1' | 'Start!';

interface CountdownOverlayProps {
  value: CountdownValue;
}

export function CountdownOverlay({ value }: CountdownOverlayProps) {
  const isStart = value === 'Start!';

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center px-4"
      data-testid="countdown-overlay"
      aria-live="assertive"
    >
      <div
        key={value}
        className={`font-display font-black leading-none tracking-tight select-none text-center animate-[countdownPop_0.22s_ease-out] ${
          isStart
            ? 'text-[18vh] sm:text-[24vh] md:text-[31vh] text-emerald-300'
            : 'text-[26vh] sm:text-[30vh] md:text-[33vh] text-amber-300'
        }`}
        style={{
          textShadow: isStart
            ? '0 10px 36px rgba(6, 78, 59, 0.92), 0 0 18px rgba(16, 185, 129, 0.55)'
            : '0 10px 36px rgba(15, 23, 42, 0.92), 0 0 18px rgba(245, 158, 11, 0.5)',
          WebkitTextStroke: '3px rgba(15, 23, 42, 0.85)',
        }}
      >
        {value}
      </div>
    </div>
  );
}
