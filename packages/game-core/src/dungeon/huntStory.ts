import { resolveWorldPreset } from '../items/registry.js';
import type { PlayerState } from '../shared/types.js';
import { TWIN, knowsTwin } from '../traits/twin.js';

const stories = new Map<string, [string, string]>([
  [TWIN.source, ['守卫只敲了一下盾，廊里却响了两声。', '盾卫已倒，第二声却从你的剑上响起。']],
  ['gear_arrow_lane', ['鸦群惊起，队尾那人的影子上多了一支箭。', '拔出箭，才看见尾羽上刻着一个「后」字。']],
  ['gear_raider_trail', ['树上系着三匹马，泥里却有四行蹄印。', '第四行蹄印，绕到了你们来时的路上。']],
  ['gear_spirit_gate', ['关门大开，雨却在门前折了回去。', '一滴雨穿过门槛，落在你手背上。']],
  ['gear_oil_well', ['井底的火每跳一下，伤兵的血就止住一分。', '井火熄了。药师掌心，还攥着半截灯芯。']],
  ['gear_shield_vault', ['铜门上有三道盾印，一道压着一道。', '最后一层盾散去，铜门才露出锁眼。']],
  ['gear_chaos_shrine', ['祠里没人，香炉却用你的声音发号施令。', '你掐灭最后一炷香，才听清同伴的呼喊。']],
  ['gear_warden_trial', ['门上刻着守门人的名字，最后一笔还在动。', '门开了。那一笔，原来是刀尖从背面划的。']],
]);

export function normalizeHuntStories(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return;
  return [...new Set(value.filter(id => id !== TWIN.source && stories.has(id)))];
}

export function huntClue(player: PlayerState, id: string) {
  if (resolveWorldPreset(player) !== 'xianxia') return;
  if (id === TWIN.source ? knowsTwin(player) : player.seenHuntStories?.includes(id)) return;
  return stories.get(id)?.[0];
}

export function huntEcho(player: PlayerState, id: string | undefined) {
  if (id && resolveWorldPreset(player) === 'xianxia') return stories.get(id)?.[1];
}
