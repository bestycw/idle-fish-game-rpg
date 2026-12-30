import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { quickIdleDojo } from '../economy/idleDojo.js';
import { awakenNatalArtifact, getTreasureCount, useHeavenlyTreasure } from '../equipment/natalArtifact.js';
import { getDaoSealBalance } from '../economy/resourceSpine.js';
import { getItemCount } from '../items/ledger.js';
import { mountSoulAspect, unlockSoulAspect } from '../character/soulAspects.js';
import { tryCultivateNode } from '../character/growth.js';
import { levelUpWithExpPills } from '../reward/expPills.js';
import {
  NOVICE_GUIDE_STEPS,
  claimNoviceGuideStep,
  getGameProgression,
  getNoviceGuideView,
} from './progressiveDisclosure.js';

describe('四幕纯净揭幕 × 八步先战后养「仙途引路」引擎', () => {
  it('按先战后养顺序推进 Act 1 → 2 → 3 → 4 与 8 步闭环，全领后自动功成身退', () => {
    let p = createInitialPlayer(808);
    // Act 1 初始状态：只有 仙途/秘境/道友，洞府与道藏纯净隐藏
    const prog1 = getGameProgression(p);
    assert.equal(prog1.act, 1);
    assert.equal(prog1.tabs.workshop, false);
    assert.equal(prog1.tabs.codex, false);
    assert.equal(prog1.features.karmaTribulation, false);

    const v0 = getNoviceGuideView(p);
    assert.equal(v0.totalCount, 8);
    assert.equal(v0.claimedCount, 0);
    assert.equal(v0.currentStep?.id, 'guide_4_expedition');
    assert.equal(v0.currentStep?.ready, false);

    // 第1步：初试锋芒（首战推进 → 揭幕第二幕洞府！）
    p = { ...p, wins: 1 };
    assert.equal(getGameProgression(p).act, 2);
    assert.equal(getGameProgression(p).tabs.workshop, true);
    assert.equal(getGameProgression(p).tabs.codex, false);
    const sealsBefore = getDaoSealBalance(p);
    const c1 = claimNoviceGuideStep(p, 'guide_4_expedition');
    assert.equal(c1.ok, true);
    assert.equal(getDaoSealBalance(c1.state), sealsBefore + 12);
    p = c1.state;
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_3_grow');

    // 第2步：厉兵秣马（刚领了修为与经验丹，既可修炼也可吃丹升级）
    const cultRes = tryCultivateNode(p, 'hero');
    assert.equal(cultRes.ok, true);
    const pillRes = levelUpWithExpPills(p, 'hero', 1);
    assert.equal(pillRes.ok, true);
    p = cultRes.state;
    const c2 = claimNoviceGuideStep(p, 'guide_3_grow');
    assert.equal(c2.ok, true);
    p = c2.state;
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_2_artifact');

    // 第3步：铸就本命法宝（第二幕洞府）
    p = awakenNatalArtifact(p, 'hero', '青锋').state;
    const c3 = claimNoviceGuideStep(p, 'guide_2_artifact');
    assert.equal(c3.ok, true);
    assert.ok(getItemCount(c3.state, 'fate_token') >= 120);
    p = c3.state;
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_1_dojo');

    // 第4步：双界吐纳（开启摸鱼道场 → 揭幕第三幕《道藏》·法相·破劫！）
    p = quickIdleDojo(p, Date.UTC(2026, 4, 10)).state;
    assert.equal(getGameProgression(p).act, 3);
    assert.equal(getGameProgression(p).tabs.codex, true);
    assert.equal(getGameProgression(p).features.ascension, true);
    assert.equal(getGameProgression(p).features.soulAspects, true);
    assert.equal(getGameProgression(p).features.karmaTribulation, false);
    const c4 = claimNoviceGuideStep(p, 'guide_1_dojo');
    assert.equal(c4.ok, true);
    p = c4.state;

    // 第5步：编织因果法阵
    p = {
      ...p,
      customLaws: [{ id: 'l1', cause: 'on_crit', effect: 'strike_spirit', modifier: 'none', enabled: true }],
    };
    const c5 = claimNoviceGuideStep(p, 'guide_5_causal');
    assert.equal(c5.ok, true);
    p = c5.state;

    // 第6步：名宿法相附体
    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_libai').state;
    const c6 = claimNoviceGuideStep(p, 'guide_6_aspect');
    assert.equal(c6.ok, true);
    p = c6.state;

    // 第7步：破劫飞升（渡过第 1 重 → 揭幕第四幕终局 + 赠血煞魔珠！）
    p = { ...p, chapterCleared: 1 };
    assert.equal(getGameProgression(p).act, 4);
    assert.equal(getGameProgression(p).features.karmaTribulation, true);
    assert.equal(getGameProgression(p).features.dungeonsTower, true);
    assert.equal(getGameProgression(p).features.twinForge, true);
    const c7 = claimNoviceGuideStep(p, 'guide_7_ascension');
    assert.equal(c7.ok, true);
    assert.equal(getTreasureCount(c7.state, 'treasure_blood_orb'), 1);
    p = c7.state;

    // 第8步：用血煞魔珠祭炼本命法宝
    p = useHeavenlyTreasure(p, 'treasure_blood_orb', 'infuse_artifact').state;
    const c8 = claimNoviceGuideStep(p, 'guide_8_treasure');
    assert.equal(c8.ok, true);
    p = c8.state;

    const finalView = getNoviceGuideView(p);
    assert.equal(finalView.claimedCount, NOVICE_GUIDE_STEPS.length);
    assert.equal(finalView.completedAll, true);
    assert.equal(finalView.currentStep, null);
  });

  it('老档兼容：已有破劫记录的存档直接处于第四幕全开放，绝不倒退锁回', () => {
    const veteran = { ...createInitialPlayer(777), chapterCleared: 2 };
    const prog = getGameProgression(veteran);
    assert.equal(prog.act, 4);
    assert.equal(prog.tabs.workshop, true);
    assert.equal(prog.tabs.codex, true);
    assert.equal(prog.features.karmaTribulation, true);
    assert.equal(prog.features.dungeonsTower, true);
  });
});
