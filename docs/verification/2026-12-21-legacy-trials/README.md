# 传承胸甲：同底材对照与跨副本试配

[执行计划](../../superpowers/specs/2026-12-21-legacy-trials-design.md) · [窄屏](trial-320.png) · [手机](trial-375.png) · [横屏](trial-812.png) · [桌面](trial-1280.png)

## 1. 六种特效到底改变了什么

六个普通猎装本，5 级双人同列、双人同排、治疗分列，每组 20 个固定种子。主角借影、原胸甲替身；治疗队的回魂骨给织女，其余给主角。每场以相同阵容、敌阵、赋予和底材，只改变传承字段。360 场原装与 2,160 场传承，共 2,520 场。各行均为与相同的 360 场原装对照的**次数**。

| 传承 | 败转胜 | 胜转败 | 都胜且更快 | 都胜但更慢 | 同回合胜且少减员 |
|---|---:|---:|---:|---:|---:|
| 影匣 | 7 | 1 | 20 | 3 | 1 |
| 回魂骨 | 7 | 0 | 12 | 0 | 0 |
| 借尸还魂 | 1 | 0 | 2 | 0 | 3 |
| 送葬箭 | 5 | 1 | 12 | 9 | 2 |
| 影葬 | 1 | 0 | 2 | 0 | 0 |
| 万魂归阵 | 8 | 0 | 14 | 6 | 1 |

这些数字不是掉率或玩家胜率。样本包含缺少触发条件的阵容，例如没有治疗时无法利用回魂骨。治疗分列打叠盾敌阵时，回魂骨在 20 次中有 8 次翻盘、加速或同回合少减员。结果不能推广到所有队伍。

## 2. 玩家路径

历练 → 副本 → 普通 → 布阵 → 试配行囊。每次试换一件，不自动换阵或写档，确认后才穿戴。默认展示一个有利方案，其他结果折叠。按本场胜负、回合、存活本体比较；不以特效次数作为推荐分。普通猎装里的传承和应弦共享 30 组预算，困难档保留应弦，首领、镜界、镜饵、拾遗不展示此入口。

自动化样例：隔离档预设已开放区域、已学招式与三招首领，种子 23。用正式战斗和结算得到万魂归阵；在 `gear_spirit_gate` 试配给主角，原装第 25 回合超时，换装后第 25 回合获胜，正式战齐射 3 次。此例比较的是整件胸甲，不能把差异全部归给传承。仅验证同场，不预测五连。

## 3. 验证

804 项核心测试、18 项前端工具测试、生产构建通过，253 个核心模块未发现静态循环。传承在 320、375、812、1280 四种宽度验证试配、穿戴、刷新与正式战果；应弦在 320、375、1280 三种宽度验证改阵失效、回体保留与结算去重。主包体积警告仍在。

```sh
npm run build --prefix packages/game-core
node scripts/report-legacy-trials.mjs
node scripts/check-core-cycles.mjs
npm test --prefix packages/game-core
packages/game-core/node_modules/.bin/tsx --test packages/web/src/lib/*.test.ts
npm run build --prefix packages/web
VERIFY_NODE_MODULES=/path/to/node_modules node scripts/verify-legacy-trials.mjs
VERIFY_NODE_MODULES=/path/to/node_modules VERIFY_OUTPUT_DIR=docs/verification/2026-12-21-legacy-trials/arrows node scripts/verify-bag-trials.mjs
```

## 4. 下一轮

先分离「影葬」「借尸还魂」的机会与收益：固定阵容、调换相邻位置，分组比较单点集火和群攻，记录可替死次数、实际救人和余盾吸收。区分“没机会触发”和“触发了也没用”，再决定是否调整数值。尚未验证真人长期留存。
