# 属性兑现：坚韧与穿透

[320](gear-320.png) · [375](gear-375.png) · [812](gear-812.png) · [1280](gear-1280.png) · [现行公式](../../superpowers/specs/systems/combat.md) · [对照脚本](../../../scripts/report-attributes.mjs)

固定开局 2001，5 级主角 2、黄忠 8、华佗 7，前两人有入门装。`chaos_rite`，敌方压力 1 和 1.25，分别每人额外加 0、10、30、60 坚韧。种子 `7+997i`，每种配置先 100 场，再用不同的 300 场复核，共 3,200 场。1.25 为人工压力试验，并非改动正式关卡。基准为当前规则自然属性，不是去掉所有坚韧。

| 每人额外坚韧 | 1.25 压力前 100 胜 | 另 300 胜 | 翻盘 / 胜转败 | 后 300 额外实疗 | 后 300 挂控缩短动数 |
|---|---:|---:|---:|---:|---:|
| 0 | 47 | 143 | 0 / 0 | 0 | 1 |
| 10 | 50 | 150 | 7 / 0 | 824 | 22 |
| 30 | 52 | 158 | 16 / 1 | 2836 | 74 |
| 60 | 54 | 167 | 25 / 1 | 4553 | 132 |

标准压力四组全胜。缩短动数是施加时差值，沉眠可能提前被打醒，不能换算为实际多出手次数。额外实疗是战报中的坚韧部分，不是两场总回血之差。穿透技能用固定靶单测比较有无评级、精通及两者兼有的效果，不将上表归因给穿透。

隔离浏览器存档：20 级主角，伙伴→查看主角详情→装备→坚韧。跳过远程字体请求，核对受疗 1.6%、两动缩为一动概率 6.5% 和四屏弹窗边界。无付费或线上数据。

```sh
npm test --prefix packages/game-core
node scripts/report-attributes.mjs
node scripts/report-damage-curve.mjs 100
node scripts/check-core-cycles.mjs
packages/game-core/node_modules/.bin/tsx --test packages/web/src/lib/*.test.ts
npm run build --prefix packages/web
```
