import { getProgress } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { normalizeFormation } from '../formation/formation.js';
import { EQUIP_SLOTS } from '../shared/types.js';
import { assignedArts } from '../traits/shadows.js';
import type { Equipment, EquipSlot, PlayerState } from '../shared/types.js';
import { characterPower, displayCharacterPower, displayPartyPower } from './power.js';
import { displayStat } from '../shared/statScale.js';
import { markItemSeen } from './unseen.js';
import { canWearEquipment, unavailableEquipment } from './wear.js';
import { activeEquipmentBuildKeys, equipmentContextState } from './buildSafety.js';
import { itemBonuses } from './bonuses.js';
import { getSetDef } from './sets.js';
import { getT3Def } from './catalog/t3.js';
import { RARITY_MULTIPLIER } from './catalog/rarity.js';
import { tEquipSlot } from './equipLocale.js';
import { equipmentDisplayName } from './displayName.js';
import { isNamedGear } from './sourceLoot.js';

export { generateEquipment, createEquipmentId } from './generate.js';
export type { GenerateEquipmentOptions } from './generate.js';
export {
  applyBonusesToUnit,
  emptyBonuses,
  equippedItems,
  itemBonuses,
  sumEquipmentBonuses,
} from './bonuses.js';
export type { EquipmentBonuses } from './bonuses.js';
export { canWearEquipment, wearBlockedReason } from './wear.js';

export function equipItem(state: PlayerState, itemId: string, templateId: string): PlayerState {
  if (!templateId) return state;
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return state;
  if (!EQUIP_SLOTS.includes(item.slot)) return state;

  const progress = getProgress(state, templateId);
  if (!canWearEquipment(item, progress.breakthroughTier, progress.level)) return state;
  if (unavailableEquipment(state, [templateId]).has(itemId)) return state;
  const charEquip = { ...(state.characterEquip ?? {}) };
  const slots = { ...(charEquip[templateId] ?? {}) };
  const replacedId = slots[item.slot];
  slots[item.slot] = item.id;
  charEquip[templateId] = slots;
  let next: PlayerState = { ...state, characterEquip: charEquip };
  next = markItemSeen(next, item.id);
  if (replacedId) next = markItemSeen(next, replacedId);
  return next;
}

export function unequipSlot(state: PlayerState, slot: EquipSlot, templateId: string): PlayerState {
  if (!templateId) return state;
  const charEquip = { ...(state.characterEquip ?? {}) };
  const slots = { ...(charEquip[templateId] ?? {}) };
  if (!slots[slot]) return state;
  const removedId = slots[slot]!;
  delete slots[slot];
  charEquip[templateId] = slots;
  return markItemSeen({ ...state, characterEquip: charEquip }, removedId);
}

export function itemsForSlot(
  state: PlayerState,
  slot: EquipSlot,
  /** 传入时排除其他角色已穿的同槽装备 */
  templateId?: string,
): Equipment[] {
  const base = state.inventory.filter((e) => e.slot === slot);
  if (!templateId) return base;
  const taken = unavailableEquipment(state, [templateId]);
  return base.filter((e) => !taken.has(e.id));
}

/** 不写存档：按槽位预览穿上 / 卸下后的人物状态。 */
export function previewLoadout(
  state: PlayerState,
  templateId: string,
  patch: Partial<Record<EquipSlot, string | null>>,
): PlayerState {
  const slots: Partial<Record<EquipSlot, string>> = {
    ...(state.characterEquip?.[templateId] ?? {}),
  };
  for (const slot of EQUIP_SLOTS) {
    if (!(slot in patch)) continue;
    const id = patch[slot];
    if (id == null) delete slots[slot];
    else slots[slot] = id;
  }
  return {
    ...state,
    characterEquip: { ...(state.characterEquip ?? {}), [templateId]: slots },
  };
}

export type AutoEquipBestResult = {
  state: PlayerState;
  changed: number;
};

/**
 * 逐槽比较当前角色全身参考分，不是全局最优或胜率预测。
 * 不抢装、不破坏已生效器纹和套装；换打法请手动比较。
 */
export function autoEquipBest(state: PlayerState, templateId: string, candidatesOnly?: ReadonlySet<string>): AutoEquipBestResult {
  if (!state.roster?.[templateId]?.owned) return { state, changed: 0 };
  const progress = getProgress(state, templateId);
  const taken = unavailableEquipment(state, [templateId]);
  const mine: Partial<Record<EquipSlot, string>> = { ...(state.characterEquip?.[templateId] ?? {}) };
  let changed = 0;
  const seenTouches: string[] = [];
  const bound = new Set(assignedArts(state).map(a=>a.id));

  for (const slot of EQUIP_SLOTS) {
    if (mine[slot]) {
      if (bound.has(mine[slot])) continue;
      const worn = state.inventory.find(item => item.id === mine[slot]);
      if (worn && (worn.ruleId || worn.inheritance || candidatesOnly && (worn.favorite || worn.enhanceLevel > 0))) continue;
    }
    const candidates = state.inventory.filter(
      (e) => e.slot === slot && !bound.has(e.id) &&
        (!candidatesOnly || candidatesOnly.has(e.id)) && !taken.has(e.id) && canWearEquipment(e, progress.breakthroughTier, progress.level),
    );
    if (candidates.length === 0) continue;
    const current = equipmentContextState({ ...state, characterEquip: { ...state.characterEquip, [templateId]: mine } }, templateId);
    const protectedKeys = activeEquipmentBuildKeys(current, templateId);
    let bestId = mine[slot];
    let bestScore = characterPower(current, templateId);
    for (const item of candidates) {
      if (item.id === mine[slot]) continue;
      const candidate = previewLoadout({ ...current, inventory: [...current.inventory.filter(existing => existing.id !== item.id), item] },
        templateId, { [slot]: item.id });
      const candidateKeys = activeEquipmentBuildKeys(candidate, templateId);
      if ([...protectedKeys].some(key => !candidateKeys.has(key))) continue;
      const score = characterPower(candidate, templateId);
      if (score > bestScore) { bestScore = score; bestId = item.id; }
    }
    if (bestId && mine[slot] !== bestId) {
      if (mine[slot]) seenTouches.push(mine[slot]!);
      seenTouches.push(bestId);
      mine[slot] = bestId;
      changed++;
    }
  }

  if (changed === 0) return { state, changed: 0 };
  let next: PlayerState = {
    ...state,
    characterEquip: { ...(state.characterEquip ?? {}), [templateId]: mine },
  };
  for (const touchedId of seenTouches) next = markItemSeen(next, touchedId);
  return {
    state: next,
    changed,
  };
}

export interface EquipStatDiff {
  label: string;
  delta: number;
  tagOnly?: boolean;
}

export interface PartyEquipRecommendation {
  templateId: string;
  heroName: string;
  slot: EquipSlot;
  slotLabel: string;
  item: Equipment;
  displayName: string;
  replacedItem?: Equipment;
  replacedDisplayName?: string;
  displayPowerBefore: number;
  displayPowerAfter: number;
  displayPowerDelta: number;
  statDiffs: EquipStatDiff[];
  activatedSetLabel?: string;
  signatureName?: string;
  tradeoffReason?: string;
  category: 'safe' | 'build_choice';
}

export interface PartyAutoEquipPlan {
  safeSwaps: PartyEquipRecommendation[];
  buildChoices: PartyEquipRecommendation[];
  totalSafePowerDelta: number;
}

function roleWeightedItemBonus(item: Equipment, role: string | undefined): number {
  const b = itemBonuses(item);
  if (role === 'tank') {
    return b.maxHp * 0.14 + (b.def + b.res) * 1.35 + b.atk * 0.45 + b.spd * 0.6;
  }
  if (role === 'healer' || role === 'support') {
    return b.atk * 0.85 + b.maxHp * 0.12 + b.res * 0.9 + b.spd * 1.2 + b.def * 0.5;
  }
  return b.atk * 1.3 + b.critRating * 0.85 + b.penRating * 0.75 + b.spd * 0.7 + b.maxHp * 0.05;
}

function computeStatDiffs(nextItem: Equipment, prevItem?: Equipment): EquipStatDiff[] {
  const nb = itemBonuses(nextItem);
  const pb = prevItem ? itemBonuses(prevItem) : undefined;
  const rows: { label: string; d: number }[] = [
    { label: '攻', d: displayStat(nb.atk) - displayStat(pb?.atk ?? 0) },
    { label: '血', d: displayStat(nb.maxHp) - displayStat(pb?.maxHp ?? 0) },
    { label: '防', d: displayStat(nb.def) - displayStat(pb?.def ?? 0) },
    { label: '抗', d: displayStat(nb.res) - displayStat(pb?.res ?? 0) },
    { label: '速', d: Math.round(nb.spd - (pb?.spd ?? 0)) },
    { label: '暴', d: Math.round(nb.critRating - (pb?.critRating ?? 0)) },
  ];
  const diffs: EquipStatDiff[] = rows
    .filter((r) => r.d !== 0)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .slice(0, 3)
    .map((r) => ({ label: r.label, delta: r.d }));
  const hasNewT3 = Boolean(nextItem.effectAffixId && nextItem.effectAffixId !== prevItem?.effectAffixId);
  if (hasNewT3 && diffs.every((d) => d.delta <= 0)) {
    const t3Name = getT3Def(nextItem.effectAffixId!)?.name ?? '器纹特技';
    return [{ label: `特技·${t3Name}`, delta: 1, tagOnly: true }, ...diffs.slice(0, 2)];
  }
  return diffs;
}

function detectNewlyActivatedSet(
  state: PlayerState,
  templateId: string,
  slot: EquipSlot,
  item: Equipment,
): string | undefined {
  if (!item.setId) return undefined;
  const slots = state.characterEquip?.[templateId] ?? {};
  const countSet = (overrideId?: string) => {
    let n = 0;
    for (const s of EQUIP_SLOTS) {
      const id = s === slot && overrideId ? overrideId : slots[s];
      if (!id) continue;
      const eq = state.inventory.find((x) => x.id === id);
      if (eq?.setId === item.setId) n += 1;
    }
    return n;
  };
  const before = countSet();
  const after = countSet(item.id);
  const setDef = getSetDef(item.setId);
  if (!setDef) return undefined;
  if (before < 4 && after >= 4) return `激活【${setDef.name}】4件套`;
  if (before < 2 && after >= 2) return `激活【${setDef.name}】2件套`;
  return undefined;
}

/**
 * 全队两轨智能换装规划（保留「一键全队披挂」零负担，同时给出清晰的替换高光与构筑抉择卡）：
 * - safeSwaps：纯属性/套装升级且不破坏已生效套装或器纹 → 「一键全队披挂」直接穿戴
 * - buildChoices：强力新装（命名/器纹/高品/高分）但会顶掉已穿套装、特技或强化件 → 明示对比供玩家单点确认
 */
/** 换阵时自动将下阵替补身上的可穿戴灵器移交给新上阵主力（跳过绑定/不可穿戴件，绝不凭空丢装）。 */
export function transferEquipOnSwap(
  state: PlayerState,
  outTemplateId: string,
  inTemplateId: string,
): { state: PlayerState; moved: number } {
  if (!outTemplateId || !inTemplateId || outTemplateId === inTemplateId) return { state, moved: 0 };
  if (!state.roster?.[inTemplateId]?.owned) return { state, moved: 0 };
  const outSlots = state.characterEquip?.[outTemplateId];
  if (!outSlots) return { state, moved: 0 };
  const bound = new Set(assignedArts(state).map((a) => a.id));
  const inProg = getProgress(state, inTemplateId);
  let next = state;
  let moved = 0;
  for (const slot of EQUIP_SLOTS) {
    const outItemId = outSlots[slot];
    if (!outItemId || bound.has(outItemId)) continue;
    if (next.characterEquip?.[inTemplateId]?.[slot]) continue;
    const item = next.inventory.find((e) => e.id === outItemId);
    if (!item || !canWearEquipment(item, inProg.breakthroughTier, inProg.level)) continue;
    next = unequipSlot(next, slot, outTemplateId);
    next = equipItem(next, outItemId, inTemplateId);
    if (next.characterEquip?.[inTemplateId]?.[slot] === outItemId) moved += 1;
  }
  return { state: next, moved };
}

export function planPartyAutoEquip(
  state: PlayerState,
  candidatesOnly?: ReadonlySet<string>,
): PartyAutoEquipPlan {
  const formation = normalizeFormation(state.formation);
  const deployedIds = Object.keys(formation).filter((id) => state.roster?.[id]?.owned);
  const orderedIds = deployedIds.length
    ? [...deployedIds].sort((a, b) => (a === 'hero' ? -1 : b === 'hero' ? 1 : (formation[a] ?? 9) - (formation[b] ?? 9)))
    : state.roster?.hero?.owned
      ? ['hero']
      : [];

  const bound = new Set(assignedArts(state).map((a) => a.id));
  const claimed = new Set<string>();
  const safeSwaps: PartyEquipRecommendation[] = [];
  const buildChoices: PartyEquipRecommendation[] = [];

  // 用模拟状态按人顺次规划，避免两个角色争抢同一件背包装备
  let simState = state;
  let totalSafePowerDelta = 0;

  // ── Pass 1：全队先跑安全直换（safeSwaps），保证被主角套装保护跳过的装备立即下传给穿白装/低阶装的队友！──
  for (const templateId of orderedIds) {
    const progress = getProgress(simState, templateId);
    const tpl = getTemplate(templateId);
    const heroName =
      templateId === 'hero'
        ? (state.narrative?.heroName?.trim() || tpl?.name || '主角')
        : (tpl?.name ?? templateId);
    const taken = unavailableEquipment(simState, [templateId]);

    for (const slot of EQUIP_SLOTS) {
      const wornId = simState.characterEquip?.[templateId]?.[slot];
      if (wornId && bound.has(wornId)) continue;
      const worn = wornId ? simState.inventory.find((e) => e.id === wornId) : undefined;

      const candidates = simState.inventory.filter(
        (e) =>
          e.slot === slot &&
          e.id !== wornId &&
          !bound.has(e.id) &&
          !claimed.has(e.id) &&
          !taken.has(e.id) &&
          (!candidatesOnly || candidatesOnly.has(e.id)) &&
          canWearEquipment(e, progress.breakthroughTier, progress.level),
      );
      if (!candidates.length) continue;

      const currentCtx = equipmentContextState(simState, templateId);
      const protectedKeys = activeEquipmentBuildKeys(currentCtx, templateId);
      const basePower = characterPower(currentCtx, templateId);
      const dispBefore = displayCharacterPower(simState, templateId);
      const wornRoleScore = worn ? roleWeightedItemBonus(worn, tpl?.role) : 0;

      const wornProtectedReason = worn
        ? worn.ruleId || worn.inheritance
          ? '已穿规则/传承件'
          : worn.effectAffixId
            ? `已穿特技「${getT3Def(worn.effectAffixId)?.name ?? '器纹'}」`
            : worn.favorite
              ? '已收藏保护件'
              : candidatesOnly && worn.enhanceLevel > 0
                ? `已穿 +${worn.enhanceLevel} 强化件`
                : undefined
        : undefined;

      let bestSafe: { item: Equipment; score: number; dispAfter: number } | null = null;

      for (const item of candidates) {
        const candCtx = previewLoadout(
          { ...currentCtx, inventory: [...currentCtx.inventory.filter((x) => x.id !== item.id), item] },
          templateId,
          { [slot]: item.id },
        );
        const candKeys = activeEquipmentBuildKeys(candCtx, templateId);
        const breaksProtected = [...protectedKeys].some((k) => !candKeys.has(k));
        const candPower = characterPower(candCtx, templateId);
        const compositeScore = candPower + roleWeightedItemBonus(item, tpl?.role) * 0.25;
        const baseComposite = basePower + wornRoleScore * 0.25;
        const candFull = previewLoadout(simState, templateId, { [slot]: item.id });
        const dispAfter = displayCharacterPower(candFull, templateId);

        const preservesWornEffect = Boolean(
          worn?.effectAffixId &&
            item.effectAffixId === worn.effectAffixId &&
            !worn.ruleId &&
            !worn.inheritance &&
            !worn.favorite &&
            (!candidatesOnly || worn.enhanceLevel === 0),
        );

        const protectsEnhancedDowngrade = Boolean(
          worn &&
            worn.enhanceLevel >= 3 &&
            RARITY_MULTIPLIER[item.rarity] < RARITY_MULTIPLIER[worn.rarity],
        );

        if (!breaksProtected && !protectsEnhancedDowngrade && (!wornProtectedReason || preservesWornEffect)) {
          const strictlyBetter = !worn
            ? candPower >= basePower
            : compositeScore > baseComposite + 0.5 && candPower >= basePower && dispAfter >= dispBefore;
          if (strictlyBetter) {
            if (!bestSafe || compositeScore > bestSafe.score) {
              bestSafe = { item, score: compositeScore, dispAfter };
            }
          }
        }
      }

      if (bestSafe) {
        const chosen = bestSafe.item;
        claimed.add(chosen.id);
        const sigName = isNamedGear(chosen)
          ? chosen.name
          : chosen.effectAffixId
            ? getT3Def(chosen.effectAffixId)?.name
            : undefined;
        const delta = Math.max(0, bestSafe.dispAfter - dispBefore);
        safeSwaps.push({
          templateId,
          heroName,
          slot,
          slotLabel: tEquipSlot(slot, 'xianxia'),
          item: chosen,
          displayName: equipmentDisplayName(chosen),
          replacedItem: worn,
          replacedDisplayName: worn ? equipmentDisplayName(worn) : undefined,
          displayPowerBefore: dispBefore,
          displayPowerAfter: bestSafe.dispAfter,
          displayPowerDelta: delta,
          statDiffs: computeStatDiffs(chosen, worn),
          activatedSetLabel: detectNewlyActivatedSet(simState, templateId, slot, chosen),
          signatureName: sigName,
          category: 'safe',
        });
        totalSafePowerDelta += delta;
        simState = equipItem(simState, chosen.id, templateId);
      }
    }
  }

  // ── Pass 2：对 Pass 1 后仍闲置的装备，才生成需手动拍板的构筑抉择（且严禁推荐净战力下跌的负收益降级装！）──
  const choiceClaimed = new Set<string>(claimed);
  for (const templateId of orderedIds) {
    const progress = getProgress(simState, templateId);
    const tpl = getTemplate(templateId);
    const heroName =
      templateId === 'hero'
        ? (state.narrative?.heroName?.trim() || tpl?.name || '主角')
        : (tpl?.name ?? templateId);
    const taken = unavailableEquipment(simState, [templateId]);

    for (const slot of EQUIP_SLOTS) {
      const wornId = simState.characterEquip?.[templateId]?.[slot];
      if (wornId && bound.has(wornId)) continue;
      const worn = wornId ? simState.inventory.find((e) => e.id === wornId) : undefined;
      if (!worn) continue;

      const candidates = simState.inventory.filter(
        (e) =>
          e.slot === slot &&
          e.id !== wornId &&
          !bound.has(e.id) &&
          !choiceClaimed.has(e.id) &&
          !taken.has(e.id) &&
          (!candidatesOnly || candidatesOnly.has(e.id)) &&
          canWearEquipment(e, progress.breakthroughTier, progress.level),
      );
      if (!candidates.length) continue;

      const currentCtx = equipmentContextState(simState, templateId);
      const protectedKeys = activeEquipmentBuildKeys(currentCtx, templateId);
      const basePower = characterPower(currentCtx, templateId);
      const dispBefore = displayCharacterPower(simState, templateId);
      const wornRoleScore = roleWeightedItemBonus(worn, tpl?.role);
      const wornProtectedReason = worn.ruleId || worn.inheritance
        ? '已穿规则/传承件'
        : worn.effectAffixId
          ? `已穿特技「${getT3Def(worn.effectAffixId)?.name ?? '器纹'}」`
          : worn.favorite
            ? '已收藏保护件'
            : candidatesOnly && worn.enhanceLevel > 0
              ? `已穿 +${worn.enhanceLevel} 强化件`
              : undefined;

      let bestChoice: { item: Equipment; score: number; dispAfter: number; reason: string } | null = null;
      for (const item of candidates) {
        const candCtx = previewLoadout(
          { ...currentCtx, inventory: [...currentCtx.inventory.filter((x) => x.id !== item.id), item] },
          templateId,
          { [slot]: item.id },
        );
        const candKeys = activeEquipmentBuildKeys(candCtx, templateId);
        const breaksProtected = [...protectedKeys].some((k) => !candKeys.has(k));
        const protectsEnhancedDowngrade = Boolean(
          worn.enhanceLevel >= 3 && RARITY_MULTIPLIER[item.rarity] < RARITY_MULTIPLIER[worn.rarity],
        );
        if (!breaksProtected && !protectsEnhancedDowngrade && !wornProtectedReason) continue;

        const candPower = characterPower(candCtx, templateId);
        const compositeScore = candPower + roleWeightedItemBonus(item, tpl?.role) * 0.25;
        const baseComposite = basePower + wornRoleScore * 0.25;
        const candFull = previewLoadout(simState, templateId, { [slot]: item.id });
        const dispAfter = displayCharacterPower(candFull, templateId);
        const isNotableNew =
          isNamedGear(item) ||
          Boolean(item.effectAffixId) ||
          Boolean(detectNewlyActivatedSet(simState, templateId, slot, item)) ||
          RARITY_MULTIPLIER[item.rarity] > RARITY_MULTIPLIER[worn.rarity];
        const reason =
          wornProtectedReason ??
          (worn.setId ? `会拆开【${getSetDef(worn.setId)?.name ?? '套装'}】效果` : '会替换已生效构筑件');
        // 严禁推荐纯负收益降级装：必须战力严格不跌且综合提升（或高品/命名且战力正增长）
        if ((compositeScore > baseComposite * 1.03 || isNotableNew) && dispAfter > dispBefore) {
          if (!bestChoice || compositeScore > bestChoice.score) {
            bestChoice = { item, score: compositeScore, dispAfter, reason };
          }
        }
      }

      if (bestChoice) {
        const chosen = bestChoice.item;
        choiceClaimed.add(chosen.id);
        const sigName = isNamedGear(chosen)
          ? chosen.name
          : chosen.effectAffixId
            ? getT3Def(chosen.effectAffixId)?.name
            : undefined;
        buildChoices.push({
          templateId,
          heroName,
          slot,
          slotLabel: tEquipSlot(slot, 'xianxia'),
          item: chosen,
          displayName: equipmentDisplayName(chosen),
          replacedItem: worn,
          replacedDisplayName: equipmentDisplayName(worn),
          displayPowerBefore: dispBefore,
          displayPowerAfter: bestChoice.dispAfter,
          displayPowerDelta: bestChoice.dispAfter - dispBefore,
          statDiffs: computeStatDiffs(chosen, worn),
          activatedSetLabel: detectNewlyActivatedSet(simState, templateId, slot, chosen),
          signatureName: sigName,
          tradeoffReason: bestChoice.reason,
          category: 'build_choice',
        });
      }
    }
  }

  safeSwaps.sort((a, b) => {
    const prio = (x: PartyEquipRecommendation) =>
      (x.signatureName ? 5000 : 0) + (x.activatedSetLabel ? 3000 : 0) + x.displayPowerDelta;
    return prio(b) - prio(a);
  });
  buildChoices.sort((a, b) => {
    const prio = (x: PartyEquipRecommendation) =>
      (x.signatureName ? 5000 : 0) + (x.activatedSetLabel ? 3000 : 0) + x.displayPowerDelta;
    return prio(b) - prio(a);
  });

  return { safeSwaps, buildChoices, totalSafePowerDelta };
}

/** 一键执行全队安全换装（严格按规划拓扑顺序多轮固定点迭代，主力退下的次优装自动顺延给队友，杜绝同槽位互换 +0 死循环） */
export function applySafePartyAutoEquip(
  state: PlayerState,
  candidatesOnly?: ReadonlySet<string>,
): { state: PlayerState; changed: number; plan: PartyAutoEquipPlan } {
  const firstPlan = planPartyAutoEquip(state, candidatesOnly);
  if (!firstPlan.safeSwaps.length) return { state, changed: 0, plan: firstPlan };

  const formation = normalizeFormation(state.formation);
  const deployedIds = Object.keys(formation).filter((id) => state.roster?.[id]?.owned);
  const heroRank = new Map<string, number>(
    (deployedIds.length
      ? [...deployedIds].sort((a, b) => (a === 'hero' ? -1 : b === 'hero' ? 1 : (formation[a] ?? 9) - (formation[b] ?? 9)))
      : ['hero']
    ).map((id, i) => [id, i]),
  );
  const slotRank = new Map<EquipSlot, number>(EQUIP_SLOTS.map((s, i) => [s, i]));

  let next = state;
  let totalChanged = 0;
  const seenLoadouts = new Set<string>([JSON.stringify(next.characterEquip ?? {})]);
  // 追踪本轮从主力身上退下的旧装，立即纳入下一轮候选集，确保主角换下的 +5 史诗装同一次点击就顺延披挂给空槽队友！
  const displacedIds = new Set<string>();

  for (let pass = 0; pass < 6; pass += 1) {
    const passCandidates =
      candidatesOnly && displacedIds.size > 0
        ? new Set<string>([...candidatesOnly, ...displacedIds])
        : candidatesOnly;
    const plan = pass === 0 ? firstPlan : planPartyAutoEquip(next, passCandidates);
    if (!plan.safeSwaps.length) break;
    // 严格恢复规划时的角色→槽位执行拓扑，保证主力先换下旧装归还行囊、队友再顺延穿戴！
    const orderedSwaps = [...plan.safeSwaps].sort(
      (a, b) =>
        (heroRank.get(a.templateId) ?? 99) - (heroRank.get(b.templateId) ?? 99) ||
        (slotRank.get(a.slot) ?? 99) - (slotRank.get(b.slot) ?? 99),
    );
    const powerBeforePass = displayPartyPower(next);
    let candidateNext = next;
    let passChanged = 0;
    const passDisplaced: string[] = [];
    for (const swap of orderedSwaps) {
      const before = candidateNext.characterEquip?.[swap.templateId]?.[swap.slot];
      candidateNext = equipItem(candidateNext, swap.item.id, swap.templateId);
      if (candidateNext.characterEquip?.[swap.templateId]?.[swap.slot] === swap.item.id && before !== swap.item.id) {
        passChanged += 1;
        if (before) passDisplaced.push(before);
      }
    }
    if (passChanged === 0) break;
    const sig = JSON.stringify(candidateNext.characterEquip ?? {});
    const powerAfterPass = displayPartyPower(candidateNext);
    // 防循环熔断：若出现已访问配装态或整轮无战力正向收益（且非填补空槽），立即止步不回滚已成局
    if (seenLoadouts.has(sig) || (pass > 0 && powerAfterPass < powerBeforePass)) break;
    for (const id of passDisplaced) displacedIds.add(id);
    seenLoadouts.add(sig);
    next = candidateNext;
    totalChanged += passChanged;
  }
  return { state: next, changed: totalChanged, plan: firstPlan };
}
