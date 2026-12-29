# 猎装结算减负 · 2026-12-18

范围：战利品展示、单件比较、配装预览、镜像选择与战报。没有改动战斗、掉率、奖励、配装算法或存档格式。使用独立 Chrome 上下文及测试存档。

- [两件掉落](pair-375.png)：种子 1 首战，默认没有比较器和复盘表格。320、375、1280 宽度均验证内容无需滚动。点装备可[切件、换角色](compare-375.png)，收藏后自动配装跳过该件。
- [五连七件](result-320.png)：种子 2001，从历练启动。三个宽度均验证首屏能点配装、调整队伍、再刷、连刷和返回。箭头按实际配装方案标注；逐件检查默认角色，并对照[穿戴结果](equipped-375.png)、全队战力、体力和背包。实际佩戴者优先，其次是可发现毒医的治疗者、推荐佩戴者，最后沿用当前比较角色。
- [异变](mirror/offers-375.png)：展开镜像选项不改背包；确认替换后刷新，原件已移除，镜像保留。原件穿戴或收藏后不再能直接替换。
- [战报](links/result-375.png)：相同战力下，屈原由 7 号位移到 5 号位，实战回气由无触发变为 4，刷新后仍能查看。

验证：`npm --prefix packages/web run build` 通过，仍有主包体积警告。使用已构建的 `game-core` 和运行中的 Vite 服务，设置 `VERIFY_NODE_MODULES` 指向含 Playwright 的依赖目录，`VERIFY_OUTPUT_DIR` 指向新的截图目录，分别执行 `node scripts/verify-{名称}.mjs`（名称为 `simple-play`、`quick-hunt`、`mirror`、`gear-links`、`scavenge`、`item-art`；其中 `item-art` 的输出变量为 `VERIFY_ITEM_ART_OUTPUT`）。六条流程通过。此为浏览器回归，不代表真人理解度或长期留存验证。
