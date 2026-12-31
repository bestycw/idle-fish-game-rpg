import { EQUIP_SLOTS, MAX_PARTY_SIZE, type PlayerState, type TeamPreset } from '../shared/types.js';
import { getTemplate } from '../character/templates.js';
import { getProgress } from '../character/growth.js';
import { canWearEquipment, unavailableEquipment } from '../equipment/wear.js';

export function normalizeTeamPresets(value: unknown): TeamPreset[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<number>();
  return value.filter((entry): entry is TeamPreset => {
    if (!entry || ![1, 2, 3].includes(entry.id) || seen.has(entry.id) ||
      typeof entry.name !== 'string' || entry.name.length > 24 ||
      !entry.formation || typeof entry.formation !== 'object' || Array.isArray(entry.formation) ||
      !entry.characterEquip || typeof entry.characterEquip !== 'object' || Array.isArray(entry.characterEquip)) return false;
    if (!Object.values(entry.formation).every(slot => Number.isInteger(slot) && Number(slot) >= 1 && Number(slot) <= 9)) return false;
    for (const slots of Object.values(entry.characterEquip)) {
      if (!slots || typeof slots !== 'object' || Array.isArray(slots) ||
        !Object.entries(slots).every(([slot, id]) => EQUIP_SLOTS.includes(slot as typeof EQUIP_SLOTS[number]) && typeof id === 'string')) return false;
    }
    seen.add(entry.id);
    return true;
  }).slice(0, 3);
}

export function saveTeamPreset(player: PlayerState, id: 1 | 2 | 3): PlayerState {
  const characterEquip: TeamPreset['characterEquip'] = {};
  for (const templateId of Object.keys(player.formation)) {
    characterEquip[templateId] = { ...player.characterEquip?.[templateId] };
  }
  const preset: TeamPreset = { id, name: `方案 ${id}`, formation: { ...player.formation }, characterEquip };
  return { ...player, teamPresets: [...(player.teamPresets ?? []).filter(row => row.id !== id), preset].sort((a, b) => a.id - b.id) };
}

/** 整体校验后再切换；缺失/占用/不可穿装备不静默抢走或半应用。 */
export function applyTeamPreset(player: PlayerState, id: 1 | 2 | 3) {
  const preset = player.teamPresets?.find(row => row.id === id);
  const fail = (message: string) => ({ ok: false, state: player, message });
  if (!preset) return fail('这个方案还没有保存。');
  if (player.battleSession?.phase === 'running') return fail('请在战斗结束后切换方案。');
  const members = Object.keys(preset.formation);
  if (!members.includes('hero') || members.length > MAX_PARTY_SIZE ||
    new Set(Object.values(preset.formation)).size !== members.length) return fail('方案阵位无效，请重新保存。');
  const reserved = new Set<string>();
  const taken = unavailableEquipment(player,members);
  for (const templateId of members) {
    if (!getTemplate(templateId) || !player.roster[templateId]?.owned) return fail('方案中有未拥有的伙伴。');
    for (const [slot, itemId] of Object.entries(preset.characterEquip[templateId] ?? {})) {
      if (!itemId) continue;
      const item = player.inventory.find(entry => entry.id === itemId);
      if (!item || item.slot !== slot) return fail('方案中有已消失或槽位不符的装备，请重新保存。');
      if (reserved.has(itemId)) return fail('方案重复使用了同一件装备。');
      const progress = getProgress(player, templateId);
      if (!canWearEquipment(item, progress.breakthroughTier, progress.level)) return fail('方案装备超过伙伴的穿戴条件。');
      if (taken.has(itemId)) return fail(player.weaponSpirit?.itemId === itemId
        ? '方案武器正在影铸，请先解除影铸。' : '方案装备被阵外伙伴占用，请先卸下。');
      reserved.add(itemId);
    }
  }
  const characterEquip = { ...player.characterEquip };
  for (const templateId of members) characterEquip[templateId] = { ...preset.characterEquip[templateId] };
  return { ok: true, state: { ...player, formation: { ...preset.formation }, characterEquip }, message: `已应用${preset.name}。` };
}
