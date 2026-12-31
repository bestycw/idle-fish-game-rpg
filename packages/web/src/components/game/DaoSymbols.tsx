import type { ArtifactAffinityKey, EquipSlot, Role } from '@moyu/game-core';

type IconProps = {
  size?: number;
  className?: string;
};

export type ResourceSymbolKind = 'power' | 'xiuwei' | 'stamina' | 'gold' | 'fate' | 'daoSeal';

/**
 * 全站统一「极细单色微符号」(1.5px 细线，严格限定墨灰/宣纸白/暖金/暗朱砂四色体系)
 * 只做 0.1 秒扫读锚点，不抢文字卷宗主调。
 */
export function ResourceSymbol({
  kind,
  size = 13,
  className = '',
}: IconProps & { kind: ResourceSymbolKind }) {
  const base = `shrink-0 ${className}`;
  switch (kind) {
    case 'power':
      // 细剑锋（出战战力）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M12.8 3.2 L6.1 9.9 M4.4 8.2 L7.8 11.6 M3.2 12.8 L5.6 10.4" />
          <path d="M10.4 3.2 H12.8 V5.6" />
        </svg>
      );
    case 'xiuwei':
      // 灵火/吐纳丹气（修为）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.3 C10.4 5.1 11.5 7.4 11.5 9.6 A3.5 3.5 0 1 1 4.5 9.6 C4.5 7.4 5.6 5.1 8 2.3 Z" />
          <circle cx="8" cy="10" r="1.15" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'stamina':
      // 灵雷纹（体力）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M9.3 2.1 L4.2 8.7 H8 L6.7 13.9 L11.8 7.3 H8 Z" />
        </svg>
      );
    case 'gold':
      // 菱形灵晶（灵石）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <polygon points="8,2.1 13,8 8,13.9 3,8" />
          <path d="M8 4.8 V11.2" opacity="0.65" />
        </svg>
      );
    case 'fate':
      // 方孔古钱（命缘币）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" />
          <rect x="6.25" y="6.25" width="3.5" height="3.5" rx="0.4" />
        </svg>
      );
    case 'daoSeal':
      // 篆纹方印（悟道印）
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <rect x="2.8" y="2.8" width="10.4" height="10.4" rx="1.6" />
          <path d="M5.4 6 H10.6 M8 6 V10.8 M5.8 10.4 H10.2" />
        </svg>
      );
  }
}

/** 本命法宝四灵脉微符（锋芒 / 罡壁 / 灵枢 / 煞蚀） */
export function VeinSymbol({
  vein,
  size = 13,
  className = '',
}: IconProps & { vein: ArtifactAffinityKey }) {
  const base = `shrink-0 ${className}`;
  switch (vein) {
    case 'feng':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2 L10.5 9.5 L8 13.8 L5.5 9.5 Z" />
          <path d="M8 2 V13.8" opacity="0.55" />
        </svg>
      );
    case 'gang':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.2 L12.8 4.4 V8.4 C12.8 11.1 10.7 12.9 8 14 C5.3 12.9 3.2 11.1 3.2 8.4 V4.4 Z" />
        </svg>
      );
    case 'ling':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.2 L9.5 6.5 L13.8 8 L9.5 9.5 L8 13.8 L6.5 9.5 L2.2 8 L6.5 6.5 Z" />
        </svg>
      );
    case 'sha':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M11.6 3.5 A5.2 5.2 0 1 0 12.5 11.2 A4.1 4.1 0 1 1 11.6 3.5 Z" />
        </svg>
      );
  }
}

/** 装备槽位极简线框微符 */
export function EquipSlotSymbol({
  slot,
  size = 13,
  className = '',
}: IconProps & { slot: EquipSlot }) {
  const base = `shrink-0 ${className}`;
  switch (slot) {
    case 'weapon':
      return <ResourceSymbol kind="power" size={size} className={className} />;
    case 'offhand':
      return <VeinSymbol vein="gang" size={size} className={className} />;
    case 'chest':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M5.2 3 L8 4.4 L10.8 3 L13 5.2 L11.5 7.4 L11.2 13 H4.8 L4.5 7.4 L3 5.2 Z" />
        </svg>
      );
    case 'feet':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M5.5 3.5 V9.5 L3.8 11.2 V12.8 H12.4 V11.2 L9.5 9.8 V3.5 Z" />
        </svg>
      );
    case 'head':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M3 11.5 L4.5 5.5 L8 8 L11.5 5.5 L13 11.5 Z" />
        </svg>
      );
    default:
      // 灵饰 / 玉佩 / 戒
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <circle cx="8" cy="8.5" r="4.3" />
          <path d="M8 2.2 V4.2 M6.2 8.5 H9.8" />
        </svg>
      );
  }
}

/** 角色职能徽印（道友名录/阵容极简锚点） */
export function RoleSymbol({
  role,
  size = 12,
  className = '',
}: IconProps & { role: Role }) {
  const base = `shrink-0 ${className}`;
  switch (role) {
    case 'tank':
      return <VeinSymbol vein="gang" size={size} className={className} />;
    case 'st_burst':
      return <ResourceSymbol kind="power" size={size} className={className} />;
    case 'aoe_dps':
      return <VeinSymbol vein="ling" size={size} className={className} />;
    case 'st_heal':
    case 'aoe_heal':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 3.2 V12.8 M3.2 8 H12.8" />
        </svg>
      );
    case 'st_ctrl':
    case 'aoe_ctrl':
      return <VeinSymbol vein="sha" size={size} className={className} />;
    case 'group_amp':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.8 L12.5 8 L8 13.2 L3.5 8 Z" />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      // flex 全能
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <circle cx="8" cy="8" r="4.8" />
          <path d="M8 3.2 A2.4 2.4 0 0 1 8 8 A2.4 2.4 0 0 0 8 12.8" />
        </svg>
      );
  }
}

export type MechanismSymbolKind =
  | 'shield'
  | 'bleed'
  | 'burn'
  | 'poison'
  | 'heal'
  | 'reflect'
  | 'thunder'
  | 'break'
  | 'crit'
  | 'shadow';

/** 战斗状态 &《道藏》积木微符 */
export function MechanismSymbol({
  kind,
  size = 12,
  className = '',
}: IconProps & { kind: MechanismSymbolKind }) {
  const base = `shrink-0 ${className}`;
  switch (kind) {
    case 'shield':
      return <VeinSymbol vein="gang" size={size} className={className} />;
    case 'bleed':
    case 'poison':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.5 C10.6 6 11.8 8 11.8 10 A3.8 3.8 0 1 1 4.2 10 C4.2 8 5.4 6 8 2.5 Z" />
        </svg>
      );
    case 'burn':
      return <ResourceSymbol kind="xiuwei" size={size} className={className} />;
    case 'heal':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M3.5 12.5 C4.2 6.8 7.5 3.6 12.8 3.2 C12.4 8.5 9.2 11.8 3.5 12.5 Z" />
          <path d="M3.5 12.5 L8.8 7.2" />
        </svg>
      );
    case 'reflect':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M12.5 5.2 H5.5 L8 2.7 M3.5 10.8 H10.5 L8 13.3" />
        </svg>
      );
    case 'thunder':
      return <ResourceSymbol kind="stamina" size={size} className={className} />;
    case 'break':
      return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" className={base} aria-hidden="true">
          <path d="M8 2.2 L12.5 4.3 V8.2 C12.5 10.8 10.6 12.6 8 13.8 C5.4 12.6 3.5 10.8 3.5 8.2 V4.3 Z" />
          <path d="M9.5 4.2 L7 8 L9.2 8.8 L6.6 12.2" />
        </svg>
      );
    case 'crit':
      return <VeinSymbol vein="ling" size={size} className={className} />;
    case 'shadow':
      return <VeinSymbol vein="sha" size={size} className={className} />;
  }
}
