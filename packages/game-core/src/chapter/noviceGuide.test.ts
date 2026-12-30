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
  getNoviceGuideView,
} from './progressiveDisclosure.js';

describe('八步「仙途引路」新手主线指引引擎', () => {
  it('按顺序追踪 8 步开荒闭环、发放阶梯奖励（第7步赠血煞魔珠）、全部领完自动功成身退', () => {
    let p = createInitialPlayer(808);
    const v0 = getNoviceGuideView(p);
    assert.equal(v0.totalCount, 8);
    assert.equal(v0.claimedCount, 0);
    assert.equal(v0.completedAll, false);
    assert.equal(v0.currentStep?.id, 'guide_1_dojo');
    assert.equal(v0.currentStep?.ready, false);

    // 第1步：摸鱼吐纳
    p = quickIdleDojo(p, Date.UTC(2026, 4, 10)).state;
    assert.equal(getNoviceGuideView(p).currentStep?.ready, true);
    const c1 = claimNoviceGuideStep(p, 'guide_1_dojo');
    assert.equal(c1.ok, true);
    p = c1.state;
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_2_artifact');

    // 第2步：铸就本命法宝
    p = awakenNatalArtifact(p, 'hero', '新手剑').state;
    const c2 = claimNoviceGuideStep(p, 'guide_2_artifact');
    assert.equal(c2.ok, true);
    p = c2.state;

    // 第3步：道友升级
    p = {
      ...p,
      roster: { ...p.roster, hero: { ...p.roster.hero!, level: 3 } },
    };
    const c3 = claimNoviceGuideStep(p, 'guide_3_grow');
    assert.equal(c3.ok, true);
    assert.ok(getItemCount(c3.state, 'fate_token') >= 120);
    p = c3.state;

    // 第4步：初探秘境
    p = { ...p, wins: 1 };
    const sealsBefore = getDaoSealBalance(p);
    const c4 = claimNoviceGuideStep(p, 'guide_4_expedition');
    assert.equal(c4.ok, true);
    assert.equal(getDaoSealBalance(c4.state), sealsBefore + 12);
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

    // 第7步：破劫飞升（赠血煞魔珠 ×1 + 悟道印 +15！）
    p = { ...p, chapterCleared: 1 };
    const c7 = claimNoviceGuideStep(p, 'guide_7_ascension');
    assert.equal(c7.ok, true);
    assert.equal(getTreasureCount(c7.state, 'treasure_blood_orb'), 1);
    p = c7.state;

    // 第8步：用刚送的血煞魔珠祭炼本命法宝！
    p = useHeavenlyTreasure(p, 'treasure_blood_orb', 'infuse_artifact').state;
    const c8 = claimNoviceGuideStep(p, 'guide_8_treasure');
    assert.equal(c8.ok, true);
    p = c8.state;

    const finalView = getNoviceGuideView(p);
    assert.equal(finalView.claimedCount, NOVICE_GUIDE_STEPS.length);
    assert.equal(finalView.completedAll, true);
    assert.equal(finalView.currentStep, null);
  });

  it('零经验开荒号完成第 1、2 步后，既可用修为修炼 1 层、也可用赠送经验丹升 1 级直接完成第 3 步', () => {
    let base = createInitialPlayer(909);
    base = quickIdleDojo(base, Date.UTC(2026, 4, 11)).state;
    base = claimNoviceGuideStep(base, 'guide_1_dojo').state;
    base = awakenNatalArtifact(base, 'hero', '青锋').state;
    base = claimNoviceGuideStep(base, 'guide_2_artifact').state;

    assert.equal(getNoviceGuideView(base).currentStep?.id, 'guide_3_grow');
    assert.equal(getNoviceGuideView(base).currentStep?.ready, false);

    // 路径 A：用第 1 步送的修为直接点修炼 1 层
    const cultRes = tryCultivateNode(base, 'hero');
    assert.equal(cultRes.ok, true);
    assert.equal(getNoviceGuideView(cultRes.state).currentStep?.id, 'guide_3_grow');
    assert.equal(getNoviceGuideView(cultRes.state).currentStep?.ready, true);

    // 路径 B：用第 1 步送的经验丹直接升 1 级
    const pillRes = levelUpWithExpPills(base, 'hero', 1);
    assert.equal(pillRes.ok, true);
    if (pillRes.ok) {
      assert.equal(getNoviceGuideView(pillRes.state).currentStep?.id, 'guide_3_grow');
      assert.equal(getNoviceGuideView(pillRes.state).currentStep?.ready, true);
    }
  });
});
