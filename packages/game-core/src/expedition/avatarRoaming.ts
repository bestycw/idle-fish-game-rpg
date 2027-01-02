import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { trySpendStamina } from '../stamina/stamina.js';
import { transactItems } from '../items/ledger.js';
import { getMountedSoulAspectRuntime, getSoulAspectDef, normalizeSoulAspects } from '../character/soulAspects.js';
import {
  grantHeavenlyTreasure,
  NATAL_ARTIFACT_FORM_MAP,
  normalizeNatalArtifact,
  rollHeavenlyTreasure,
  type NatalArtifactForm,
} from '../equipment/natalArtifact.js';
import { prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';
import {
  EXPEDITION_BLESSING_MAP,
  rollTieredBlessings,
  computeBlessingPoolOdds,
} from './blessings.js';
import {
  ascensionLootMultiplier,
  getExpeditionRealm,
  normalizeExpeditionMeta,
  type ExpeditionRealmId,
} from './realms.js';
import {
  addSmuggledBlessing,
  grantSecretDiscovery,
  normalizeDaoOpen,
  preserveLegacyDaoOpen,
  type RogueAvatarEncounter,
} from '../chapter/daoOpen.js';
import { getCultivationMetrics } from '../chapter/progressiveDisclosure.js';
import { realmStartLevel } from '../character/realmLadder.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 元婴出窍 · 身外化身云游走私 × 15% 逆徒叛逃（隐秘⑤）
 * - 盘活 67 尊闲置名宿法相 + 本命副器型 + 24 条肉鸽秘宝
 * - 不仅 10 体力秒结 85% 满额基础战利品护肝，更能「走私」1 枚肉鸽神物残韵带进局外破劫/心魔战！
 * - 15% 刺激彩蛋：化身自立门户叛逃 → 0 体力打赢自己配的怪胎化身，双倍没收神物并证【斩三尸】！
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const AVATAR_ROAM_STAMINA = 10;

export function canDispatchAvatar(player: PlayerState, realmId: ExpeditionRealmId): boolean {
  const cult = getCultivationMetrics(player);
  const realmGate = cult.maxTier >= 5 || cult.maxLevel >= realmStartLevel(5) || (player.chapterCleared ?? 0) >= 5;
  if (!realmGate) return false;
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const realmCleared = meta.highestClearedTierByRealm[realmId] != null;
  return realmCleared || (player.chapterCleared ?? 0) >= 5;
}

export function listIdleAspectsForAvatar(player: PlayerState): { id: string; name: string }[] {
  const aspects = normalizeSoulAspects(player);
  const mounted = new Set(Object.values(aspects.mounted));
  return Object.keys(aspects.owned)
    .filter((id) => !mounted.has(id))
    .map((id) => ({ id, name: getSoulAspectDef(id)?.shortTitle ?? id }))
    .slice(0, 12);
}

export interface AvatarRoamResult {
  ok: boolean;
  state: PlayerState;
  message: string;
  rogueTriggered?: boolean;
  smuggledBlessingId?: string;
}

export function dispatchAvatarRoam(
  player: PlayerState,
  opts: {
    realmId: ExpeditionRealmId;
    aspectId?: string;
    form?: NatalArtifactForm;
    seed?: number;
    forceRogue?: boolean;
  },
): AvatarRoamResult {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '请先结束当前战斗。' };
  }
  const open = normalizeDaoOpen(player.daoOpen);
  if (open.rogueAvatar) {
    return { ok: false, state: player, message: '你的叛逃元婴仍在逍遥法外！请先 0 体力【擒拿逆徒】。' };
  }
  const realm = getExpeditionRealm(opts.realmId);
  if (!realm) return { ok: false, state: player, message: '未知秘境。' };
  if (!canDispatchAvatar(player, opts.realmId)) {
    return { ok: false, state: player, message: '需突破【元婴境】（或渡过五重天劫）并通关该卷秘境，方可遣元婴出窍！' };
  }

  const spend = trySpendStamina(player, AVATAR_ROAM_STAMINA);
  if (!spend.ok) return { ok: false, state: spend.state, message: spend.message };
  let next = spend.state;

  const seed = ((opts.seed ?? (next.seed * 1664525 + next.wins * 1013904223 + 17)) >>> 0) || 1;
  const rng = createRng(seed);
  const art = normalizeNatalArtifact(next.natalArtifact);
  const offForm: NatalArtifactForm =
    opts.form && NATAL_ARTIFACT_FORM_MAP.has(opts.form)
      ? opts.form
      : art?.form === 'sword'
        ? 'mirror'
        : 'sword';
  const resolvedAspectId = opts.aspectId ?? normalizeSoulAspects(next).mounted.hero;
  const aspectDef = resolvedAspectId ? getSoulAspectDef(resolvedAspectId) : undefined;

  // 将所选法相与副器型真实注入元婴化身战斗与收益演算（换法相/换器型同种子也会产生真实策略分化！）
  const aspectSeedSalt = aspectDef
    ? [...aspectDef.id].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7)
    : 0;
  const formSeedSalt = offForm === 'sword' ? 11 : offForm === 'cauldron' ? 23 : offForm === 'mirror' ? 37 : 53;
  const effectiveSeed = ((seed ^ aspectSeedSalt ^ (formSeedSalt * 997)) >>> 0) || 1;
  const roamRng = createRng(effectiveSeed);
  const aspectBonusGold = aspectDef?.rarity === 'legendary' ? 1.16 : aspectDef ? 1.08 : 1.0;
  const formLootBonus =
    offForm === 'cauldron'
      ? { gold: 1.0, fragments: 1.25, seals: 1.0, extraPill: 1 }
      : offForm === 'mirror'
        ? { gold: 1.0, fragments: 1.0, seals: 1.28, extraPill: 0 }
        : offForm === 'seal'
          ? { gold: 1.22, fragments: 1.0, seals: 1.08, extraPill: 0 }
          : { gold: 1.08, fragments: 1.12, seals: 1.12, extraPill: 0 };

  const roamPlayer: PlayerState = aspectDef
    ? {
        ...next,
        soulAspects: {
          ...normalizeSoulAspects(next),
          mounted: { ...normalizeSoulAspects(next).mounted, hero: aspectDef.id },
        },
      }
    : next;
  const party = buildPlayerParty(roamPlayer).map((u) => {
    const baseQi = Math.min(u.maxQi, 20 + (u.startQiBonus ?? 0));
    if (!u.isHero) return { ...u, qi: baseQi };
    return {
      ...u,
      qi: baseQi,
      atk: Math.round(u.atk * (offForm === 'sword' ? 1.12 : 1)),
      maxHp: Math.round(u.maxHp * (offForm === 'cauldron' ? 1.14 : 1)),
      hp: Math.round(u.hp * (offForm === 'cauldron' ? 1.14 : 1)),
      spd: Math.round(u.spd * (offForm === 'mirror' ? 1.1 : 1)),
      shield: u.shield + (offForm === 'seal' ? Math.floor(u.maxHp * 0.16) : 0),
    };
  });
  const battle = createBattle(party, effectiveSeed, 0, {
    pressure: Number((realm.basePressure * 0.72).toFixed(2)),
    encounterDisplayName: `元婴云游 · ${realm.name}`,
    preservePlayerVitals: true,
  });
  prepareTwin(roamPlayer, battle);
  prepareShadows(roamPlayer, battle);
  const finished = runAutoBattle(battle, effectiveSeed);
  const winFactor = finished.status === 'won' ? 0.85 : 0.45;
  const ascMult = ascensionLootMultiplier(next);

  const gold = Math.max(
    20,
    Math.round(realm.baseGoldPerDepth * realm.depth * 1.15 * winFactor * ascMult * aspectBonusGold * formLootBonus.gold),
  );
  const fragments = Math.max(
    2,
    Math.round(realm.baseFragmentsPerDepth * realm.depth * winFactor * ascMult * formLootBonus.fragments),
  );
  const xiuwei = Math.max(14, Math.round((16 + realm.depth * 4) * winFactor * ascMult * aspectBonusGold));
  const seals = Math.max(5, Math.round((8 + realm.depth * 2) * winFactor * ascMult * formLootBonus.seals));
  const expPills = (finished.status === 'won' ? 2 : 1) + (finished.status === 'won' ? formLootBonus.extraPill : 0);

  const odds = computeBlessingPoolOdds({
    depth: realm.depth,
    maxDepth: realm.depth,
    luckTalentLv: open.discoveredSecrets.includes('secret_rogue_avatar') ? 3 : 1,
    shaTier: 1,
  });
  const formFocusTag =
    offForm === 'sword'
      ? '爆发'
      : offForm === 'cauldron'
        ? '续航'
        : offForm === 'mirror'
          ? '暗影'
          : '破盾';
  const smuggled = rollTieredBlessings(roamRng, odds, 2, {}, { focusTag: formFocusTag });

  // 隐秘⑤：15% 概率化身摸到神物后自立门户叛逃！（不提前告知，纯惊喜突袭！）
  const goesRogue =
    Boolean(opts.forceRogue) || (finished.status === 'won' && roamRng.next() < 0.15);

  if (goesRogue && smuggled.length > 0) {
    const rogue: RogueAvatarEncounter = {
      id: `rogue_${seed}`,
      realmId: realm.id,
      realmName: realm.name,
      aspectId: aspectDef?.id,
      aspectName: aspectDef?.shortTitle ?? '无相元婴',
      form: offForm,
      stolenBlessings: smuggled.slice(0, 2),
      stolenGold: gold * 2,
      stolenSeals: seals * 2,
      tauntLine: `「道友，此番【${realm.name}】鸿蒙神物与我更有缘——本体且在工位慢慢搬砖吧！」`,
    };
    next = {
      ...next,
      seed: next.seed + 1,
      daoOpen: { ...preserveLegacyDaoOpen(next), rogueAvatar: rogue },
    };
    return {
      ok: true,
      rogueTriggered: true,
      state: next,
      message: `⚡ 飞剑急报！你的元婴化身携【${NATAL_ARTIFACT_FORM_MAP.get(offForm)?.name}】与 2 枚肉鸽神物自立门户叛逃了！请立刻 0 体力【本体擒逆徒】双倍没收！`,
    };
  }

  const tx = transactItems(next, {
    gain: [
      { itemId: 'gold', count: gold },
      { itemId: 'equipment_fragments', count: fragments },
      { itemId: 'xiuwei', count: xiuwei },
      { itemId: 'exp_pill_2', count: expPills },
    ],
  });
  if (tx.ok) next = tx.state;
  const prevMeta = normalizeExpeditionMeta(next.expeditionMeta);
  next = {
    ...next,
    seed: next.seed + 1,
    expeditionMeta: { ...prevMeta, seals: prevMeta.seals + seals },
  };
  const smuggledId = finished.status === 'won' ? smuggled[0] : undefined;
  if (smuggledId) {
    next = addSmuggledBlessing(next, smuggledId);
  }
  const blessName = smuggledId ? EXPEDITION_BLESSING_MAP.get(smuggledId)?.name : undefined;

  return {
    ok: true,
    state: next,
    smuggledBlessingId: smuggledId,
    message: `✦ 元婴化身（${aspectDef?.shortTitle ?? '本命灵婴'}·${NATAL_ARTIFACT_FORM_MAP.get(offForm)?.shortLabel}）云游【${realm.name}】归来：灵石 +${gold} · 修为 +${xiuwei} · 中培元丹 ×${expPills} · 悟道印 +${seals}${blessName ? ` · 顺手携回秘宝残韵【${blessName}】×1！` : '。'}`,
  };
}

/** 0 体力「本体擒逆徒」：打赢自己刚才配出来的叛逃元婴，双倍没收神物并证得隐藏【斩三尸】！ */
export function fightRogueAvatar(
  player: PlayerState,
  opts: { seed?: number } = {},
): { ok: boolean; won?: boolean; state: PlayerState; battle?: BattleState; message: string } {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '请先结束当前战斗再擒逆徒。' };
  }
  const open = preserveLegacyDaoOpen(player);
  const rogue = open.rogueAvatar;
  if (!rogue) {
    return { ok: false, state: player, message: '当前没有叛逃的元婴化身。' };
  }
  const seed = ((opts.seed ?? (player.seed * 31337 + 991)) >>> 0) || 1;
  const party = buildPlayerParty(player);
  if (!party.length) return { ok: false, state: player, message: '阵上无人。' };

  // 按逆徒所携副器型（剑/鼎/镜/印）、真实挂载法相与所窃秘宝数量真实强化敌方逆徒！
  const stolenMult = 1 + rogue.stolenBlessings.length * 0.08;
  const formAtkMult = (rogue.form === 'sword' ? 1.06 : 0.9) * stolenMult;
  const formHpMult = (rogue.form === 'cauldron' ? 1.25 : 1.12) * stolenMult;
  const formShieldPct = rogue.form === 'seal' || rogue.form === 'cauldron' ? 0.16 : 0.1;
  const formSpdMult = rogue.form === 'mirror' ? 1.08 : 1;
  const formDodgeAdd = rogue.form === 'mirror' ? 0.06 : 0;

  const roguePlayerForAspect: PlayerState = rogue.aspectId
    ? {
        ...player,
        soulAspects: {
          ...normalizeSoulAspects(player),
          mounted: { ...normalizeSoulAspects(player).mounted, hero: rogue.aspectId },
        },
      }
    : player;
  const rogueAspectRuntime = rogue.aspectId ? getMountedSoulAspectRuntime(roguePlayerForAspect, 'hero') : undefined;

  const rogueCount = Math.min(3, Math.max(1, party.length - 1));
  const rogueEnemies: UnitRuntime[] = buildPlayerParty(roguePlayerForAspect)
    .slice(0, rogueCount)
    .map((u, idx) => {
      const maxHp = Math.max(90, Math.round(u.maxHp * formHpMult));
      return {
        ...u,
        uid: `rogue_avatar_${idx}_${u.templateId}`,
        name: idx === 0 ? `叛逃元婴·${rogue.aspectName}` : `逆徒影卫·${u.name}`,
        isHero: false,
        rank: idx === 0 ? 'boss' : 'elite',
        atk: Math.max(10, Math.round(u.atk * formAtkMult)),
        maxHp,
        hp: maxHp,
        spd: Math.max(10, Math.round(u.spd * formSpdMult)),
        dodge: Math.min(0.45, u.dodge + (idx === 0 ? formDodgeAdd : 0)),
        shield: Math.floor(maxHp * formShieldPct),
        qi: Math.min(u.maxQi, 20),
        t3State: {},
        soulAspect: idx === 0 ? rogueAspectRuntime : u.soulAspect,
        statuses: [],
      };
    });

  // 直接在 createBattle 中注入逆徒敌阵，杜绝先跑 0 号遭遇再覆盖导致「关丁弓」吃减益！
  const battle = createBattle(party, seed, 0, {
    encounterDisplayName: `本体擒逆徒 · ${rogue.realmName}`,
    customEnemies: rogueEnemies,
  });
  prepareTwin(player, battle);
  prepareShadows(player, battle);
  battle.initialUnitsSnapshot = {
    player: battle.player.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
    enemy: battle.enemy.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
  };
  battle.log.push(
    `⚡ ${rogue.tauntLine}（逆徒御使【${NATAL_ARTIFACT_FORM_MAP.get(rogue.form)?.name ?? rogue.form}】· 携 ${rogue.stolenBlessings.length} 枚秘宝！）`,
  );

  const finished = runAutoBattle(battle, seed);
  if (finished.status !== 'won') {
    const nextOpen = open.bossKeyBuffReady ? { ...open, bossKeyBuffReady: false } : open;
    return {
      ok: true,
      won: false,
      state: { ...player, seed: player.seed + 1, daoOpen: nextOpen },
      battle: finished,
      message: '叛逃元婴颇为刁滑，暂未擒获（0体力可随时调整阵容/本命器型再战）！',
    };
  }

  const rng = createRng(seed ^ 0x517cc1b7);
  const treasure = rollHeavenlyTreasure(rng, { minTier: 2, maxTier: 3, preferLegendary: true });
  let next: PlayerState = {
    ...player,
    seed: player.seed + 1,
    wins: player.wins + 1,
    daoOpen: { ...open, rogueAvatar: undefined, bossKeyBuffReady: false },
  };
  const tx = transactItems(next, {
    gain: [
      { itemId: 'gold', count: rogue.stolenGold },
      { itemId: 'ticket', count: 1 },
    ],
  });
  if (tx.ok) next = tx.state;
  const meta = normalizeExpeditionMeta(next.expeditionMeta);
  next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + rogue.stolenSeals } };
  next = grantHeavenlyTreasure(next, treasure.id, 1);
  for (const bid of rogue.stolenBlessings) {
    next = addSmuggledBlessing(next, bid);
  }
  const disc = grantSecretDiscovery(next, 'secret_rogue_avatar');
  next = disc.state;

  const names = rogue.stolenBlessings
    .map((id) => EXPEDITION_BLESSING_MAP.get(id)?.name ?? id)
    .join('、');
  return {
    ok: true,
    won: true,
    state: next,
    battle: finished,
    message: `✦ 擒获叛逃元婴！双倍没收灵石 +${rogue.stolenGold} · 悟道印 +${rogue.stolenSeals} · 奇珍【${treasure.name}】· 走私神物【${names}】！${disc.newlyDiscovered ? ' 证得隐藏【斩三尸·婴归本体】（全队基础攻血永久 +5%）！' : ''}`,
  };
}
