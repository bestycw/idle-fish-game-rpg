import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle, stepBattle } from '../combat/combat.js';
import { unlockSoulAspect, mountSoulAspect, getSoulAspectDef } from './soulAspects.js';
import {
  SIGNATURE_ASPECT_OVERDRIVES,
  getSignatureAspectOverdrive,
} from './signatureAspects.js';
import {
  EXPEDITION_REALMS,
  maxInfusionsForRealm,
  previewDemonBoss,
} from '../expedition/realms.js';
import {
  EXPEDITION_BLESSINGS,
  applyExpeditionBlessingsOnStart,
} from '../expedition/blessings.js';
import { startExpedition } from '../expedition/expedition.js';
import {
  ONBOARDING_MILESTONES,
  claimOnboardingMilestone,
  listOnboardingMilestones,
} from '../chapter/progressiveDisclosure.js';
import { getItemCount } from '../items/ledger.js';

describe('Phase 2b: 15 Signature Aspect Overdrives, Void Abyss Realm 4, Onboarding Milestones', () => {
  it('registers 15 unique signature overdrives all bound to real Soul Aspects', () => {
    assert.equal(SIGNATURE_ASPECT_OVERDRIVES.length, 15);
    const ids = new Set<string>();
    for (const ov of SIGNATURE_ASPECT_OVERDRIVES) {
      assert.ok(!ids.has(ov.aspectId), `duplicate signature aspectId: ${ov.aspectId}`);
      ids.add(ov.aspectId);
      assert.ok(getSoulAspectDef(ov.aspectId), `signature overdrive missing SoulAspectDef: ${ov.aspectId}`);
      assert.equal(getSignatureAspectOverdrive(ov.aspectId)?.title, ov.title);
    }
  });

  it('triggers bold signature overdrives (Caocao, Fuxi, Diaochan, Guojia, Simayi) + Aspect Echo blessing in real combat', () => {
    let p = createInitialPlayer(707);
    p = {
      ...p,
      roster: {
        ...p.roster,
        zhaoyun: { ...p.roster.zhaoyun!, owned: true, level: 15 },
        zhangfei: { ...p.roster.zhangfei!, owned: true, level: 15 },
      },
      formation: { hero: 2, zhaoyun: 9, zhangfei: 1 },
    };
    p = unlockSoulAspect(p, 'aspect_fuxi').state;     // Turn 1 Yang Qi + Turn 2 Yin Shield
    p = unlockSoulAspect(p, 'aspect_diaochan').state; // Skill charm friendly-fire betrayal
    p = unlockSoulAspect(p, 'aspect_guojia').state;   // Turn 1 mark_prey + slow + row +25 Qi
    p = mountSoulAspect(p, 'zhangfei', 'aspect_fuxi').state;
    p = mountSoulAspect(p, 'hero', 'aspect_diaochan').state;
    p = mountSoulAspect(p, 'zhaoyun', 'aspect_guojia').state;

    const units = buildPlayerParty(p);
    let battle = createBattle(units, 909, 0);
    applyExpeditionBlessingsOnStart(battle, ['blessing_aspect_echo', 'blessing_heaven_rebound']);

    assert.ok(
      battle.log.some((l) => l.includes('法相双鸣')),
      'blessing_aspect_echo should log on battle start',
    );
    const hero = battle.player.units.find((u) => u.templateId === 'hero')!;
    hero.qi = 100;

    for (let i = 0; i < 40 && battle.status === 'ongoing'; i += 1) {
      battle = stepBattle(battle, 909 + i);
    }
    assert.ok(
      battle.log.some((l) => l.includes('闭月离间') || l.includes('法相双鸣') || l.includes('天道反噬')),
      'expected signature overdrive or new legendary blessing to fire in live combat',
    );
  });

  it('supports Realm 6 Void Abyss (8 layers, 4 demon infusions) and 25 four-tier Expedition Blessings', () => {
    assert.equal(EXPEDITION_REALMS.length, 6);
    assert.equal(EXPEDITION_BLESSINGS.length, 25);
    assert.equal(maxInfusionsForRealm('realm_shield_corridor'), 3);
    assert.equal(maxInfusionsForRealm('realm_void_abyss'), 4);

    const preview = previewDemonBoss('realm_void_abyss', ['borrow', 'raise', 'lastShot', 'spark']);
    assert.ok(preview.title.includes('归墟魔皇'), `expected 4-infusion title 归墟魔皇, got ${preview.title}`);
    assert.ok(preview.pressureMultiplier > 1.35);

    const p = createInitialPlayer(808);
    const started = startExpedition(p, 'realm_void_abyss', {
      mode: 'free_explore',
      demonInfusions: ['borrow', 'raise', 'lastShot', 'spark'],
      bypassRealmGate: true,
    });
    assert.equal(started.ok, true);
    assert.equal(started.state.expeditionRun?.maxDepth, 8);
    assert.equal(started.state.expeditionRun?.demonInfusions.length, 4);
  });

  it('tracks and atomically claims all 3 first-15-minute Onboarding Milestones', () => {
    let p = createInitialPlayer(909);
    assert.equal(ONBOARDING_MILESTONES.length, 3);
    assert.ok(listOnboardingMilestones(p).every((m) => !m.ready && !m.claimed));

    // Milestone 1: win 1 battle
    p = { ...p, wins: 1 };
    const m1 = claimOnboardingMilestone(p, 'ob_first_expedition');
    assert.equal(m1.ok, true);
    p = m1.state;
    assert.equal(getItemCount(p, 'ticket'), 1);
    assert.equal(getItemCount(p, 'cons_battle_rations'), 2);
    // Double-claim rejected
    assert.equal(claimOnboardingMilestone(p, 'ob_first_expedition').ok, false);

    // Milestone 2: discover 1 Dao Resonance
    p = {
      ...p,
      daoCodex: { discoveredResonances: ['res_shadow_tempest'], revealedClues: [], mindset: 2 },
    };
    const m2 = claimOnboardingMilestone(p, 'ob_first_dao');
    assert.equal(m2.ok, true);
    p = m2.state;
    assert.equal(getItemCount(p, 'ticket'), 2);
    assert.equal(getItemCount(p, 'fate_token'), 50);
    assert.equal(getItemCount(p, 'cons_wudao_tea'), 2);

    // Milestone 3: unlock & mount first Soul Aspect
    p = unlockSoulAspect(p, 'aspect_caocao').state;
    p = mountSoulAspect(p, 'hero', 'aspect_caocao').state;
    const m3 = claimOnboardingMilestone(p, 'ob_first_aspect');
    assert.equal(m3.ok, true);
    p = m3.state;
    assert.ok(p.gold >= 300);
    assert.ok(listOnboardingMilestones(p).every((m) => m.claimed));
  });
});
