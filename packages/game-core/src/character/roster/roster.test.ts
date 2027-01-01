import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertAllCharacterBundlesOrThrow } from '../characterBundle.js';
import {
  CORE_TEMPLATES,
  DEEP_TEMPLATE_IDS,
  STUB_CORE_IDS,
  UNIT_TEMPLATES,
} from '../templates.js';
import { DEEP_SKILL_OVERRIDES } from '../deepKits.js';
import { getSkill } from '../skills.js';
import { STAR_OVERRIDES, isBranchStar, listIdentityTracks } from '../starTracks.js';
import { skillWithGrowth } from '../growth.js';
import { listStarTrackRows, skillDisplayFor } from '../growthHelpers.js';
import { EXPAND_ROSTER, HAND_TEMPLATE_IDS } from './expandRoster.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';
import { characterIntro } from '../intros.js';
import { makePlaceholderSkill, ROLE_PLACEHOLDER_SKILLS } from './placeholderSkills.js';
import { kitsForRarity, skillFingerprint } from './kitCompose.js';
import { LEGENDARY_EXPAND_HOOKS } from './legendaryExpandHooks.js';
import { LORE_DEFS } from './loreTracks.js';
import { REMOVED_FOREIGN_IDS } from '../../save/zhongtuMigrate.js';
import { migrateZhongtuV16 } from '../../save/zhongtuMigrate.js';
import { createInitialPlayer } from '../../save/player.js';
import { defaultProgress } from '../growth.js';

describe('zhongtu roster 100', () => {
  it('has 100 unique templates (hand core + expand)', () => {
    assert.equal(ZHONGTU_ROSTER.length, 100);
    assert.equal(CORE_TEMPLATES.length, HAND_TEMPLATE_IDS.length);
    assert.equal(EXPAND_ROSTER.length, 100 - HAND_TEMPLATE_IDS.length);
    assert.equal(UNIT_TEMPLATES.length, 100);
    const ids = new Set(UNIT_TEMPLATES.map((t) => t.id));
    assert.equal(ids.size, 100);
    const leg = ZHONGTU_ROSTER.filter((e) => e.rarity === 'legendary').length;
    const epic = ZHONGTU_ROSTER.filter((e) => e.rarity === 'epic').length;
    const rare = ZHONGTU_ROSTER.filter((e) => e.rarity === 'rare').length;
    const common = ZHONGTU_ROSTER.filter((e) => e.rarity === 'common').length;
    assert.ok(leg >= 34 && leg <= 37, `legendary count ${leg}`);
    assert.equal(epic, 25, `epic count ${epic}`);
    assert.ok(rare >= 24 && rare <= 28, `rare count ${rare}`);
    assert.ok(common >= 10 && common <= 17, `common count ${common}`);
    assert.equal(ZHONGTU_ROSTER.some((e) => e.circleId === 'liaozhai'), false);
    assert.equal(ZHONGTU_ROSTER.some((e) => e.id === 'niexiaoqian'), false);
    assert.equal(leg + epic + rare + common, 100);
  });

  it('drops western ids', () => {
    const ids = new Set(UNIT_TEMPLATES.map((t) => t.id));
    for (const id of REMOVED_FOREIGN_IDS) {
      assert.equal(ids.has(id), false, `foreign still in pool: ${id}`);
    }
  });

  it('maps heracles progress onto xingtian', () => {
    const base = createInitialPlayer(1);
    const heracles = {
      ...defaultProgress('heracles'),
      owned: true,
      star: 2,
      level: 8,
      cardShards: 0,
    };
    const migrated = migrateZhongtuV16({
      ...base,
      roster: { ...base.roster, heracles },
      formation: { ...base.formation, heracles: 3 },
    });
    assert.equal(migrated.roster.heracles, undefined);
    assert.equal(migrated.roster.xingtian?.owned, true);
    assert.equal(migrated.roster.xingtian?.star, 2);
    assert.equal(migrated.formation.heracles, undefined);
    assert.ok(migrated.formation.xingtian != null);
  });

  it('deep kits keep personal star tracks; stub list is empty', () => {
    assert.equal(DEEP_TEMPLATE_IDS.length, 27);
    assert.equal(STUB_CORE_IDS.length, 0);
    for (const id of DEEP_TEMPLATE_IDS) {
      assert.ok(STAR_OVERRIDES[id], `missing deep track ${id}`);
      assert.equal(Object.keys(STAR_OVERRIDES[id]!).length, 6);
      const n3 = STAR_OVERRIDES[id]![3];
      const n6 = STAR_OVERRIDES[id]![6];
      assert.ok((n3?.branches?.length ?? 0) >= 2, `missing ★3 fork ${id}`);
      assert.ok((n6?.branches?.length ?? 0) >= 2, `missing ★6 fork ${id}`);
    }
  });

  it('deep skill overrides merge; everyone has a unique skill id/name', () => {
    for (const id of DEEP_TEMPLATE_IDS) {
      const t = UNIT_TEMPLATES.find((u) => u.id === id)!;
      const patch = DEEP_SKILL_OVERRIDES[t.skillId];
      assert.ok(patch, `missing deep skill override ${t.skillId}`);
      assert.ok(patch.blurb && patch.blurb.length > 4, `missing blurb ${id}`);
    }
    const names = new Set<string>();
    const skillIds = new Set<string>();
    for (const t of UNIT_TEMPLATES) {
      assert.ok(!skillIds.has(t.skillId), `dup skillId ${t.skillId}`);
      skillIds.add(t.skillId);
      const live = getSkill(t.skillId);
      assert.ok(live.name.length >= 2, `short name ${t.id}`);
      assert.ok(!names.has(live.name), `dup skill name ${live.name}`);
      names.add(live.name);
    }
    assert.equal(getSkill('skill_wukong_sweep').targetPattern, 'cross');
    assert.equal(getSkill('skill_zhouyu').targetPattern, 'row_front');
    const trap = getSkill('skill_sunbin_jianzao');
    assert.ok(trap.applyStatus.some((s) => s.statusId === 'shred'));
    for (const t of UNIT_TEMPLATES) {
      const live = getSkill(t.skillId);
      assert.ok(live.blurb && live.blurb.length >= 6, `empty blurb ${t.id}`);
      assert.equal(live.blurb.includes('本事'), false, `placeholder blurb ${t.id}: ${live.blurb}`);
    }
  });

  it('凡/良 skills are not role-placeholder clones; shred only深做破甲位', () => {
    const allowedShred = new Set([
      'sunbin',
      'gongshuban',
      'guanyu',
      'zhouyu',
      'yangjian',
      'wenzhong',
      'zhangliao',
      'huangdi',
    ]);
    for (const t of UNIT_TEMPLATES) {
      const live = getSkill(t.skillId);
      const hasShred = live.applyStatus.some((s) => s.statusId === 'shred');
      if (hasShred) {
        assert.ok(allowedShred.has(t.id), `unexpected shred on ${t.id}`);
      }
      if (t.rarity === 'common' || t.rarity === 'rare') {
        const ph = makePlaceholderSkill('ph', 'ph', t.role);
        assert.notEqual(
          skillFingerprint(live),
          skillFingerprint({
            targetPattern: ph.targetPattern,
            multiplier: ph.multiplier,
            applyStatus: ph.applyStatus,
            effects: ph.effects,
            focusPolicy: ph.focusPolicy,
          }),
          `placeholder clone ${t.id}`,
        );
      }
    }
    assert.ok(ROLE_PLACEHOLDER_SKILLS.tank);
  });

  it('every template has a short intro', () => {
    for (const t of UNIT_TEMPLATES) {
      const line = characterIntro(t.id);
      assert.ok(line.length >= 6, `missing intro ${t.id}`);
    }
    assert.ok(characterIntro('wukong').includes('齐天'));
    assert.ok(characterIntro('zhouyu').includes('赤壁'));
  });

  it('all character bundles resolve', () => {
    assertAllCharacterBundlesOrThrow();
  });

  it('hard-control deep skills sit in coeff band', () => {
    for (const id of [
      'skill_zhangfei_roar',
      'skill_xishi_chenyu',
      'skill_daji_charm',
    ] as const) {
      assert.ok(getSkill(id).multiplier >= 1.05, `${id} below hard-ctrl floor`);
    }
    for (const id of ['skill_baigujing_huagu', 'skill_tieshan'] as const) {
      assert.ok(getSkill(id).multiplier >= 0.55, `${id} below mass-ctrl floor`);
    }
    assert.ok(getSkill('skill_zhuge_qimen').multiplier >= 0.9);
  });

  it('knife2 batch1 kits match identity gates', () => {
    const liubei = getSkill('skill_liubei');
    assert.equal(liubei.name, '桃园结义');
    assert.equal(liubei.targetPattern, 'all');
    assert.ok(liubei.tags.includes('heal'));
    assert.equal(
      liubei.applyStatus.some((s) => s.statusId === 'shred'),
      false,
    );
    assert.equal(
      (liubei.effects ?? []).some((e) => e.kind === 'cleanse' || e.kind === 'team_shield'),
      false,
    );

    const pangtong = getSkill('skill_pangtong');
    assert.equal(pangtong.name, '连环奇谋');
    assert.equal(
      pangtong.applyStatus.some((s) => s.statusId === 'shred' || s.statusId === 'qi_drought'),
      false,
    );
    assert.ok(pangtong.applyStatus.some((s) => s.statusId === 'havoc'));

    const niu = getSkill('skill_niumowang');
    assert.equal(niu.name, '混世魔王');
    assert.ok(niu.applyStatus.some((s) => s.statusId === 'taunt'));
    assert.equal(niu.applyStatus.some((s) => s.statusId === 'stun'), false);

    const tang = getSkill('skill_tangseng');
    assert.equal(tang.name, '禅心渡厄');
    assert.ok(tang.tags.includes('heal'));
    assert.equal(
      (tang.effects ?? []).some((e) => e.kind === 'team_shield'),
      false,
    );
    assert.ok(tang.applyStatus.some((s) => s.statusId === 'silence'));
    const tangStarStatuses = [
      ...STAR_OVERRIDES.tangseng![3]!.branches!.flatMap((b) =>
        b.effects.flatMap((fx) => (fx.kind === 'status_unlock' ? [fx.status.statusId] : [])),
      ),
      ...STAR_OVERRIDES.tangseng![6]!.branches!.flatMap((b) =>
        b.effects.flatMap((fx) => (fx.kind === 'status_unlock' ? [fx.status.statusId] : [])),
      ),
    ];
    for (const id of ['stun', 'heal_block']) {
      assert.equal(tangStarStatuses.includes(id), false, `tang seng star leaked ${id}`);
    }

    assert.ok(niu.effects?.some((e) => e.kind === 'team_shield'));

    const fan = getSkill('skill_tieshan');
    assert.equal(fan.name, '芭蕉扇');
    assert.ok(fan.applyStatus.some((s) => s.statusId === 'silence'));
    assert.equal(fan.applyStatus.some((s) => s.statusId === 'slow'), false);
    assert.equal(fan.applyStatus.some((s) => s.statusId === 'havoc'), false);
    assert.ok(fan.multiplier >= 0.5 && fan.multiplier < 1.05);
  });

  it('identity pick at ★3 locks ★6; paths do not mix', () => {
    assert.equal(isBranchStar('liubei', 3), true);
    assert.equal(isBranchStar('liubei', 6), false);
    assert.equal(isBranchStar('zhaoyun', 6), false);
    const tracks = listIdentityTracks('liubei');
    assert.equal(tracks.length, 2);
    const heal = tracks.find((t) => t.id === 'heal')!;
    const ward = tracks.find((t) => t.id === 'ward')!;
    const hasKind = (
      effects: { kind: string; effect?: { kind: string } }[],
      kind: string,
    ) =>
      effects.some(
        (fx) => fx.kind === 'effect_unlock' && fx.effect?.kind === kind,
      );
    assert.equal(hasKind(heal.star6!.effects, 'team_shield'), false);
    assert.equal(hasKind(heal.star6!.effects, 'revive_ally'), true);
    assert.equal(hasKind(ward.star3.effects, 'team_shield'), true);
    assert.equal(hasKind(ward.star6!.effects, 'revive_ally'), false);

    const tpl = UNIT_TEMPLATES.find((u) => u.id === 'liubei')!;
    const baseProgress = {
      templateId: 'liubei',
      level: 1,
      exp: 0,
      breakthroughTier: 0,
      star: 6,
      owned: true,
      cardShards: 0,
    };
    const healSkill = skillWithGrowth(tpl, { ...baseProgress, starBranch: { 3: 'heal' } });
    assert.ok(healSkill.effects?.some((e) => e.kind === 'revive_ally'));
    assert.equal(healSkill.effects?.some((e) => e.kind === 'team_shield'), false);
    const wardSkill = skillWithGrowth(tpl, { ...baseProgress, starBranch: { 3: 'ward' } });
    assert.ok(wardSkill.effects?.some((e) => e.kind === 'team_shield'));
    assert.equal(wardSkill.effects?.some((e) => e.kind === 'revive_ally'), false);

    const zy = UNIT_TEMPLATES.find((u) => u.id === 'zhaoyun')!;
    const zySkill = skillWithGrowth(zy, {
      templateId: 'zhaoyun',
      level: 1,
      exp: 0,
      breakthroughTier: 0,
      star: 6,
      owned: true,
      cardShards: 0,
      starBranch: { 3: 'rush' },
    });
    assert.ok(zySkill.effects?.some((e) => e.kind === 'execute'));

    for (const id of DEEP_TEMPLATE_IDS) {
      const tracks = listIdentityTracks(id);
      assert.equal(tracks.length, 2, `${id} needs 2 branches`);
      for (const t of tracks) {
        assert.ok(t.label.length >= 2, `${id} branch missing short name`);
        assert.equal(t.star3.identityLabel, t.label);
        assert.equal(t.star6?.identityLabel, t.label);
      }
      const hasShredUnlock = [
        ...(STAR_OVERRIDES[id]![3]?.branches ?? []),
        ...(STAR_OVERRIDES[id]![6]?.branches ?? []),
      ].some(
        (b) =>
          b.effects.some(
            (fx) => fx.kind === 'status_unlock' && fx.status.statusId === 'shred',
          ),
      );
      if (id !== 'sunbin') {
        assert.equal(hasShredUnlock, false, `${id} star track must not unlock shred`);
      }
    }

    const zyRows = listStarTrackRows('zhaoyun', 6, { 3: 'rush' });
    const zy3 = zyRows.find((r) => r.star === 3)!;
    assert.deepEqual(
      zy3.branches?.map((b) => b.identityLabel),
      ['突阵', '猎印'],
    );

    const rows = listStarTrackRows('liubei', 0);
    const star3 = rows.find((r) => r.star === 3)!;
    const star6 = rows.find((r) => r.star === 6)!;
    assert.equal(star3.label, '仁德');
    assert.equal(star6.label, '汉中王');
    assert.equal(star3.branches?.length, 2);
    assert.equal(star6.branches?.length, 2);
    assert.equal(star3.followsIdentity, false);
    assert.equal(star6.followsIdentity, true);
    const heal3 = star3.branches!.find((b) => b.id === 'heal')!;
    const heal6 = star6.branches!.find((b) => b.id === 'heal')!;
    assert.equal(heal3.identityLabel, '济世');
    assert.equal(heal6.identityLabel, '济世');
    assert.match(heal3.effectLine, /净化/);
    assert.equal(heal3.effectLine.includes('招魂'), false);
    assert.match(heal6.effectLine, /招魂/);
    assert.equal(heal6.effectLine.includes('净化'), false);
  });

  it('expand kits carry occasion hooks; deep overrides keep their own copy', () => {
    const occKinds = new Set([
      'execute',
      'first_cast',
      'vs_back',
      'vs_high_hp',
      'vs_shield',
      'vs_cc',
      'surround',
      'heal_low_hp',
      'self_low_hp',
    ]);
    const hand = new Set<string>(HAND_TEMPLATE_IDS);
    for (const e of EXPAND_ROSTER) {
      const skill = getSkill(`skill_${e.id}`);
      const used = kitsForRarity(e.kits, e.rarity);
      const n = used.length;
      const modes = skill.softModes ?? [];
      if (DEEP_SKILL_OVERRIDES[`skill_${e.id}`]) continue;
      const hasFx = (skill.effects ?? []).some((x) => occKinds.has(x.kind));
      assert.ok(modes.length > 0 || hasFx, `no occasion ${e.id}`);
      assert.ok(modes.length <= n, `${e.id} softModes ${modes.length} > kits ${n}`);
      assert.ok(
        !(skill.effects ?? []).some((x) => x.kind === 'ally_grant_qi' && x.chance != null && x.chance < 1),
        `kit grant-qi chance on ${e.id}`,
      );
    }
    assert.match(getSkill('skill_chengong').softModes?.[0]?.copy ?? '', /硬控|迟/);
    assert.match(getSkill('skill_menghuo').softModes?.[0]?.copy ?? '', /喝/);
    assert.match(getSkill('skill_zhaoyun_longdan').softModes?.[0]?.copy ?? '', /猎印|龙胆/);
    const state = createInitialPlayer(21);
    const cg = skillDisplayFor('chengong', {
      ...state,
      roster: { ...state.roster, chengong: { ...state.roster.chengong!, owned: true, star: 0 } },
    });
    assert.ok(cg!.rulesLine.length > 4);
    assert.ok(!hand.has('chengong'));
  });

  it('legendary expand cards each have one unique hook, deep kits untouched', () => {
    const deep = new Set<string>(DEEP_TEMPLATE_IDS);
    const copies = new Set<string>();
    for (const e of ZHONGTU_ROSTER) {
      if (e.rarity !== 'legendary' || deep.has(e.id)) continue;
      const hook = LEGENDARY_EXPAND_HOOKS[e.id];
      assert.ok(hook, `missing legendary hook ${e.id}`);
      const copy = hook.softModes[0]?.copy ?? '';
      assert.ok(copy.length >= 4, e.id);
      assert.equal(copies.has(copy), false, `dup hook copy ${copy}`);
      copies.add(copy);
      const skill = getSkill(`skill_${e.id}`);
      assert.equal(skill.softModes?.length, 1, e.id);
      assert.equal(skill.softModes?.[0]?.copy, copy);
    }
    assert.match(getSkill('skill_caocao').name, /挟天子/);
    assert.match(getSkill('skill_guojia').name, /十胜十败/);
    assert.equal(getSkill('skill_guojia').name.includes('诀'), false);
    assert.match(getSkill('skill_caocao').softModes?.[0]?.copy ?? '', /闭气|挟令/);
    const zyEntry = ZHONGTU_ROSTER.find((e) => e.id === 'zhouyu');
    assert.equal(zyEntry?.rarity, 'epic');
  });

  it('fengshen legendary expand: daji', () => {
    const sk = getSkill('skill_daji_charm');
    assert.ok(sk.name.length >= 2);
    assert.equal(listIdentityTracks('daji').length, 2);
    assert.ok(sk.applyStatus.some((s) => s.statusId === 'charm'));
    assert.ok(getSkill('skill_nezha_arms').name.length >= 2);
    assert.ok(getSkill('skill_jiangziya').name.length >= 2);
  });

  it('wagang legendary expand: lishimin', () => {
    const cases: [string, RegExp, RegExp][] = [
      ['lishimin', /天策开府/, /天策|第一令/],
    ];
    for (const [id, nameRe, copyRe] of cases) {
      const sk = getSkill(`skill_${id}`);
      assert.match(sk.name, nameRe, id);
      assert.equal(sk.name.includes('诀'), false, id);
      assert.match(sk.softModes?.[0]?.copy ?? '', copyRe, id);
      assert.equal(listIdentityTracks(id).length, 2, id);
    }
  });

  it('baolian chenxiang is common tier in roster 100', () => {
    const entry = ZHONGTU_ROSTER.find((e) => e.id === 'chenxiang');
    assert.equal(entry?.rarity, 'common');
    assert.match(getSkill('skill_chenxiang').name, /斧劈华山/);
  });

  it('shanggu myth keeps huangdi chiyou fuxi as legendary in roster 100', () => {
    for (const id of ['huangdi', 'chiyou', 'fuxi', 'dayu', 'xiwangmu'] as const) {
      assert.equal(ZHONGTU_ROSTER.find((e) => e.id === id)?.rarity, 'legendary', id);
    }
    const chiyou = getSkill('skill_chiyou');
    assert.equal(chiyou.targetPattern, 'all');
    assert.match(chiyou.name, /兵主犁庭/);
    assert.equal(chiyou.tags.includes('heal'), false);
    let enemyAllDmg = 0;
    for (const e of ZHONGTU_ROSTER) {
      const tpl = UNIT_TEMPLATES.find((u) => u.id === e.id);
      if (!tpl) continue;
      const sk = getSkill(tpl.skillId);
      if (sk.targetPattern !== 'all') continue;
      if (sk.tags.includes('heal') || sk.tags.includes('guard')) continue;
      enemyAllDmg++;
    }
    const nuba = getSkill('skill_nuba');
    assert.equal(nuba.targetPattern, 'all');
    assert.match(nuba.name, /赤地千里/);
    assert.equal(enemyAllDmg, 2, 'roster 100 keeps exactly two enemy-all damage signatures');
  });

  it('liangshan expand: wusong, songjiang are epic tier in roster 100', () => {
    const cases: [string, RegExp, RegExp][] = [
      ['wusong', /打虎景阳/, /景阳|第一拳/],
      ['songjiang', /及时雨令/, /及时雨|第一令/],
    ];
    for (const [id, nameRe, copyRe] of cases) {
      assert.equal(ZHONGTU_ROSTER.find((e) => e.id === id)?.rarity, 'epic', id);
      const sk = getSkill(`skill_${id}`);
      assert.match(sk.name, nameRe, id);
      assert.equal(sk.name.includes('诀'), false, id);
      assert.match(sk.softModes?.[0]?.copy ?? '', copyRe, id);
      assert.equal(listIdentityTracks(id).length, 2, id);
    }
  });

  it('zhonglie legendary expand: muguiying', () => {
    const cases: [string, RegExp, RegExp][] = [
      ['muguiying', /挂帅破阵/, /挂帅|第一阵/],
    ];
    for (const [id, nameRe, copyRe] of cases) {
      const sk = getSkill(`skill_${id}`);
      assert.match(sk.name, nameRe, id);
      assert.equal(sk.name.includes('诀'), false, id);
      assert.match(sk.softModes?.[0]?.copy ?? '', copyRe, id);
      assert.equal(listIdentityTracks(id).length, 2, id);
    }
  });

  it('bingjia guiguzi legendary expand; sunwu is rare kit in roster 100', () => {
    const skG = getSkill('skill_guiguzi');
    assert.match(skG.name, /纵横捭阖/);
    assert.match(skG.softModes?.[0]?.copy ?? '', /捭阖|已乱/);
    assert.equal(listIdentityTracks('guiguzi').length, 2);
    assert.equal(ZHONGTU_ROSTER.find((e) => e.id === 'sunwu')?.rarity, 'rare');
    assert.match(getSkill('skill_sunwu').name, /不战屈人/);
  });

  it('chuhan legendary expand: liubang, hanxin, zhangliang', () => {
    const cases: [string, RegExp, RegExp][] = [
      ['liubang', /约法三章/, /约法|禁疗/],
      ['hanxin', /背水一战/, /背水|敌残血/],
      ['zhangliang', /进履得书/, /沉默|兵书/],
    ];
    for (const [id, nameRe, copyRe] of cases) {
      const sk = getSkill(`skill_${id}`);
      assert.match(sk.name, nameRe, id);
      assert.equal(sk.name.includes('诀'), false, id);
      assert.match(sk.softModes?.[0]?.copy ?? '', copyRe, id);
      assert.equal(listIdentityTracks(id).length, 2, id);
    }
  });

  it('jiangnan zhinu is rare tier in roster 100', () => {
    assert.equal(ZHONGTU_ROSTER.find((e) => e.id === 'zhinu')?.rarity, 'rare');
    assert.match(getSkill('skill_zhinu').name, /鹊桥织锦/);
  });

  it('baxian lvdongbin epic expand; tieguaili common kit in roster 100', () => {
    assert.equal(ZHONGTU_ROSTER.find((e) => e.id === 'lvdongbin')?.rarity, 'epic');
    const sk = getSkill('skill_lvdongbin');
    assert.match(sk.name, /剑仙斩妖/);
    assert.match(sk.softModes?.[0]?.copy ?? '', /纯阳|见血/);
    assert.equal(listIdentityTracks('lvdongbin').length, 2);
    assert.equal(ZHONGTU_ROSTER.find((e) => e.id === 'tieguaili')?.rarity, 'common');
  });

  it('qunxiong legendary expand: caocao, simayi, guojia', () => {
    const cases: [string, RegExp, RegExp][] = [
      ['caocao', /挟天子/, /闭气|挟令/],
      ['simayi', /冢虎隐忍/, /闭气|冢虎/],
      ['guojia', /十胜十败/, /十胜|第一筹/],
    ];
    for (const [id, nameRe, copyRe] of cases) {
      const sk = getSkill(`skill_${id}`);
      assert.match(sk.name, nameRe, id);
      assert.equal(sk.name.includes('诀'), false, id);
      assert.match(sk.softModes?.[0]?.copy ?? '', copyRe, id);
      assert.equal(listIdentityTracks(id).length, 2, id);
      assert.deepEqual(
        STAR_OVERRIDES[id]![3]!.branches?.map((b) => b.identityLabel),
        LORE_DEFS[id]?.paths ?? [],
        id,
      );
    }
    const caoWhen = getSkill('skill_caocao').softModes?.[0]?.when;
    const simWhen = getSkill('skill_simayi').softModes?.[0]?.when;
    assert.equal(caoWhen?.kind, 'target_has_status');
    assert.equal(caoWhen?.kind === 'target_has_status' ? caoWhen.statusId : '', 'qi_drought');
    assert.equal(simWhen?.kind === 'target_has_status' ? simWhen.statusId : '', 'qi_drought');
  });

  it('wuyue sword legends have expected expand rarities in roster 100', () => {
    for (const id of ['nieyinniang', 'jingke'] as const) {
      assert.equal(ZHONGTU_ROSTER.find((e) => e.id === id)?.rarity, 'common');
      assert.match(getSkill(`skill_${id}`).name, /./);
    }
    assert.equal(ZHONGTU_ROSTER.find((e) => e.id === 'libai')?.rarity, 'epic');
    assert.match(getSkill('skill_libai').name, /./);
  });

  it('shanggu legendary expand: huangdi', () => {
    const hd = getSkill('skill_huangdi');
    assert.match(hd.name, /涿鹿/);
    assert.match(hd.softModes?.[0]?.copy ?? '', /涿鹿|破甲/);

    for (const id of ['huangdi'] as const) {
      assert.equal(listIdentityTracks(id).length, 2, id);
      assert.deepEqual(
        STAR_OVERRIDES[id]![3]!.branches?.map((b) => b.identityLabel),
        LORE_DEFS[id]?.paths ?? [],
        id,
      );
      const shred = [
        ...(STAR_OVERRIDES[id]![3]?.branches ?? []),
        ...(STAR_OVERRIDES[id]![6]?.branches ?? []),
      ].some((b) =>
        b.effects.some(
          (fx) => fx.kind === 'status_unlock' && fx.status.statusId === 'shred',
        ),
      );
      assert.equal(shred, false, id);
    }
  });

  it('legendary expand stars deepen the same hook; deep tracks stay personal', () => {
    const deep = new Set<string>(DEEP_TEMPLATE_IDS);
    for (const e of ZHONGTU_ROSTER) {
      if (e.rarity !== 'legendary' || deep.has(e.id)) continue;
      const tracks = listIdentityTracks(e.id);
      assert.equal(tracks.length, 2, `${e.id} needs 2 branches`);
      assert.equal(Object.keys(STAR_OVERRIDES[e.id] ?? {}).length, 6, e.id);
      for (const t of tracks) {
        assert.ok(t.label.length >= 2, `${e.id} branch missing short name`);
        assert.equal(t.star3.identityLabel, t.label);
        assert.equal(t.star6?.identityLabel, t.label);
        assert.ok((t.star3.effects?.length ?? 0) >= 1, `${e.id} ★3 empty ${t.label}`);
        assert.ok((t.star6?.effects?.length ?? 0) >= 1, `${e.id} ★6 empty ${t.label}`);
      }
      const hasRevive = [
        ...(STAR_OVERRIDES[e.id]![3]?.branches ?? []),
        ...(STAR_OVERRIDES[e.id]![6]?.branches ?? []),
      ].some((b) =>
        b.effects.some((fx) => fx.kind === 'effect_unlock' && fx.effect.kind === 'revive_ally'),
      );
      assert.equal(hasRevive, false, `${e.id} must not clone 招魂`);
    }
    const cao = STAR_OVERRIDES.caocao!;
    assert.ok(
      cao[1]!.effects.some(
        (fx) => fx.kind === 'effect_unlock' && fx.effect.kind === 'steal_qi',
      ),
    );
    assert.deepEqual(
      cao[3]!.branches?.map((b) => b.identityLabel),
      ['挟令', '奸雄'],
    );
    assert.equal(
      (getSkill('skill_caocao').effects ?? []).some((e) => e.kind === 'first_cast'),
      false,
    );
    assert.equal(
      (getSkill('skill_caocao').effects ?? []).some((e) => e.kind === 'vs_high_hp'),
      false,
    );
    assert.deepEqual(
      STAR_OVERRIDES.zhouyu![3]!.branches?.map((b) => b.identityLabel),
      ['火攻', '锁江'],
    );

    const gateRe =
      /自身生命低于\d+%时|目标生命低于\d+%时|本场首次施放时|若目标已被硬控|若目标有护盾/g;
    const state = createInitialPlayer(3);
    for (const e of ZHONGTU_ROSTER) {
      if (e.rarity !== 'legendary') continue;
      const tpl = UNIT_TEMPLATES.find((u) => u.id === e.id)!;
      assert.equal(getSkill(tpl.skillId).name.includes('诀'), false, `${e.id} placeholder name`);
      const line = skillDisplayFor(e.id, state)?.rulesLine ?? '';
      const seen = new Map<string, number>();
      for (const g of line.match(gateRe) ?? []) {
        seen.set(g, (seen.get(g) ?? 0) + 1);
      }
      for (const [g, n] of seen) {
        assert.equal(n, 1, `${e.id} repeats ${g} in ${line}`);
      }
    }
  });
});
