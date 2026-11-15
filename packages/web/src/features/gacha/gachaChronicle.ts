import type { GachaPoolMode } from './GachaPoolScene3D';
import {
  GACHA_HOLD_MS,
  GACHA_IMPLODE_MS,
  GACHA_INJECT_MS,
  GACHA_RITUAL_MS,
} from './GachaPoolScene3D';

const HOLD_END = GACHA_INJECT_MS + GACHA_IMPLODE_MS + GACHA_HOLD_MS;

export function chroniclePhaseLine(mode: GachaPoolMode, elapsedMs: number): string {
  if (mode === 'idle') return '拖拽星历，阅览千载卷宗';
  if (mode === 'result') return '名录已至 · 开卷识将，编入阵册';
  if (elapsedMs < GACHA_INJECT_MS) return '投帖入河，叩问往昔';
  if (elapsedMs < GACHA_INJECT_MS + GACHA_IMPLODE_MS) return '卷宗归河，名将聚于阵心';
  if (elapsedMs < HOLD_END) return '长河凝滞，一息将开';
  if (elapsedMs < GACHA_RITUAL_MS) return '河面破晓，应召而出';
  return '名录已至';
}
