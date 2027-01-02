import { GEM_DEFS } from '../equipment/gems.js';
import { MORPH_STONE_DEFS } from '../equipment/morphs.js';
import type { WorldPreset } from '../shared/types.js';

export type ItemKind =
  | 'currency'
  | 'material'
  | 'gem'
  | 'ticket'
  | 'consumable'
  | 'quest'
  | 'cosmetic';

export type ItemCategory =
  | 'currency'
  | 'equip_upgrade'
  | 'equip_craft'
  | 'character_growth'
  | 'gacha'
  | 'consumable'
  | 'lifestyle'
  | 'quest'
  | 'dungeon_key'
  | 'cosmetic';

export type ItemStorage =
  | { type: 'gold' }
  | { type: 'currency'; key: string }
  | { type: 'enhance_stones' }
  | { type: 'equipment_fragments' }
  | { type: 'reroll_dust' }
  | { type: 'gem'; gemId: string }
  | { type: 'morph_stone' }
  | { type: 'character_exp' }
  | { type: 'materials' };

export interface ItemFlow {
  sources: string[];
  uses: string[];
}

export interface ItemDef {
  id: string;
  kind: ItemKind;
  categories: ItemCategory[];
  stackable: boolean;
  enabled: boolean;
  storage: ItemStorage;
  /** Player-facing source/use hints; system rules remain in their owning modules. */
  flow?: ItemFlow;
  tags?: ('trade_ban' | 'show_in_codex' | 'discard_ban')[];
}

function def(
  id: string,
  kind: ItemKind,
  categories: ItemCategory[],
  storage: ItemStorage,
  enabled: boolean,
  tags?: ItemDef['tags'],
  flow?: ItemFlow,
): ItemDef {
  return { id, kind, categories, stackable: true, enabled, storage, tags, flow };
}

const LIVE_CURRENCY: ItemDef[] = [
  def('gold', 'currency', ['currency'], { type: 'gold' }, true),
  def('stardust', 'currency', ['currency', 'gacha'], { type: 'currency', key: 'stardust' }, true),
  def('xiuwei', 'currency', ['currency', 'character_growth'], { type: 'currency', key: 'xiuwei' }, true),
  def('ticket', 'ticket', ['currency', 'gacha'], { type: 'currency', key: 'ticket' }, true),
  def('fate_token', 'currency', ['currency', 'gacha'], { type: 'currency', key: 'fateToken' }, true),
];

const LIVE_MATERIALS: ItemDef[] = [
  def('equipment_fragments', 'material', ['equip_craft'], { type: 'equipment_fragments' }, true, undefined,
    { sources: ['秘境行', '装备分解', '洞府吐纳'], uses: ['定向锻造', '高阶神锻'] }),
  def('mat_herb_mist', 'material', ['lifestyle', 'character_growth'], { type: 'materials' }, true, undefined,
    { sources: ['秘境行', '洞府吐纳'], uses: ['洞府炼丹'] }),
  def('mat_ore_spirit', 'material', ['lifestyle', 'equip_craft'], { type: 'materials' }, true, ['show_in_codex'],
    { sources: ['秘境行', '高阶探索'], uses: ['喂养法宝', '影铸神通'] }),
  def('enhance_stone', 'material', ['equip_upgrade'], { type: 'enhance_stones' }, true, undefined,
    { sources: ['秘境行', '洞府吐纳', '装备分解'], uses: ['装备强化'] }),
  def('reroll_dust', 'material', ['equip_upgrade'], { type: 'reroll_dust' }, true, undefined,
    { sources: ['精良以上装备分解'], uses: ['词缀洗练'] }),
];

const LIVE_GEMS: ItemDef[] = GEM_DEFS.map((g) =>
  def(g.id, 'gem', ['equip_upgrade'], { type: 'gem', gemId: g.id }, true, undefined,
    { sources: ['旧版遗留（坊市可无损折算）'], uses: ['坊市清退换淬灵石'] }),
);

const LIVE_MORPH: ItemDef[] = MORPH_STONE_DEFS.map((m) =>
  def(m.id, 'material', ['equip_upgrade', 'character_growth'], { type: 'morph_stone' }, true, [
    'show_in_codex',
  ], { sources: ['传说装备分解'], uses: ['伙伴形态绑定'] }),
);

const LIVE_OTHER: ItemDef[] = [
  def('character_exp', 'material', ['character_growth'], { type: 'character_exp' }, true),
  def('exp_pill_1', 'consumable', ['character_growth', 'consumable'], { type: 'materials' }, true, undefined,
    { sources: ['洞府吐纳', '秘境行', '坊市货栈'], uses: ['仙途服丹升级'] }),
  def('exp_pill_2', 'consumable', ['character_growth', 'consumable'], { type: 'materials' }, true, undefined,
    { sources: ['洞府吐纳', '秘境行', '坊市货栈'], uses: ['仙途服丹升级'] }),
  def('exp_pill_3', 'consumable', ['character_growth', 'consumable'], { type: 'materials' }, true, undefined,
    { sources: ['高境洞府', '秘境行', '成长里程碑'], uses: ['仙途服丹升级'] }),
  def('exp_pill_4', 'consumable', ['character_growth', 'consumable'], { type: 'materials' }, true, undefined,
    { sources: ['高境洞府', '坊市货栈', '成长里程碑'], uses: ['仙途服丹升级'] }),
];

/** 秘境策略消耗品（已开放：作为经济软泄洪口，直接转化灵石与灵草为秘境续航/奇遇筹码） */
const LIVE_EXPEDITION_CONSUMABLES: ItemDef[] = [
  def('cons_battle_rations', 'consumable', ['consumable'], { type: 'materials' }, true, undefined,
    { sources: ['秘境行脚商', '古碑奇遇', '坊市货栈'], uses: ['秘境全队回血35%'] }),
  def('cons_encounter_charm', 'consumable', ['consumable'], { type: 'materials' }, true, undefined,
    { sources: ['秘境行脚商', '坊市货栈'], uses: ['秘境奇物掉率+25%'] }),
  def('cons_wudao_tea', 'consumable', ['consumable'], { type: 'materials' }, true, undefined,
    { sources: ['秘境奇遇', '坊市货栈'], uses: ['重窥秘境岔路并下战+15气'] }),
];

/** 未开放玩法：id 占位，enabled false */
const PLANNED_CONSUMABLES: ItemDef[] = [
  def('cons_stamina_elixir', 'consumable', ['consumable'], { type: 'materials' }, false),
  def('cons_potion_atk_small', 'consumable', ['consumable', 'lifestyle'], { type: 'materials' }, false),
];

const PLANNED_LIFESTYLE: ItemDef[] = [
  def('mat_herb_fire', 'material', ['lifestyle'], { type: 'materials' }, false),
  def('mat_ore_iron', 'material', ['lifestyle', 'equip_craft'], { type: 'materials' }, false),
  def('mat_refined_spirit_ingot', 'material', ['lifestyle', 'equip_craft'], { type: 'materials' }, false),
  def('craft_kit_set_pojun', 'material', ['equip_craft'], { type: 'materials' }, false),
];

const PLANNED_QUEST: ItemDef[] = [
  def('breakthrough_token', 'material', ['character_growth'], { type: 'materials' }, false),
  def('quest_token_placeholder', 'quest', ['quest'], { type: 'materials' }, false, [
    'trade_ban',
    'discard_ban',
  ]),
];

export const ITEM_REGISTRY: Record<string, ItemDef> = Object.fromEntries(
  [
    ...LIVE_CURRENCY,
    ...LIVE_MATERIALS,
    ...LIVE_GEMS,
    ...LIVE_MORPH,
    ...LIVE_OTHER,
    ...LIVE_EXPEDITION_CONSUMABLES,
    ...PLANNED_CONSUMABLES,
    ...PLANNED_LIFESTYLE,
    ...PLANNED_QUEST,
  ].map((d) => [d.id, d]),
);

export function getItemDef(itemId: string): ItemDef | undefined {
  return ITEM_REGISTRY[itemId];
}

export function listItemDefs(opts?: { enabledOnly?: boolean }): ItemDef[] {
  const all = Object.values(ITEM_REGISTRY);
  if (opts?.enabledOnly) return all.filter((d) => d.enabled);
  return all;
}

/** BattleSettlement 字段 → 主表 itemId */
export const SETTLEMENT_FIELD_TO_ITEM_ID: Record<string, string> = {
  gold: 'gold',
  stardust: 'stardust',
  xiuwei: 'xiuwei',
  ticket: 'ticket',
  enhanceStones: 'enhance_stone',
  characterExp: 'character_exp',
};

export function resolveWorldPreset(state?: {
  narrative?: { worldPreset?: WorldPreset };
} | null): WorldPreset {
  return state?.narrative?.worldPreset ?? 'xianxia';
}
