import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { getItemCount } from '../items/ledger.js';
import { getDaoSealBalance } from '../economy/resourceSpine.js';
import { totalTreasureCount } from '../equipment/natalArtifact.js';
import { getIdleDojoView } from '../economy/idleDojo.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { prepareShadows } from '../traits/shadows.js';
import { startExpedition } from './expedition.js';
import {
  HEART_DEMON_REWARDS,
  KARMA_DEMON_THRESHOLD,
  KARMA_PACIFY_DROP,
  KARMA_PACIFY_GOLD,
  KARMA_STOKE_GAIN,
  KARMA_TIERS,
  challengeHeartDemon,
  daoHeartDojoMultiplier,
  daoHeartStatMultiplier,
  getKarmaTier,
  getKarmaView,
  pacifyKarmaHeat,
  settleExpeditionKarma,
  stokeKarmaHeat,
} from './karmaTribulation.js';

describe('天机劫气 × 镜像心魔劫跨局动态风控系统', () => {
  it('四档天机劫势、观星引劫(+25)与静心焚香(-30)双向调控正常', () => {
    assert.equal(KARMA_TIERS.length, 4);
    assert.equal(getKarmaTier(0).id, 'calm');
    assert.equal(getKarmaTier(35).id, 'stirring');
    assert.equal(getKarmaTier(70).id, 'blazing');
    assert.equal(getKarmaTier(95).id, 'tribulation');

    let p = { ...createInitialPlayer(701), gold: 300 };
    const s1 = stokeKarmaHeat(p);
    assert.equal(s1.ok, true);
    assert.equal(getKarmaView(s1.state).state.heat, KARMA_STOKE_GAIN);

    const s2 = stokeKarmaHeat(stokeKarmaHeat(stokeKarmaHeat(s1.state).state).state);
    assert.equal(getKarmaView(s2.state).state.heat, 100);
    assert.equal(getKarmaView(s2.state).demonReady, true);

    const pac = pacifyKarmaHeat(s2.state);
    assert.equal(pac.ok, true);
    assert.equal(pac.state.gold, 300 - KARMA_PACIFY_GOLD);
    assert.equal(getKarmaView(pac.state).state.heat, 100 - KARMA_PACIFY_DROP);
  });

  it('秘境结算按凯旋/深入推高劫气，折戟自动缓落劫气', () => {
    let p = createInitialPlayer(702);
    const cleared = settleExpeditionKarma(p, {
      outcome: 'cleared',
      shaTier: 2,
      infusionCount: 1,
      pushedDeeperCount: 1,
    });
    // 12 + 4 + 4 + 8 = +28
    assert.equal(cleared.delta, 28);
    assert.equal(cleared.heat, 28);

    const defeated = settleExpeditionKarma(cleared.state, {
      outcome: 'defeated',
      shaTier: 0,
      infusionCount: 0,
    });
    assert.equal(defeated.delta, -18);
    assert.equal(defeated.heat, 10);
  });

  it('劫气达到 90 后可 0 体力直面镜像心魔劫；斩魔清空劫气、必掉奇珍、叠永久道心并赋予道心通明', () => {
    let p = createInitialPlayer(703);
    // 配备强力本命法宝 + 自编法阵确保玩家本体显著胜过无自编法阵的镜像心魔
    p = {
      ...p,
      karma: { heat: KARMA_DEMON_THRESHOLD, demonClears: 0, lucidRunsLeft: 0 },
      customLaws: [
        { id: 'l1', cause: 'on_crit', effect: 'strike_spirit', modifier: 'pierce', enabled: true },
        { id: 'l2', cause: 'on_dot_apply', effect: 'detonate_dot', modifier: 'pierce', enabled: true },
      ],
      natalArtifact: {
        name: '诛魔剑',
        ownerId: 'hero',
        level: 24,
        exp: 0,
        unlockedPowers: ['treasure_blood_orb', 'treasure_taiyi_gold'],
        equippedPowers: ['treasure_blood_orb', 'treasure_taiyi_gold'],
      },
    };

    const goldBefore = p.gold;
    const fateBefore = getItemCount(p, 'fate_token');
    const sealsBefore = getDaoSealBalance(p);
    const treasuresBefore = totalTreasureCount(p);

    const res = challengeHeartDemon(p, { seed: 2026 });
    assert.equal(res.ok, true);
    assert.ok(res.battle);
    assert.ok(res.battle!.enemy.units.every((u) => u.name.startsWith('心魔·')));
    assert.equal(res.won, true);

    // 斩魔后劫气归零、永久道心 +1、道心通明 +1、奇珍 +1、五大资源回流
    const view = getKarmaView(res.state);
    assert.equal(view.state.heat, 0);
    assert.equal(view.state.demonClears, 1);
    assert.equal(view.state.lucidRunsLeft, 1);
    assert.equal(totalTreasureCount(res.state), treasuresBefore + 1);
    assert.equal(res.state.gold, goldBefore + HEART_DEMON_REWARDS.gold);
    assert.equal(getItemCount(res.state, 'fate_token'), fateBefore + HEART_DEMON_REWARDS.fateToken);
    assert.equal(getDaoSealBalance(res.state), sealsBefore + HEART_DEMON_REWARDS.daoSeals);

    // 验证永久道心对双界摸鱼台 (+8%/重) 与全队战斗属性 (+2%/重) 的跨系统联动
    assert.equal(daoHeartStatMultiplier(res.state), 1.02);
    assert.equal(daoHeartDojoMultiplier(res.state), 1.08);
    const dojo = getIdleDojoView(res.state);
    assert.equal(dojo.demonClears, 1);
    assert.equal(dojo.daoHeartMultiplier, 1.08);

    const partyBase = buildPlayerParty(createInitialPlayer(703));
    const bNoClear = createBattle(partyBase, 1, 0);
    prepareShadows(createInitialPlayer(703), bNoClear);
    const bWithClear = createBattle(buildPlayerParty(createInitialPlayer(703)), 1, 0);
    prepareShadows({ ...createInitialPlayer(703), karma: { heat: 0, demonClears: 5, lucidRunsLeft: 0 } }, bWithClear);
    assert.ok(bWithClear.player.units[0]!.atk > bNoClear.player.units[0]!.atk);

    // 验证「道心通明」自动带入下一趟秘境行（免费洗签 +1 且消耗 1 局计数）
    const entered = startExpedition(res.state, 'realm_shield_corridor', { mode: 'free_explore', seed: 99 });
    assert.equal(entered.ok, true);
    assert.equal(entered.state.expeditionRun?.lucidActive, true);
    assert.equal(entered.state.expeditionRun?.rerollsLeft, 1);
    assert.equal(getKarmaView(entered.state).state.lucidRunsLeft, 0);
  });
});
