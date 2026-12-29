import { cn } from '@/lib/utils';

/** 技能特长 / 状态小标签（玄墨鎏金暗底高对比） */
export function specTone(kind: string): string {
  const map: Record<string, string> = {
    pierce: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    aoe: 'border-teal-400/40 bg-teal-500/15 text-teal-200',
    heal: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    shield: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
    silence: 'border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200',
    stun: 'border-yellow-400/40 bg-yellow-500/15 text-yellow-200',
    charm: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
    bleed: 'border-red-400/40 bg-red-500/15 text-red-200',
    'heal-block': 'border-rose-400/40 bg-rose-500/15 text-rose-200',
    havoc: 'border-pink-400/40 bg-pink-500/15 text-pink-200',
    slow: 'border-slate-400/40 bg-slate-500/15 text-slate-200',
    shred: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
    sleep: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
    berserk: 'border-orange-400/45 bg-orange-500/20 text-orange-200',
    purge: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
    cleanse: 'border-green-400/40 bg-green-500/15 text-green-200',
    special: 'border-primary/40 bg-primary/15 text-primary',
  };
  return cn(
    'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none',
    map[kind] ?? map.special,
  );
}

export function rarityTone(rarity: string): string {
  if (rarity === 'legendary') return 'border-l-amber-400/80';
  if (rarity === 'epic') return 'border-l-fuchsia-400/70';
  if (rarity === 'rare') return 'border-l-sky-400/70';
  return 'border-l-border';
}

/** 寻访卷宗正面将名着色 */
export function scrollRarityNameClass(rarity: string): string {
  if (rarity === 'legendary') return 'gx-scroll-name-leg';
  if (rarity === 'epic') return 'gx-scroll-name-epic';
  if (rarity === 'rare') return 'gx-scroll-name-rare';
  if (rarity === 'uncommon') return 'gx-scroll-name-uncommon';
  return 'gx-scroll-name-common';
}

export function scrollRarityFrameClass(rarity: string): string {
  if (rarity === 'legendary') return 'gx-scroll-rarity-leg';
  if (rarity === 'epic') return 'gx-scroll-rarity-epic';
  if (rarity === 'rare') return 'gx-scroll-rarity-rare';
  if (rarity === 'uncommon') return 'gx-scroll-rarity-uncommon';
  return 'gx-scroll-rarity-common';
}

/** 寻访揭晓卡 · 外框与底 */
export function gachaRevealFaceClass(rarity: string): string {
  if (rarity === 'legendary') return 'gacha-reveal-face-leg';
  if (rarity === 'epic') return 'gacha-reveal-face-epic';
  if (rarity === 'rare') return 'gacha-reveal-face-rare';
  if (rarity === 'uncommon') return 'gacha-reveal-face-uncommon';
  return 'gacha-reveal-face-common';
}

export function gachaRevealTierClass(rarity: string): string {
  if (rarity === 'legendary') return 'gacha-reveal-tier-leg';
  if (rarity === 'epic') return 'gacha-reveal-tier-epic';
  if (rarity === 'rare') return 'gacha-reveal-tier-rare';
  if (rarity === 'uncommon') return 'gacha-reveal-tier-uncommon';
  return 'gacha-reveal-tier-common';
}

export function gachaRevealGlyphClass(rarity: string): string {
  if (rarity === 'legendary') return 'gacha-reveal-glyph-leg';
  if (rarity === 'epic') return 'gacha-reveal-glyph-epic';
  if (rarity === 'rare') return 'gacha-reveal-glyph-rare';
  if (rarity === 'uncommon') return 'gacha-reveal-glyph-uncommon';
  return 'gacha-reveal-glyph-common';
}

export function gachaRevealNameClass(rarity: string): string {
  if (rarity === 'legendary') return 'gacha-reveal-name-leg';
  if (rarity === 'epic') return 'gacha-reveal-name-epic';
  if (rarity === 'rare') return 'gacha-reveal-name-rare';
  if (rarity === 'uncommon') return 'gacha-reveal-name-uncommon';
  return 'gacha-reveal-name-common';
}

/** 伙伴/法相/装备名着色（玄墨底高亮可读） */
export function rarityNameTone(rarity: string): string {
  if (rarity === 'legendary') return 'text-amber-300';
  if (rarity === 'epic') return 'text-fuchsia-300';
  if (rarity === 'rare') return 'text-sky-300';
  if (rarity === 'uncommon') return 'text-emerald-300';
  return 'text-foreground/90';
}

/** 伙伴卡框：整圈描边 + 轻底（列表/详情头图） */
export function rarityFrame(rarity: string): string {
  if (rarity === 'legendary') {
    return 'border-amber-400/55 bg-gradient-to-b from-amber-500/15 via-card to-card shadow-[inset_0_0_0_1px_rgba(251,191,36,0.14)]';
  }
  if (rarity === 'epic') {
    return 'border-fuchsia-400/50 bg-gradient-to-b from-fuchsia-500/12 via-card to-card';
  }
  if (rarity === 'rare') {
    return 'border-sky-400/45 bg-gradient-to-b from-sky-500/12 via-card to-card';
  }
  return 'border-border/75 bg-gradient-to-b from-card to-card';
}

/** 未获得：虚线弱化，仍保留稀有度色相暗示 */
export function rarityFrameLocked(rarity: string): string {
  if (rarity === 'legendary') return 'border-dashed border-amber-400/35 opacity-55';
  if (rarity === 'epic') return 'border-dashed border-fuchsia-400/30 opacity-55';
  if (rarity === 'rare') return 'border-dashed border-sky-400/30 opacity-55';
  return 'border-dashed border-border/50 opacity-55';
}

export function logTone(tone: string): string {
  const map: Record<string, string> = {
    'log-crit': 'text-primary font-medium',
    'log-special': 'text-amber-300',
    'log-status': 'text-teal-300',
    'log-resist': 'text-muted-foreground',
    'log-heal': 'text-emerald-300',
    'log-shield': 'text-sky-300',
    'log-mitigation': 'text-slate-300',
    'log-down': 'text-rose-400 font-medium',
    'log-hit': 'text-foreground/85',
  };
  return map[tone] ?? 'text-foreground/80';
}
