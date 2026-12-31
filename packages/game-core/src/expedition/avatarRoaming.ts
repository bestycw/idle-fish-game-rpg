import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { trySpendStamina } from '../stamina/stamina.js';
import { transactItems } from '../items/ledger.js';
import { getSoulAspectDef, normalizeSoulAspects } from '../character/soulAspects.js';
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
  type RogueAvatarEncounter,
} from '../chapter/daoOpen.js';
import { getCultivationMetrics } from '../chapter/progressiveDisclosure.js';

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
  const realmGate = cult.maxTier >= 5 || cult.maxLevel >= 640 || (player.chapterCleared ?? 0) >= 5;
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

  // 真打一场极速缩微战（已征服的秘境由化身轻车熟路巡游，稳健带回 85% 基础收益与走私神物）
  const party = buildPlayerParty(next);
  const battle = createBattle(party, seed, 0, {
    pressure: Number((realm.basePressure * 0.72).toFixed(2)),
    encounterDisplayName: `元婴云游 · ${realm.name}`,
  });
  prepareTwin(next, battle);
  prepareShadows(next, battle);
  const finished = runAutoBattle(battle, seed);
  const winFactor = finished.status === 'won' ? 0.85 : 0.45;
  const ascMult = ascensionLootMultiplier(next);

  const gold = Math.max(20, Math.round(realm.baseGoldPerDepth * realm.depth * 1.15 * winFactor * ascMult));
  const fragments = Math.max(2, Math.round(realm.baseFragmentsPerDepth * realm.depth * winFactor * ascMult));
  const xiuwei = Math.max(14, Math.round((16 + realm.depth * 4) * winFactor * ascMult));
  const seals = Math.max(5, Math.round((8 + realm.depth * 2) * winFactor * ascMult));
  const expPills = finished.status === 'won' ? 2 : 1;

  const odds = computeBlessingPoolOdds({
    depth: realm.depth,
    maxDepth: realm.depth,
    luckTalentLv: open.discoveredSecrets.includes('secret_rogue_avatar') ? 3 : 1,
    shaTier: 1,
  });
  const smuggled = rollTieredBlessings(rng, odds, 2, {});

  // 隐秘⑤：15% 概率化身摸到神物后自立门户叛逃！（不提前告知，纯惊喜突袭！）
  const goesRogue =
    Boolean(opts.forceRogue) || (finished.status === 'won' && rng.next() < 0.15);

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
      daoOpen: { ...normalizeDaoOpen(next.daoOpen), rogueAvatar: rogue },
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
      { itemId: 'exp_pill_1', count: expPills },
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
    message: `✦ 元婴化身（${aspectDef?.shortTitle ?? '本命灵婴'}·${NATAL_ARTIFACT_FORM_MAP.get(offForm)?.shortLabel}）云游【${realm.name}】归来：灵石 +${gold} · 修为 +${xiuwei} · 经验丹 ×${expPills} · 悟道印 +${seals}${blessName ? ` · 顺手携回秘宝残韵【${blessName}】×1！` : '。'}`,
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
  const open = normalizeDaoOpen(player.daoOpen);
  const rogue = open.rogueAvatar;
  if (!rogue) {
    return { ok: false, state: player, message: '当前没有叛逃的元婴化身。' };
  }
  const seed = ((opts.seed ?? (player.seed * 31337 + 991)) >>> 0) || 1;
  const party = buildPlayerParty(player);
  if (!party.length) return { ok: false, state: player, message: '阵上无人。' };

  // 按逆徒所携副器型（剑/鼎/镜/印）与所窃神物真实强化敌方逆徒（绝不错误套给玩家！）
  const formAtkMult = rogue.form === 'sword' ? 1.12 : 0.94;
  const formHpMult = rogue.form === 'cauldron' ? 1.16 : 0.96;
  const formShieldPct = rogue.form === 'seal' || rogue.form === 'cauldron' ? 0.22 : 0.14;
  const formSpdMult = rogue.form === 'mirror' ? 1.14 : 1;
  const formDodgeAdd = rogue.form === 'mirror' ? 0.12 : 0;

  const rogueEnemies: UnitRuntime[] = buildPlayerParty(player)
    .slice(0, Math.min(3, party.length))
    .map((u, idx) => {
      const maxHp = Math.max(80, Math.round(u.maxHp * formHpMult));
      return {
        ...u,
        uid: `rogue_avatar_${idx}_${u.templateId}`,
        name: idx === 0 ? `叛逃元婴·${rogue.aspectName}` : `逆徒影卫·${u.name}`,
        isHero: false,
        atk: Math.max(10, Math.round(u.atk * formAtkMult)),
        maxHp,
        hp: maxHp,
        spd: Math.max(10, Math.round(u.spd * formSpdMult)),
        dodge: Math.min(0.45, u.dodge + (idx === 0 ? formDodgeAdd : 0)),
        shield: Math.floor(maxHp * formShieldPct),
        qi: Math.min(u.maxQi, u.qi + 15),
        t3State: {},
        soulAspect: undefined,
        statuses: [],
      };
    });

  const battle = createBattle(party, seed, 0, {
    encounterDisplayName: `本体擒逆徒 · ${rogue.realmName}`,
  });
  battle.enemy.units = rogueEnemies;
  prepareTwin(player, battle);
  prepareShadows(player, battle);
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
  const treasure = rollHeavenlyTreasure(rng, true);
  let next: PlayerState = {
    ...player,
    seed: player.seed + 1,
    wins: player.wins + 1,
    daoOpen: { ...open, rogueAvatar: undefined, bossKeyBuffReady: false },
  };
  const tx = transactItems(next, {
    gain: [
      { itemId: 'gold', count: rogue.stolenGold },
      { itemId: 'fate_token', count: 80 },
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
    message: `✦ 擒获叛逃元婴！双倍没收灵石 +${rogue.stolenGold} · 悟道印 +${rogue.stolenSeals} · 奇珍【${treasure.name}】· 走私神物【${names}】！${disc.newlyDiscovered ? ' 证得隐藏【斩三尸·婴归本体】（全队终伤永久 +5%）！' : ''}`,
  };
}
