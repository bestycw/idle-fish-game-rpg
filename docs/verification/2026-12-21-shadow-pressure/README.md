# 万魂侯：同档换阵

仅调整三招挑战。使用原 `bind` 和 `onRoundEnd`，旧战斗没有绑定标记，不中途增加机制。战前和战斗共用 `exposedShadows`；估算按当前站位，轮末按剩余本体、活影重算。战败时若实际触发过噬影，显示分列或换招建议。

## 对照

主角 2 号、3 级、初始装备，普通盾鸣廊。每行使用同样的 100 个种子 `7 + 997n` 和遭遇游标 `n`。比较同一组时只改位置、人物招式或原胸甲上的赋予；不同伙伴的初始装备不等价。回合数含败局。旧版和终版分别 21 组、各 2100 场。

| 阵容 | 旧版胜场 | 终版胜场 | 终版主角倒下 | 终版平均回合 |
|---|---:|---:|---:|---:|
| 借影，独行 | 100 | 64 | 36 | 3.51 |
| 追击，独行 | 83 | 83 | 15 | 19.58 |
| 借影，周瑜 8 | 100 | 86 | 86 | 17.44 |
| 借影，周瑜 7 | 100 | 98 | 35 | 10.14 |
| 追击，周瑜 8 | 100 | 100 | 2 | 12.35 |
| 借影，黄忠 8 | 100 | 100 | 29 | 7.34 |
| 借影，黄忠 7 | 100 | 100 | 8 | 6.03 |
| 借影，黄忠 7、华佗 6 | 100 | 100 | 0 | 5.89 |

初版 6% 每影，独行仅 7 胜，黄忠 8 号队减员 71 场，压力过高。终版 3% 每影，三列分守的治疗队 100 场均未触发噬影。周瑜 8 号搭借影时，胸甲替身、再生、护邻分别 84、86、86 胜；替身把主角倒下次数降至 44，未改善胜率。不能推断所有阵容已经平衡，满队仍轻松全胜。未做真人试玩。

## 复跑

```sh
npm --prefix packages/game-core run build
node scripts/report-disciple-counters.mjs
node scripts/report-disciple-counters.mjs /path/to/previous/dist/index.js
npm --prefix packages/game-core test
npm --prefix packages/web run build
VERIFY_OUTPUT_DIR=docs/verification/2026-12-21-shadow-pressure node scripts/verify-disciple.mjs
```

浏览器脚本使用本地 5173 服务和隔离档，可用 `VERIFY_NODE_MODULES` 指向安装 Playwright 的 `node_modules`。794 项核心测试、生产构建（仍有主包体积警告）及 320、375、812、1280 四屏挑战和刷新入袋验证通过。

[首领预估](./boss-320.png) · [掉落](./loot-375.png)
