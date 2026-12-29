# 万物赋予：能力扩展与万魂侯对照

## 新能力怎么接

入口是 [shadows.ts](../../../packages/game-core/src/traits/shadows.ts) 中的 `ARTS`、`LEGACIES` 和首领组合 `formations`。行为接口与复用函数见 [abilityHooks.ts](../../../packages/game-core/src/traits/abilityHooks.ts)。这是编译期 TypeScript 定义表，不是加载外部脚本的插件系统。

1. 人物、武器、胸甲招式在 `ARTS` 声明 `trait`、`slot`、`name`、`hint` 和 `hooks`。`twist: true` 进入变招池，`summons: true` 参与空格造影。`teach` 生成首领入口、顺序、触发和解锁提示；可学招式数量与每位首领最多三招分离。可教招式还要在实际触发的己方事件中写 `lesson`，不能用装备状态代替成功触发。
2. 传承胸甲在 `LEGACIES` 声明 `needs`、文案和钩子。`needs` 是全部满足条件；自动参与对应组合的等权抽取、掉落预览和装备检视。新增候选会稀释同池旧装备，需复核每件概率、固定种子和旧档。
3. `formations` 按包含关系从上到下取第一个匹配，优先写更具体的组合；`effect` 同时声明战前提示与战斗钩子。敌方单招复用玩家定义，只有首领获得组合效果。

例如，以下仅示范新增一个使用已有时机的传承，未加入正式掉落：

```ts
echo: {
  name: '余震', needs: ['raise'], hint: '回合末攻击一名存活敌方本体。',
  hooks: {
    onRoundEnd: ({owner, foes}) => {
      const target = foes.find(u => !u.shadeOf && !u.dead && u.hp > 0);
      if (target) return {source:'echo', target, percent:50, report:`${owner.name}【余震】`};
    },
  },
},
```

测试见 [disciple.test.ts](../../../packages/game-core/src/traits/disciple.test.ts)：临时注册传承，核对候选池，穿上后序列化、读档并通过真实 `stepAuto` 结算伤害。无需修改战斗主循环。

## 触发约束

- 依次调用已赋予招式、传承、首领组合。`bind` 只在准备时运行。`traitArts` 只存 ID，运行中计数存在单位 `t3State`，读档不重放绑定。旧战斗兼容原殉影和还阳标记。
- `onSpawn` 造影；`onVanish` 消散；`guard` 判定护邻；`onIntercept` 仅替死；`onShadowKill` 仅被对手击杀，反击合并后统一过护甲、护盾、致死。`copyDamage` 改跟攻倍率。
- `onKill` 和 `onHeal` 可调用 `recall()`，成功后再扣次数；治疗沿用原有主动治疗入口。`onRoundEnd` 按阵位顺序，`oncePerTeam` 同一钩子对象每队每轮成功触发一次。攻击返回 `Strike`，不直接扣血。
- 边界：现有器纹和技能效果仍分别用 `effectAffixRuntime`、`effectRegistry`。再生、连锁的部分底层判定仍在原战斗逻辑，当前用 `bind` 接入。全新时机需扩展接口和调用点，不承诺所有能力都可仅填数据。

## 阵容对照

万魂侯单独启用连破。遗箭伤害下限为击杀者生命上限的 22%，同一人同轮再次击破为 42%，先抵护盾。更换攻击者或换轮重置；主动替死不会反击。玩家殉影、单招与两招首领不改。

固定 3 级，初始装备不动，六种阵容、两种人物赋予，每组相同 100 个种子，普通盾鸣廊三招挑战。改前借影六组全胜，遗箭每箭仅 1 点。改后 1200 场：

| 主角赋予 | 黄忠位置 | 胜场 | 平均回合 | 每场遗箭总伤害（含盾） |
|---|---|---:|---:|---:|
| 借影 | 8 号 | 100 | 5.26 | 92.86 |
| 借影 | 3 号 | 100 | 4.45 | 59.97 |
| 追击 | 8 号 | 100 | 8.85 | 43.43 |
| 追击 | 3 号 | 100 | 10.23 | 82.43 |

换位在两种打法上的快慢相反，但借影仍占优。追击独行 83 胜，另外 11 组均全胜。结果不能证明多人挑战难度足够。原 2900 场放养对照仍为单、双、三招各掉 4、33、57 件传承。真人试玩按要求跳过。

核心测试 789 项、生产构建、320/375/812/1280 四宽挑战与刷新入袋通过。主包约 1.45 MB，仍有体积警告。[手机战前](./boss-320.png) · [结算](./loot-375.png)

```sh
npm --prefix packages/game-core run build
npm --prefix packages/game-core test
npm --prefix packages/web run build
node scripts/report-disciple-counters.mjs
node scripts/report-disciple.mjs
VERIFY_OUTPUT_DIR=docs/verification/2026-12-21-ability-hooks VERIFY_NODE_MODULES=/Users/yangchenwei/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules node scripts/verify-disciple.mjs
```
