import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { quickIdleDojo } from '../economy/idleDojo.js';
import { awakenNatalArtifact, getTreasureCount, useHeavenlyTreasure } from '../equipment/natalArtifact.js';
import { getDaoSealBalance } from '../economy/resourceSpine.js';
import { getItemCount } from '../items/ledger.js';
import { mountSoulAspect, unlockSoulAspect } from '../character/soulAspects.js';
import { getProgress, tryCultivateNode } from '../character/growth.js';
import { levelUpWithExpPills } from '../reward/expPills.js';
import { chooseDaoBranch } from './daoOpen.js';
import { pullCoreBodies } from '../gacha/soulRecruit.js';
import {
  NOVICE_GUIDE_STEPS,
  claimNoviceGuideStep,
  getGameProgression,
  getNoviceGuideView,
} from './progressiveDisclosure.js';

describe('炼气定锚 × 破境四枝择道 × 八步仙途引路引擎', () => {
  it('按先战后养 + 破境自由择道推进 Act 1 → 2 → 3 → 4，老档零倒退且 8 步闭环全通', () => {
    let p = createInitialPlayer(808);
    // Act 1 初始状态：只有 仙途/秘境/道友，洞府与道藏纯净隐藏
    const prog1 = getGameProgression(p);
    assert.equal(prog1.act, 1);
    assert.equal(prog1.tabs.workshop, false);
    assert.equal(prog1.tabs.codex, false);
    assert.equal(prog1.features.karmaTribulation, false);
    assert.deepEqual(prog1.unlockedRealmIds, ['realm_shield_corridor']);

    const v0 = getNoviceGuideView(p);
    assert.equal(v0.totalCount, 9);
    assert.equal(v0.claimedCount, 0);
    assert.equal(v0.currentStep?.id, 'guide_4_expedition');
    assert.equal(v0.currentStep?.ready, false);

    // 第1步：初试锋芒（首战推进 → 揭幕 Stage 1 洞府：摸鱼道场 + 装备强化 + 核心寻访，但法宝/坊市/破劫仍待炼气6层/Lv.5！）
    p = { ...p, wins: 1 };
    const prog2 = getGameProgression(p);
    assert.equal(prog2.act, 2);
    assert.equal(prog2.tabs.workshop, true);
    assert.equal(prog2.tabs.codex, false);
    assert.equal(prog2.features.idleDojo, true);
    assert.equal(prog2.features.gearEnhance, true);
    assert.equal(prog2.features.gearForge, false);
    assert.equal(prog2.features.gacha, true);
    assert.equal(prog2.features.gachaAspect, false);
    assert.equal(prog2.features.natalArtifact, false);
    assert.equal(prog2.features.caveMarket, false);
    assert.equal(prog2.features.ascension, false);
    assert.equal(prog2.features.karmaTribulation, false);

    const goldBefore = p.gold;
    const c1 = claimNoviceGuideStep(p, 'guide_4_expedition');
    assert.equal(c1.ok, true);
    assert.equal(c1.state.gold, goldBefore + 120);
    assert.equal(getDaoSealBalance(c1.state), 0, 'Band 1 严禁提前产出无槽位悟道印');
    p = c1.state;
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_3_grow');

    // 第2步：厉兵秣马（领赏直接赠 1 张寻访帖，衔接到第 3 步广邀名宿！）
    const cultRes = tryCultivateNode(p, 'hero');
    assert.equal(cultRes.ok, true);
    const pillRes = levelUpWithExpPills(p, 'hero', 1);
    assert.equal(pillRes.ok, true);
    // 验证纯服丹升级也能完成第 2 步「厉兵秣马」（ISS-039）
    assert.equal(claimNoviceGuideStep(pillRes.state, 'guide_3_grow').ok, true);
    p = cultRes.state;
    assert.equal(claimNoviceGuideStep(p, 'guide_3_grow').ok, true);
    p = claimNoviceGuideStep(p, 'guide_3_grow').state;
    assert.ok(getItemCount(p, 'ticket') >= 1, 'Step 2 should grant 1 ticket for first gacha');

    // 第3步：广邀名宿（直达寻访招揽第 3 位新名宿，前几抽必出未拥有角色）
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_gacha_recruit');
    const firstPull = pullCoreBodies(p, 1, 'ticket');
    assert.equal(firstPull.ok, true, firstPull.message);
    assert.equal(firstPull.items[0]?.kind, 'new', 'early pull while roster < 5 must guarantee new companion');
    p = firstPull.state;
    p = claimNoviceGuideStep(p, 'guide_gacha_recruit').state;

    // 第4步：双界吐纳（Stage 1 已开放摸鱼道场，先开启灵脉稳涨修为，仍不暴开后续系统！）
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_1_dojo');
    p = quickIdleDojo(p, Date.UTC(2026, 4, 10)).state;
    assert.equal(getGameProgression(p).act, 2);
    assert.equal(getGameProgression(p).tabs.codex, false);
    p = claimNoviceGuideStep(p, 'guide_1_dojo').state;

    // 第5步：服丹升至 Lv.20 并吐纳冲破炼气 4 重，解封 Band 2（初阶坊市货栈 + 破劫飞升），暂不提前堆砌本命法宝！
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_7_ascension');
    p = {
      ...p,
      currencies: { ...p.currencies, xiuwei: (p.currencies.xiuwei ?? 0) + 500 },
      materials: { ...(p.materials ?? {}), exp_pill_2: 40 },
    };
    const lv20 = levelUpWithExpPills(p, 'hero', 20);
    assert.equal(lv20.ok, true, lv20.message);
    p = lv20.state;
    assert.ok(getProgress(p, 'hero').level >= 20);
    // 依次周天吐纳冲破 炼气二/三/四重
    for (let i = 0; i < 3; i += 1) {
      const n = tryCultivateNode(p, 'hero');
      assert.equal(n.ok, true, n.message);
      if (n.ok) p = n.state;
    }
    assert.equal(getProgress(p, 'hero').cultivationNodes, 4);
    const progBand2 = getGameProgression(p);
    assert.equal(progBand2.features.caveMarket, true);
    assert.equal(progBand2.features.ascension, true);
    assert.equal(progBand2.features.natalArtifact, false, 'Band 2 暂不提前开本命法宝，留给渡第一劫');
    assert.equal(progBand2.features.gearForge, false);
    assert.equal(getNoviceGuideView(p).currentStep?.target, 'trials:ascension');

    // 渡过第一劫（仍在炼气期）严守 Band 2：启封卷二油火丹窟并拿实战重赏，绝不提前 27 级引爆筑基终局模块！
    p = { ...p, chapterCleared: 1 };
    assert.equal(getGameProgression(p).act, 2, '炼气期渡第一劫严守 Act 2');
    assert.equal(getGameProgression(p).features.natalArtifact, false, '炼气期渡第一劫不得提前解锁本命法宝');
    assert.equal(getGameProgression(p).availableBranchPoints, 0, '炼气期渡第一劫不得提前发放天道道果');
    assert.ok(getGameProgression(p).unlockedRealmIds.includes('realm_oil_cavern'), '渡第一劫应启封卷二油火丹窟');
    const c5 = claimNoviceGuideStep(p, 'guide_7_ascension');
    assert.equal(c5.ok, true);
    assert.equal(getTreasureCount(c5.state, 'treasure_taiyi_gold'), 0, '炼气期第一劫不得早产初阶地珍');
    p = c5.state;

    // 破入筑基境（Lv.40 · breakthroughTier=1）→ 正式迈入 Band 3 / Act 3：启封本命法宝、天道四枝星盘与首枚道果！
    p = {
      ...p,
      roster: {
        ...p.roster,
        hero: { ...p.roster.hero!, level: 40, breakthroughTier: 1, cultivationNodes: 0 },
      },
    };
    assert.equal(getGameProgression(p).act, 3);
    assert.equal(getGameProgression(p).features.natalArtifact, true);
    assert.equal(getGameProgression(p).availableBranchPoints, 1);

    // 第 6 步【铸就本命】：步入刚启封的洞府·本命法宝滴血认主，并获赠首枚初阶地珍【太乙青金】与悟道印 +15
    assert.equal(getNoviceGuideView(p).currentStep?.id, 'guide_2_artifact');
    assert.equal(getNoviceGuideView(p).currentStep?.target, 'workshop:artifact');
    p = awakenNatalArtifact(p, 'hero', '青锋').state;
    const c6 = claimNoviceGuideStep(p, 'guide_2_artifact');
    assert.equal(c6.ok, true);
    assert.equal(getTreasureCount(c6.state, 'treasure_taiyi_gold'), 1);
    assert.ok(getDaoSealBalance(c6.state) >= 15);
    assert.ok(getItemCount(c6.state, 'ticket') * 100 + getItemCount(c6.state, 'fate_token') >= 100);
    p = c6.state;

    // 亲手拍板先开【因果阵道】→ 揭幕《道藏》并领第 6 步【破境择道】
    const pick1 = chooseDaoBranch(p, 'causal');
    assert.equal(pick1.ok, true);
    p = pick1.state;
    assert.equal(getGameProgression(p).tabs.codex, true);
    assert.equal(getGameProgression(p).features.causalForge, true);
    assert.equal(getGameProgression(p).features.karmaTribulation, false);
    p = claimNoviceGuideStep(p, 'guide_5_causal').state;

    // 第 7 步【施展本道】：体验任意已选大道核心（此处编 1 条因果法阵即可完成，不强迫选特定分支！）
    p = {
      ...p,
      customLaws: [{ id: 'l1', cause: 'on_crit', effect: 'strike_spirit', modifier: 'none', enabled: true }],
    };
    p = claimNoviceGuideStep(p, 'guide_6_aspect').state;

    // 破入开光境（tier 2）→ 择【诸圣法相道】验证按需开放
    p = {
      ...p,
      chapterCleared: 3,
      roster: {
        ...p.roster,
        hero: { ...p.roster.hero!, level: 120, breakthroughTier: 2, cultivationNodes: 0 },
      },
    };
    p = chooseDaoBranch(p, 'aspect').state;
    assert.equal(getGameProgression(p).features.soulAspects, true);
    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_libai').state;

    // 第 9 步【祭炼奇珍】：把太乙青金祭入本命法宝
    p = useHeavenlyTreasure(p, 'treasure_taiyi_gold', 'infuse_artifact').state;
    p = claimNoviceGuideStep(p, 'guide_8_treasure').state;

    // 破入辟谷境（tier 3）→ 择【劫海魔修道】进入 Act 4
    p = {
      ...p,
      chapterCleared: 4,
      roster: {
        ...p.roster,
        hero: { ...p.roster.hero!, level: 240, breakthroughTier: 3, cultivationNodes: 0 },
      },
    };
    p = chooseDaoBranch(p, 'demon').state;
    assert.equal(getGameProgression(p).act, 4);
    assert.equal(getGameProgression(p).features.karmaTribulation, true);

    const finalView = getNoviceGuideView(p);
    assert.equal(finalView.claimedCount, NOVICE_GUIDE_STEPS.length);
    assert.equal(finalView.completedAll, true);
    assert.equal(finalView.currentStep, null);
  });

  it('老档兼容：已破 4 重且入筑基/金丹的老档自动全枝开放，绝不倒退锁回', () => {
    const baseVet = createInitialPlayer(777);
    const veteran = {
      ...baseVet,
      chapterCleared: 6,
      roster: { ...baseVet.roster, hero: { ...baseVet.roster.hero!, level: 400, breakthroughTier: 4 } },
    };
    const prog = getGameProgression(veteran);
    assert.equal(prog.act, 4);
    assert.equal(prog.tabs.workshop, true);
    assert.equal(prog.tabs.codex, true);
    assert.equal(prog.features.karmaTribulation, true);
    assert.equal(prog.features.dungeonsTower, true);
    assert.equal(prog.features.soulAspects, true);
    assert.equal(prog.features.causalForge, true);
  });
});
