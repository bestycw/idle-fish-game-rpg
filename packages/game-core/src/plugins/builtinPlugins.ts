import { scaleChainValue } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { getCultivationMetrics } from '../chapter/progressiveDisclosure.js';
import { realmExpPillFor } from '../reward/expPills.js';
import { isPluginInstalled, registerPlugin, type GamePlugin } from './pluginHost.js';

export interface DestinyDuoDef {
  id: string;
  bodyId: string;
  aspectId: string;
  title: string;
  blurb: string;
}

/**
 * 3 组「核心本体 + 特定名宿法相」宿命彩蛋合击（由官方参考插件 `plugin_destiny_duos` 零侵入挂载）。
 */
export const DESTINY_DUOS: readonly DestinyDuoDef[] = [
  {
    id: 'duo_zhaoyun_hanxin',
    bodyId: 'zhaoyun',
    aspectId: 'aspect_hanxin',
    title: '国士龙胆',
    blurb: '赵云附体韩信法相：开战全队穿透 +18，赵云每次直击追加 30% 攻破甲贯刺！',
  },
  {
    id: 'duo_guanyu_caocao',
    bodyId: 'guanyu',
    aspectId: 'aspect_caocao',
    title: '青龙挟令',
    blurb: '关羽附体曹操法相：关羽破盾或击杀时，触发青龙斩浪（45% 攻）并回馈全队 12 气！',
  },
  {
    id: 'duo_wukong_xingtian',
    bodyId: 'wukong',
    aspectId: 'aspect_xingtian',
    title: '齐天战神',
    blurb: '孙悟空附体刑天法相：受击或血量低于 65% 时激怒，横扫敌方全体 35% 攻穿盾真伤！',
  },
] as const;

export const DESTINY_DUOS_PLUGIN: GamePlugin = {
  id: 'plugin_destiny_duos',
  name: '宿命奇遇书卷',
  version: '1.0.0',
  description: '激活特定名宿间的宿命合击彩蛋，并在洞府坊市每日加供特惠当境培元丹匣。',
  builtin: true,
  setup(ctx) {
    // 1. 开战生命周期钩子：检测宿命配对并播报/赋能
    ctx.onBattleCreate((state) => {
      for (const u of state.player.units) {
        if (u.shadeOf || !u.soulAspect) continue;
        const duo = DESTINY_DUOS.find(
          (d) => d.bodyId === u.templateId && d.aspectId === u.soulAspect?.id,
        );
        if (!duo) continue;
        state.log.push(`✦ 宿命合击【${duo.title}】觉醒：${duo.blurb}`);
        if (duo.id === 'duo_zhaoyun_hanxin') {
          for (const ally of state.player.units) {
            if (!ally.shadeOf) ally.penRating += 18;
          }
        }
      }
    }, 50);

    // 2. 战斗规则总线钩子：三组宿命合击实战触发
    ctx.registerBusRule({
      id: 'plugin:destiny_duo_zhaoyun_hanxin',
      source: 'soul_aspect',
      name: '宿命·国士龙胆',
      priority: 28,
      triggers: ['on_direct_hit'],
      run(owner, busCtx) {
        if (owner.uid !== busCtx.actor.uid) return false;
        if (owner.templateId !== 'zhaoyun' || owner.soulAspect?.id !== 'aspect_hanxin') return false;
        if (!busCtx.target || !isLiving(busCtx.target)) return false;
        const dmg = scaleChainValue(owner.atk * 0.3, busCtx.chainDepth);
        busCtx.actions.dealRuleDamage(owner, busCtx.target, dmg, {
          source: 'soul_aspect',
          bypassShield: true,
          resonanceId: 'duo_zhaoyun_hanxin',
          resonanceName: '宿命·国士龙胆',
          chainGroupId: busCtx.chainGroupId,
          chainDepth: busCtx.chainDepth,
          report: (dealt) => `【宿命·国士龙胆】龙胆合兵仙，贯刺 ${busCtx.target!.name} ${dealt} 点真伤！`,
        });
        return true;
      },
    });

    ctx.registerBusRule({
      id: 'plugin:destiny_duo_guanyu_caocao',
      source: 'soul_aspect',
      name: '宿命·青龙挟令',
      priority: 28,
      triggers: ['on_shield_break', 'on_unit_kill'],
      run(owner, busCtx) {
        if (owner.uid !== busCtx.actor.uid) return false;
        if (owner.templateId !== 'guanyu' || owner.soulAspect?.id !== 'aspect_caocao') return false;
        const victim = busCtx.foes.find((f) => isLiving(f));
        if (victim) {
          const dmg = scaleChainValue(owner.atk * 0.45, busCtx.chainDepth);
          busCtx.actions.dealRuleDamage(owner, victim, dmg, {
            source: 'soul_aspect',
            resonanceId: 'duo_guanyu_caocao',
            resonanceName: '宿命·青龙挟令',
            chainGroupId: busCtx.chainGroupId,
            chainDepth: busCtx.chainDepth,
            report: (dealt) => `【宿命·青龙挟令】青龙偃月追斩 ${victim.name} ${dealt} 点！`,
          });
        }
        for (const ally of busCtx.allies.filter((a) => isLiving(a) && !a.shadeOf)) {
          busCtx.actions.grantQi(owner, ally, 12, {
            source: 'soul_aspect',
            resonanceId: 'duo_guanyu_caocao',
            resonanceName: '宿命·青龙挟令',
            chainGroupId: busCtx.chainGroupId,
            chainDepth: busCtx.chainDepth,
          });
        }
        return true;
      },
    });

    ctx.registerBusRule({
      id: 'plugin:destiny_duo_wukong_xingtian',
      source: 'soul_aspect',
      name: '宿命·齐天战神',
      priority: 28,
      triggers: ['on_ally_attacked'],
      run(owner, busCtx) {
        if (owner.templateId !== 'wukong' || owner.soulAspect?.id !== 'aspect_xingtian') return false;
        if (busCtx.target?.uid !== owner.uid && owner.hp > owner.maxHp * 0.65) return false;
        const foes = busCtx.foes.filter((f) => isLiving(f));
        if (!foes.length) return false;
        for (const foe of foes) {
          const dmg = scaleChainValue(owner.atk * 0.35, busCtx.chainDepth);
          busCtx.actions.dealRuleDamage(owner, foe, dmg, {
            source: 'soul_aspect',
            bypassShield: true,
            resonanceId: 'duo_wukong_xingtian',
            resonanceName: '宿命·齐天战神',
            chainGroupId: busCtx.chainGroupId,
            chainDepth: busCtx.chainDepth,
            report: (dealt) => `【宿命·齐天战神】战神狂怒震荡全体 ${foe.name} ${dealt} 点真伤！`,
          });
        }
        return true;
      },
    });

    // 3. 洞府坊市扩展钩子：每日特惠当境培元丹匣（与 caveMarket.ts 的 realmExpPillFor 100% 同源，严格按正价 82 折派生，零滞后零倒挂！）
    ctx.registerCaveMarketOfferProvider((state, _marketCtx) => {
      const cult = getCultivationMetrics(state);
      const chapter = Math.max(0, state.chapterCleared ?? 0);
      const marketPill = realmExpPillFor(Math.max(cult.maxTier, chapter), cult.maxLevel);
      const regularBoxCost =
        marketPill.id === 'exp_pill_4'
          ? 660
          : marketPill.id === 'exp_pill_3'
            ? 330
            : marketPill.id === 'exp_pill_2'
              ? 220
              : 100;
      const dailyCost = Math.max(40, Math.round((regularBoxCost / 3) * 2 * 0.82));
      return [
        {
          id: 'offer_plugin_destiny_pack_daily',
          kind: 'item',
          title: `特惠${marketPill.label}匣 ×2`,
          subtitle: '洞府每日 82 折直供当境培元丹 · 限购 1 份',
          goldCost: dailyCost,
          maxStock: 1,
          itemId: marketPill.id,
          itemCount: 2,
        },
      ];
    }, 50);
  },
};

export function ensureBuiltinPlugins(): void {
  if (!isPluginInstalled(DESTINY_DUOS_PLUGIN.id)) {
    registerPlugin(DESTINY_DUOS_PLUGIN);
  }
}

// 模块加载时自动安装内置官方扩展插件
ensureBuiltinPlugins();
