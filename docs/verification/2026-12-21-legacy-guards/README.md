# 防御传承：护主与救邻

[上轮基线](../2026-12-21-legacy-trials/README.md) · [320](trial-320.png) · [375](trial-375.png) · [812](trial-812.png) · [1280](trial-1280.png)

## 设计和边界

影葬适合借影者自己穿。保留替死时加盾，另在每轮首次自身分身被敌人击杀时给活着的本体加盾，均按分身最大生命的 50% 向下取整，至少 1。替死不占击杀额度；群攻同轮只给一次击杀盾，读档保留轮次。沿用击杀钩子，不额外派发击杀、遗箭或召回。

借尸还魂适合保护邻位输出。原本消耗一个活影只留 1 血，改为保留获救者最大生命的 30%（向下取整，至少 1）。不是治疗，不触发溢疗。无影、非正交邻位、穿戴者已倒下都不能救。获救者自带替身时优先用替身，仍留 1 血。战报记录实际保留值和获救者。没有新增交互、掉率或存档版本。

## 对照

六个普通本、5 级、主角借影且胸甲赋予替身。沿用旧三阵、每本 20 个种子时，每件 360 组，影葬与借尸还魂均从 1 次翻盘变为 7 次，其他四件指标不变。增加主角 2 号黄忠 5 号的前后相邻队，并扩为每本 100 个种子后，每件 2,400 组。旧版仅在报告进程关闭击杀盾、救邻改留 1 血。各版本均与同场无传承的原装比较，含重复的基线场次，不能解读成玩家胜率。

|传承|有触发的场次（旧→新）|受益者原本阵亡、现在存活（人次）|败转胜|胜转败|都胜且加速|
|---|---:|---:|---:|---:|---:|
|影葬|534→1531|23→154|7→47|0→0|10→38|
|借尸还魂|251→251|25→84|9→26|4→1|7→12|

按本场 UID 定位受益者，跨场按角色模板比较。存活包含超时和败局，不能代替翻盘。影葬总发盾 93,920，受益者终局总余盾 20,521；盾池混合，不把差额直接记为该胸甲的吸收量。借尸还魂同排 600 组翻盘 20 次，隔行同列 600 组零触发，治疗分列有 1 组胜转败。两件都仍可能让原本的胜局变慢。

## 压力与验证

在四阵各本 20 个种子的模拟中，仅把敌人带 `damage` 标签的技能目标改为单点或前排，每件各 480 组。影葬翻盘 10 / 16 次，借尸还魂 5 / 9 次，后者前排群攻的 9 次全部来自双人同排。此为压力实验，未改正式敌阵。下一步优先验证正式敌阵中玩家能否读出「同排救人」与「分散避伤」的取舍，再考虑难度扩展。

浏览器隔离档：种子 12968、遭遇游标 13、主角 2 号、黄忠 3 号，预置同底材且都赋予替身的两件胸甲。在灵障关口试配，参考分差 0，确认后刷新再开战，借尸还魂救黄忠一次，第 25 回合胜利，黄忠存活。旧万魂归阵样例也通过四屏。核心 806 项、前端 18 项通过，253 个核心模块无静态循环，生产构建通过，主包体积警告仍在。未做真人留存测试。

```sh
npm test --prefix packages/game-core
node scripts/check-core-cycles.mjs
node scripts/report-legacy-trials.mjs
node scripts/report-legacy-trials.mjs 100 --guards --original
node scripts/report-legacy-trials.mjs 100 --guards
node scripts/report-legacy-trials.mjs 20 --guards --single
node scripts/report-legacy-trials.mjs 20 --guards --row
packages/game-core/node_modules/.bin/tsx --test packages/web/src/lib/*.test.ts
npm run build --prefix packages/web
VERIFY_NODE_MODULES=/path/to/node_modules node scripts/verify-legacy-trials.mjs --guards
VERIFY_NODE_MODULES=/path/to/node_modules node scripts/verify-legacy-trials.mjs
```
