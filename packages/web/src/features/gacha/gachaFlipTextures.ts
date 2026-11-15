import * as THREE from 'three';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createCardBackTexture(legendaryHint = false): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.round(size * (13 / 10));
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const g = ctx.createLinearGradient(0, 0, w * 0.2, h);
  g.addColorStop(0, legendaryHint ? '#2a2838' : '#222a36');
  g.addColorStop(0.5, legendaryHint ? '#1a2030' : '#161c28');
  g.addColorStop(1, legendaryHint ? '#121820' : '#0e121a');
  ctx.fillStyle = g;
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.fill();

  const edge = legendaryHint ? 'rgba(251, 191, 36, 0.72)' : 'rgba(226, 160, 74, 0.58)';
  ctx.strokeStyle = edge;
  ctx.lineWidth = 6;
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.stroke();

  ctx.strokeStyle = legendaryHint ? 'rgba(251, 191, 36, 0.28)' : 'rgba(226, 160, 74, 0.22)';
  ctx.lineWidth = 2;
  roundRect(ctx, 48, 56, w - 96, h - 112, 18);
  ctx.stroke();

  const cx = w / 2;
  const cy = h / 2;
  ctx.strokeStyle = legendaryHint ? 'rgba(251, 191, 36, 0.35)' : 'rgba(226, 160, 74, 0.26)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 72, cy + Math.sin(a) * 72);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.strokeStyle = 'rgba(90, 140, 200, 0.45)';
  ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.2, h * 0.35 + i * 28);
    ctx.bezierCurveTo(w * 0.45, h * 0.28 + i * 22, w * 0.55, h * 0.62 + i * 18, w * 0.8, h * 0.5 + i * 24);
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = '700 24px serif';
  ctx.fillStyle = legendaryHint ? 'rgba(251, 191, 36, 0.38)' : 'rgba(226, 160, 74, 0.32)';
  ctx.textAlign = 'center';
  ctx.fillText('长河', w / 2, h - 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCardFrontTexture(legendary: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.round(size * (13 / 10));
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const g = ctx.createLinearGradient(0, 0, w, h);
  if (legendary) {
    g.addColorStop(0, '#fff6e0');
    g.addColorStop(0.5, '#f5e0b0');
    g.addColorStop(1, '#e8d0a0');
  } else {
    g.addColorStop(0, '#f8fcff');
    g.addColorStop(1, '#e8eef8');
  }
  ctx.fillStyle = g;
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.fill();

  ctx.strokeStyle = legendary ? 'rgba(220, 160, 48, 0.65)' : 'rgba(120, 150, 180, 0.45)';
  ctx.lineWidth = 5;
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const RARITY_INK: Record<string, string> = {
  legendary: '#c87828',
  epic: '#a855b8',
  rare: '#3b82c4',
  uncommon: '#2d9a6e',
  common: '#6b5a42',
};

const RARITY_MARK: Record<string, string> = {
  legendary: '金',
  epic: '紫',
  rare: '蓝',
  uncommon: '绿',
  common: '白',
};

function paintNamedFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  name: string,
  rarity: string,
  prize: boolean,
) {
  const ink = RARITY_INK[rarity] ?? RARITY_INK.common!;
  const pad = prize ? 14 : 6;
  const rad = prize ? 28 : 16;

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#fffcf6');
  g.addColorStop(0.5, '#f8ecd8');
  g.addColorStop(1, '#edd9b8');
  ctx.fillStyle = g;
  roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, rad);
  ctx.fill();

  ctx.strokeStyle = ink;
  ctx.globalAlpha = prize ? 0.95 : 0.7;
  ctx.lineWidth = prize ? 10 : 5;
  roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, rad);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (prize) {
    ctx.fillStyle = ink;
    ctx.font = '700 36px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(RARITY_MARK[rarity] ?? '白', w / 2, h * 0.14);
  }

  const glyph = name.slice(0, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = prize ? '700 168px serif' : '700 96px serif';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = prize ? 10 : 5;
  ctx.strokeText(glyph, w / 2, h * (prize ? 0.46 : 0.42));
  ctx.fillStyle = '#4a3828';
  ctx.fillText(glyph, w / 2, h * (prize ? 0.46 : 0.42));
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.fillText(glyph, w / 2, h * (prize ? 0.46 : 0.42));
  ctx.globalAlpha = 1;

  const label = name.length > 6 ? name.slice(0, 6) : name;
  ctx.font = prize ? '700 44px serif' : '600 30px serif';
  ctx.fillStyle = '#5c4838';
  ctx.fillText(label, w / 2, h * (prize ? 0.82 : 0.78));
}

/** 池中散落的角色卡正面 */
export function createNamedCardTexture(name: string, rarity = 'common'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.round(size * (13 / 10));
  const ctx = canvas.getContext('2d')!;
  paintNamedFace(ctx, canvas.width, canvas.height, name, rarity, false);
  const named = new THREE.CanvasTexture(canvas);
  named.colorSpace = THREE.SRGBColorSpace;
  named.anisotropy = 4;
  return named;
}

/** 抽中结果卡：高对比、不受场景光吃掉 */
export function createPrizeCardTexture(name: string, rarity = 'common'): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.round(size * (13 / 10));
  const ctx = canvas.getContext('2d')!;
  paintNamedFace(ctx, canvas.width, canvas.height, name, rarity, true);
  const named = new THREE.CanvasTexture(canvas);
  named.colorSpace = THREE.SRGBColorSpace;
  named.anisotropy = 8;
  return named;
}
