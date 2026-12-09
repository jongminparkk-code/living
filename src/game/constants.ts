export const TRACK_LENGTH_METERS = 900;
export const FINAL_SPURT_START_METERS = TRACK_LENGTH_METERS * 0.8; // 720m (last 20%)
export const TRACK_WIDTH_METERS = 20;
export const LANE_COUNT = 10;

// Exact 49 provided names + 1 50th runner so default roster is 50 runners
export const DEFAULT_RUNNER_NAMES: string[] = [
  '류인식',
  '김진향',
  '김성진',
  '고병설',
  '이훈',
  '류종복',
  '우삼남',
  '김남균',
  '서성화',
  '송광현',
  '박진수',
  '최수진',
  '송인수',
  '박유철',
  '김민호',
  '이재윤',
  '김영훈',
  '류전열',
  '박세라',
  '이형원',
  '김재원',
  '김탁곤',
  '이근석',
  '고복순',
  '양영모',
  '이홍희',
  '이경희',
  '백종숙',
  '이승철',
  '박종민',
  '김규진',
  '이진',
  '이선수',
  '강민석',
  '김태훈',
  '신희원',
  '이정엽',
  '진엉',
  '데스엉',
  '포우톡',
  '잔칵뜨',
  '네우판',
  '후쿰',
  '프레딥',
  '뚜안빠효',
  '까오 반 닷',
  '예 나잉',
  '윈 나잉',
  '루디',
  '김도현',
];

export interface UniformPalette {
  jersey: string;
  trim: string;
  shorts: string;
  shoes: string;
  text: string;
}

export const UNIFORM_PALETTES: UniformPalette[] = [
  { jersey: '#ef4444', trim: '#fef08a', shorts: '#1e293b', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#2563eb', trim: '#38bdf8', shorts: '#0f172a', shoes: '#facc15', text: '#ffffff' },
  { jersey: '#10b981', trim: '#bef264', shorts: '#064e3b', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#f59e0b', trim: '#1e293b', shorts: '#111827', shoes: '#ef4444', text: '#111827' },
  { jersey: '#8b5cf6', trim: '#f472b6', shorts: '#1e1b4b', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#ec4899', trim: '#fdf4ff', shorts: '#3b0764', shoes: '#38bdf8', text: '#ffffff' },
  { jersey: '#06b6d4', trim: '#0f172a', shorts: '#164e63', shoes: '#f97316', text: '#0f172a' },
  { jersey: '#f97316', trim: '#ffffff', shorts: '#27272a', shoes: '#18181b', text: '#ffffff' },
  { jersey: '#84cc16', trim: '#14532d', shorts: '#18181b', shoes: '#ffffff', text: '#14532d' },
  { jersey: '#e11d48', trim: '#fda4af', shorts: '#18181b', shoes: '#fde047', text: '#ffffff' },
  { jersey: '#0284c7', trim: '#fde047', shorts: '#0c4a6e', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#14b8a6', trim: '#fef08a', shorts: '#134e4a', shoes: '#f43f5e', text: '#ffffff' },
  { jersey: '#eab308', trim: '#7c2d12', shorts: '#1e293b', shoes: '#0f172a', text: '#1e293b' },
  { jersey: '#6366f1', trim: '#a5f3fc', shorts: '#1e1b4b', shoes: '#facc15', text: '#ffffff' },
  { jersey: '#d946ef', trim: '#fef08a', shorts: '#4a044e', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#f43f5e', trim: '#0f172a', shorts: '#0f172a', shoes: '#38bdf8', text: '#ffffff' },
  { jersey: '#22c55e', trim: '#ffffff', shorts: '#14532d', shoes: '#facc15', text: '#ffffff' },
  { jersey: '#3b82f6', trim: '#fb923c', shorts: '#172554', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#fb923c', trim: '#0f172a', shorts: '#431407', shoes: '#fef08a', text: '#0f172a' },
  { jersey: '#a855f7', trim: '#bef264', shorts: '#2e1065', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#0ea5e9', trim: '#ffffff', shorts: '#082f49', shoes: '#f43f5e', text: '#ffffff' },
  { jersey: '#f8fafc', trim: '#ef4444', shorts: '#0f172a', shoes: '#ef4444', text: '#0f172a' },
  { jersey: '#1e293b', trim: '#38bdf8', shorts: '#020617', shoes: '#38bdf8', text: '#f8fafc' },
  { jersey: '#dc2626', trim: '#ffffff', shorts: '#450a0a', shoes: '#ffffff', text: '#ffffff' },
  { jersey: '#059669', trim: '#fde047', shorts: '#022c22', shoes: '#bef264', text: '#ffffff' },
];

export const SKIN_TONES = ['#f6d2b8', '#eac09e', '#d9a47c', '#c68b59', '#9c6644', '#f2ccb0'];
export const HAIR_COLORS = ['#18181b', '#27272a', '#451a03', '#78350f', '#b45309', '#3f3f46', '#7c2d12'];
