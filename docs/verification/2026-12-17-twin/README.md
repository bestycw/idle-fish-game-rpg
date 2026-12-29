# 双生 · 第一轮复验

基于 `eba4915` 及工作区已有未提交改动。仅使用隔离存档。首次普通盾鸣廊常规胜利即可领悟；包括此前刷过但还没学会的旧档。无付费道具、日课或额外确认，不提供随机变种掉率测试结论。

## 基线与对照

在根目录先执行 `npm --prefix packages/game-core run build`，再执行 `node scripts/report-quick-hunt.mjs --review` 和 `node scripts/report-signature-rolls.mjs`。改动前本批配装 100 档从 10 胜变为 69 胜（历史文档为 68），换装 608 件，89737 仍为反例。两个器纹基础、实掷、满值各 68、69、69 胜。不能把不同版本差异当作双生效果。

`node scripts/report-twin.mjs`：每种压力取 100 个种子 `7+997i`，使用初始装备，主角 2 号、初始伙伴 5 号。每个种子复用同一初始战斗，分别不赋予、伙伴追击、伙伴胸甲保护主角。非自然走档，未发战利品。

| 盾鸣廊环境 | 无 / 追击 / 护邻胜场 | 追击触发 | 同胜且追击更快 | 护邻让主角从退场到存活 | 护邻让主角多放技能 |
|---|---|---|---|---|---|
| 当前普通本压力 0.48 | 100 / 100 / 100 | 98 | 17 | 0 | 0 |
| 人为提高到 1.0 | 31 / 32 / 33 | 100 | 7 | 8 | 24 |

原 35% 追击在普通组共追加 355 点，9 场加快；试验值 100% 共追加 1081 点。种子 7 普通组 12→10 回合，压力组护邻让主角从 0 到 5 血。压力 1.5 的探索性对照三组全败，未用作主报告。普通本保护价值仍弱，下一步先找实际存在的集火遭遇对照，不以提高全局敌人强度制造需求。

## 回归与界面

- `npm --prefix packages/game-core test`：646 项通过，含 5 项新增测试。`npm --prefix packages/web run build` 通过，仍有大包告警。
- 启动前端，使用带 Playwright 与 Chrome 的环境运行 `node scripts/verify-twin.mjs`。可设置 `VERIFY_GAME_URL`、`VERIFY_NODE_MODULES`。375×667、1280×800 均通过首获、刷新、追击、换绑、从 8 移到 5、受护格标记、护盾、再次刷新、解除。三次战斗体力 100→70。截图：[选择](choose-375.png)、[追击](attack-375.png)、[布阵](prepare-375.png)、[护邻](guard-375.png)、[桌面](choose-1280.png)。
- `VERIFY_OFFLINE_FONTS=1 VERIFY_OUTPUT_DIR=docs/verification/2026-12-17-twin/quick-hunt node scripts/verify-quick-hunt.mjs`：两种尺寸下略过双生，五连均获得 7 件、58 灵石，自动配装 6 件，战力 +189，寻访上阵后首领胜利。

尚无真人自发切换、回访或长期留存记录。秘境赋予、随机变种和融合均未上线。
