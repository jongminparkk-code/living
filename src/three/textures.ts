import * as THREE from 'three';
import { TRACK_WIDTH_METERS, type UniformPalette } from '../game/constants';

export function createTrackAlbedoTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Rich synthetic urethane track surface
  ctx.fillStyle = '#b63c2f';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle track lane tint bands and micro aggregate speckles
  const laneCount = 10;
  const lanePx = 1024 / laneCount;
  for (let i = 0; i < laneCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(i * lanePx, 0, lanePx, 1024);
  }

  // Rubber granule noise
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const shade = Math.random() > 0.5 ? 'rgba(255,220,200,0.08)' : 'rgba(30,10,10,0.12)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer edge white curbs
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 16, 1024);
  ctx.fillRect(1008, 0, 16, 1024);

  // Crisp lane lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  for (let i = 1; i < laneCount; i++) {
    ctx.fillRect(i * lanePx - 3, 0, 6, 1024);
  }

  // Subtle distance tick marks along edges
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (let y = 0; y < 1024; y += 128) {
    ctx.fillRect(18, y, 22, 6);
    ctx.fillRect(984, y, 22, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 45);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createTrackBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 90 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 90);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGrassTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d6a36';
  ctx.fillRect(0, 0, 512, 512);

  // Mowed stadium stripes
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 512, 64);
  }

  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(134, 239, 172, 0.08)' : 'rgba(20, 83, 45, 0.14)';
    ctx.fillRect(x, y, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 120);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createFinishLineGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 512; x += size) {
      const dark = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.repeat.set(TRACK_WIDTH_METERS / 4, 1);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createFinishBannerTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, 1024, 256);

  // Checkered top and bottom strips
  const cell = 32;
  for (let x = 0; x < 1024; x += cell) {
    const isWhite = (x / cell) % 2 === 0;
    ctx.fillStyle = isWhite ? '#f8fafc' : '#0f172a';
    ctx.fillRect(x, 0, cell, 34);
    ctx.fillRect(x, 222, cell, 34);
  }

  // Gold accent bar
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 34, 1024, 8);
  ctx.fillRect(0, 214, 1024, 8);

  // FINISH text
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 120px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', 512, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createDistanceSignTexture(meters: number, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = meters >= 700 ? '#ef4444' : '#38bdf8';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = meters >= 700 ? '#fca5a5' : '#7dd3fc';
  ctx.font = '700 22px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(meters >= 700 ? 'FINAL SPURT' : 'MARATHON', 128, 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px "Chakra Petch", sans-serif';
  ctx.fillText(`${meters}m`, 128, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createJerseyBackTexture(
  name: string,
  bibNumber: number,
  palette: UniformPalette,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = palette.jersey;
  ctx.fillRect(0, 0, 256, 256);

  // Side shoulder trims
  ctx.fillStyle = palette.trim;
  ctx.fillRect(0, 0, 22, 256);
  ctx.fillRect(234, 0, 22, 256);
  ctx.fillRect(0, 0, 256, 16);

  // Runner name on upper back
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = name.length > 5 ? 34 : 42;
  ctx.font = `900 ${fontSize}px "Noto Sans KR", sans-serif`;
  ctx.fillText(name, 128, 66, 200);

  // White bib plate with crisp number
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(46, 102, 164, 114);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 5;
  ctx.strokeRect(46, 102, 164, 114);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 72px "Chakra Petch", sans-serif';
  ctx.fillText(String(bibNumber).padStart(2, '0'), 128, 162);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function drawNameplateCanvas(
  canvas: HTMLCanvasElement,
  name: string,
  rank: number,
  isFocused: boolean,
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Compact broadcast nameplate box
  const bg =
    rank === 1
      ? 'rgba(180, 110, 0, 0.94)'
      : rank === 2
        ? 'rgba(71, 85, 105, 0.94)'
        : rank === 3
          ? 'rgba(138, 66, 24, 0.94)'
          : isFocused
            ? 'rgba(14, 116, 144, 0.96)'
            : 'rgba(10, 15, 28, 0.88)';

  const border =
    rank === 1
      ? '#fde047'
      : rank === 2
        ? '#e2e8f0'
        : rank === 3
          ? '#fdba74'
          : isFocused
            ? '#38bdf8'
            : 'rgba(255,255,255,0.28)';

  const pad = 4;
  const r = 10;
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = isFocused || rank <= 3 ? 4 : 2;
  ctx.strokeStyle = border;
  ctx.stroke();

  // Rank badge block on left
  ctx.fillStyle =
    rank === 1 ? '#facc15' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#fb923c' : '#1e293b';
  ctx.beginPath();
  ctx.roundRect(pad + 6, pad + 6, 54, h - (pad + 6) * 2, 6);
  ctx.fill();

  ctx.fillStyle = rank <= 3 ? '#0f172a' : '#f8fafc';
  ctx.font = '900 28px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(rank), pad + 33, h / 2 + 1);

  // Runner name
  ctx.fillStyle = '#ffffff';
  const fontPx = name.length > 5 ? 24 : 28;
  ctx.font = `700 ${fontPx}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(name, pad + 72, h / 2 + 1, w - (pad + 84));
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function drawPodiumPlaqueCanvas(
  canvas: HTMLCanvasElement,
  rank: 1 | 2 | 3,
  runnerName?: string,
  finishTimeText?: string,
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const accent = rank === 1 ? '#fde047' : rank === 2 ? '#e2e8f0' : '#fdba74';
  const badgeBg = rank === 1 ? '#f59e0b' : rank === 2 ? '#64748b' : '#b45309';
  const rankLabel = rank === 1 ? '1ST GOLD' : rank === 2 ? '2ND SILVER' : '3RD BRONZE';

  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  // Top medal strip
  ctx.fillStyle = badgeBg;
  ctx.fillRect(10, 10, w - 20, 62);

  ctx.fillStyle = rank === 1 ? '#0f172a' : '#ffffff';
  ctx.font = '900 36px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rankLabel, w / 2, 42);

  // Winner name
  ctx.fillStyle = '#ffffff';
  const displayName = runnerName ?? `${rank}위 대기중`;
  const fontSize = displayName.length > 5 ? 46 : 56;
  ctx.font = `900 ${fontSize}px "Noto Sans KR", sans-serif`;
  ctx.fillText(displayName, w / 2, 134, w - 44);

  // Finish time
  ctx.fillStyle = accent;
  ctx.font = '700 34px "Chakra Petch", sans-serif';
  ctx.fillText(finishTimeText ?? '--:--.---', w / 2, 206);
}

export interface PodiumWinnerSummary {
  rank: 1 | 2 | 3;
  name: string;
  timeText: string;
}

export function drawPodiumBackdropCanvas(
  canvas: HTMLCanvasElement,
  winners: PodiumWinnerSummary[],
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, w, h);

  // Top header bar
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, w, 84);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 84, w, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('OFFICIAL MARATHON PODIUM', w / 2, 44);

  if (winners.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 40px "Noto Sans KR", sans-serif';
    ctx.fillText('결승선 완주 순위가 이곳에 기록됩니다', w / 2, 235);
    return;
  }

  // Draw 2nd (left), 1st (center), 3rd (right) cards aligned above podium blocks
  const slots = [
    { rank: 2 as const, cx: w * 0.2, accent: '#e2e8f0', bg: 'rgba(100,116,139,0.28)' },
    { rank: 1 as const, cx: w * 0.5, accent: '#fde047', bg: 'rgba(245,158,11,0.26)' },
    { rank: 3 as const, cx: w * 0.8, accent: '#fdba74', bg: 'rgba(180,83,9,0.28)' },
  ];

  slots.forEach((slot) => {
    const item = winners.find((wItem) => wItem.rank === slot.rank);
    const cardW = 280;
    const cardH = 225;
    const x = slot.cx - cardW / 2;
    const y = 120;

    ctx.fillStyle = slot.bg;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = slot.accent;
    ctx.stroke();

    ctx.fillStyle = slot.accent;
    ctx.font = '900 36px "Chakra Petch", sans-serif';
    ctx.fillText(`${slot.rank}위`, slot.cx, y + 44);

    ctx.fillStyle = '#ffffff';
    const name = item?.name ?? '-';
    ctx.font = `900 ${name.length > 5 ? 36 : 44}px "Noto Sans KR", sans-serif`;
    ctx.fillText(name, slot.cx, y + 116, cardW - 28);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 30px "Chakra Petch", sans-serif';
    ctx.fillText(item?.timeText ?? '--:--.---', slot.cx, y + 180);
  });
}
