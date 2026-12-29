# 存档、战斗与副本一致性回归

本轮沿用 v21 存档，不迁移用户的实际存档。验证使用内存或独立浏览器上下文。

| 阶段 | 规则与复现 |
|---|---|
| P0 存档 | 种子 73，卸头和手、分解头、普通盾鸣廊战中刷新。库存保持 11 件，不强穿手套，金币不变。比较主掉落和额外掉落，忽略动态实例 ID。新会话冻结掉落随机种子；旧会话缺字段时按原公式计算。 |
| P1 战斗 | 流血、毒、卸力、侵蚀、阵位词缀共用致死入口。遗箭反杀中断群攻和传导，替身成功则继续。传导保留攻击来源，不额外派发击杀奖励。剑灵只响应伤害技能，命中与应招说明只计一次。 |
| P2 副本 | `huntOpening` 区分手动备战与明确选择的批次。五连拾遗途中回到 10 体力，重建下一场不混编、不扣费。首领败后刷新再战保留首领快照对应的技能；0 体力禁止开战，20 体力再战后剩 10。 |
| P3 装备 | 影铸源武器不能经旧预设、行囊试配或穿戴重复占用。种子 1327 原阵对照从 9 回合恢复至正式战的 8 回合；冻结绑定和源武器，不复制整个背包。 |
| P4 依赖 | 新战斗由赋予定义直接建立 `artKey`，旧快照无 ID 时仍兼容。阵容只依赖装备加成，发券不依赖领取页面的来源查询。静态检查从编译后核心公共入口出发，不包含动态加载和类型依赖。 |
| P5 反馈 | 备战显示首领及轮末风险；实际触发噬影后优先显示分列建议，战报显示招式。普通混编可保留试阵，蜂巢环境不承诺免费试阵。 |
| P6 验证 | 核心 802 项、Web 工具函数 18 项、生产构建、320/375/812/1280 四档浏览器脚本通过。主包约 1.45 MB，构建仍有体积警告。 |

## 复跑

在项目根目录执行，浏览器脚本需要本地 5173 服务、Chrome 和已安装 Playwright 的目录。

```sh
npm run build --prefix packages/game-core
node scripts/check-core-cycles.mjs
npm test --prefix packages/game-core
packages/game-core/node_modules/.bin/tsx --test packages/web/src/lib/*.test.ts
npm run build --prefix packages/web
VERIFY_NODE_MODULES=/path/to/node_modules VERIFY_OUTPUT_DIR=docs/verification/2026-12-21-architecture node scripts/verify-disciple.mjs
```

[首领面板](boss-375.png) · [窄屏重试](retry-320.png) · [横屏重试](retry-812.png) · [胜利入袋](loot-375.png)

本轮验证规则一致性，不代表真人留存或阵容平衡测试。未对已结算的历史奖励追补或回滚；更新前缺少剑灵源武器的历史试穿快照无法还原当时属性。
