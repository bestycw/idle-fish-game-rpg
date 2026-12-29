# 万物赋予：规则组合与战斗回归

目标是复用同一个战斗时机与效果，不调整正式掉落、数值、页面或存档版本。

## 加一条组合规则

在 [招式、传承定义](../../../packages/game-core/src/traits/shadows.ts) 的 `hooks` 组合 [规则函数](../../../packages/game-core/src/traits/combatRules.ts)。例子只在 [专项测试](../../../packages/game-core/src/traits/fields.test.ts) 中注册，没有加入正式掉落。

```ts
onShieldBreak: spreadDamage({
  source: 'testShieldShock', name: '震盾',
  base: c => c.absorbed, range: 'column', rates: [.5],
  after: qiPerJump(4, 'testShieldQi', '震盾'),
})
```

同一测试传承给双方使用：破盾 20，向同列另一目标传伤 10（吸收 1、扣血 9），回气 4。次目标破盾不再次触发。正式首领没有新增这件装备。

- `onShieldBreak` 在直击破盾及溢疗灵伤破盾后调用。`onDirectHit` 也接收纯盾伤；引雷和回路用 `hpWasLost` 过滤，雷兽按扣血加吸盾计算。`onceWhileReady` 在条件成立后、寻敌前扣次数，断链不会退还。跳伤每跳重选，来源死亡后停止。
- [派生结算](../../../packages/game-core/src/combat/combat.ts) 调用 [扣盾、扣血与实疗](../../../packages/game-core/src/combat/ruleSettlement.ts)。反击、齐射、溢疗伤害保留击杀归属；追击跳过护盾；接应和传伤可触发应弦。不能把上述差别抹平成同一种普攻。
- `onHealReceived` 收集实疗，群疗完成后再分给同排最低血量比例队友。`onOverflow` 每人每轮一次，按招式与渡生互斥处理。`onStateCheck` 在环境阶段切换后执行，处理返魂等待、生根及打断；`onActionStart` 在状态扣血后结算生根。`onAllyHealCast` 按格号选择一名可复起者。
- `onLinkedHurt`、`onLinkedDamage` 仍只给旧版 `battleLinks` 记账。新内容优先走普通钩子，不向旧绑定表加枚举。存档仅记录 ID、状态及次数。通用技能、器纹、护邻、毒医和造影仍有独立入口。

## 验证

1. 固定 5 级三人队，五套赋予各 100 个种子。逐场比较序列化后的最终 `BattleState`，包括事件、日志、状态、阵位与剩余资源，500 场一致。不能由此推断所有效果都触发过，例如导流和返魂另有手工构造的自动测试。
2. 普通盾鸣廊三招首领 1200 场，胜 1183 场，与改前各组胜场、退场、平均回合、遗箭次数和伤害相同。借影六组仍全胜，未证明平衡改善。
3. 归墟、蜂巢，5 级与 20 级，开关各 100 场，共 800 场。胜场、回合总数、环境改善与首件套装数与改前相同。20 级归墟改善 25 件，蜂巢首件套装由 28 件升至 46 件。
4. 全量核心 792 项通过，Web 生产构建通过，仍有主包体积警告。没有改页面，未做真人试玩。

复跑时在改动前构建一次，将完整 `dist` 复制到独立临时目录，保留同目录下的模块与资源。改动后执行：

```sh
npm --prefix packages/game-core run build
node scripts/compare-combat-rules.mjs /path/to/baseline/dist/index.js
node scripts/report-disciple-counters.mjs
node scripts/report-trait-fields.mjs
npm --prefix packages/game-core test
npm --prefix packages/web run build
```
