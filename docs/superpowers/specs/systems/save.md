# 存档 / 会话系统

**万物赋予 P1（2026-12-21）。** `twin.fields` 保存已开启的再生／连锁副本环境。普通战斗快照用 `BattleState.field` 冻结环境 key、主将、前排和是否已触发，刷新、读档和原阵试穿不重抽阶段。环境触发状态不会在重复结算时再次发奖励，失败不会推进自然异种。旧档缺省为空，不会自动开启环境。[P1 验证](../../../verification/2026-12-21-trait-fields/README.md)

2026-12-20副业扩展保持v21。`gathering.route`缺省为巡采，`pendingRoute`为下次收取后切换的预约。当前批次按原路线核账，读档不补发。`pendingReroll`保存已经付费生成的新词对应的旧行、物品、层和行号，刷新后仍可保留旧行或采用新词。库存中的新词暂时生效，确认只清理待选或恢复该行，不退费、不回退种子。无效待选引用加载时丢弃，保留已到账的新结果。

**盾鸣廊存档。** `twin.arts` 是当前唯一的对象赋予表，按 `key + id` 保存人物、武器和胸甲的独立招式。`twin.binding` 仅为旧档兼容字段，读档会迁移为 `arts` 并清掉失效、错槽和未领悟项。`twin.disciple` 保存已学招式、已观察招式和累计胜场。新普通耗体猎装 `battle.shadowRules=3`，四五人队可单排夺盾，挑战冻结 `battleSession.master`。第二版在途战斗仍要求两排；第一版不启用夺盾阵或新治疗优先级。传承在首件 `inheritance` 上，镜界两件共享同一结果。

**自然奇遇（2026-12-18，优先于下文历史规则）。** `discovery` 只在常规普通耗体猎装结算时累计 `attempts`、`wins`、`met`。`battle.wild` 冻结种类、敌方编号与奖励种子；`battle.variant` 和 `twin.kind=discover` 只兼容旧在途战斗。新档 `twin.hasTwin=false` 可只拥有再生、连锁或奇物，旧档已有 `twin` 对象但缺少该字段时仍视为已学双生。`learnedTraits` 是批次展示列表，不能据此发奖。版本仍为 v21。

**交互偏好（2026-12-17）。** `twin.mirrorPreferred` 只记住手动切换的盾鸣廊异变偏好，冒险快捷刷本仍走普通模式。`twin.medicSeen` 记录已启用过毒医或已选择保留原特性。两个字段均可缺省。整批跳过只在本次播放中生效，重载沿用已保存的战斗和剩余场次，不会自动开下一场。

`twin.mirrorLosses` 是已结算异变战败次数，旧档默认 0。只影响下一次主动入境的镜像随机判定，读档与重复结算不增加次数。见[连续刷装对照](../../../verification/2026-12-17-mirror/budget.md)。

**毒医（2026-12-17）。** 当前用 `arts: [{ key: "poison", id }]` 表示人物毒医，只有已学习再生且实际装备净疗时才会生效，失去净疗自动回退普通再生。战斗快照用 `twin.targetUid` 或 `twins[].targetUid` 标记本场施毒已消耗，读档校验施术者和敌方目标。整档版本由存档模块管理，名册补齐不再将内存快照降至 v11，避免当前快照被当成旧装备档迁移。版本仍为 v21。

**异变扩展（2026-12-17）。** `twin.learned` 记录再生、连锁；旧 `binding.trait` 只在迁移时识别，当前赋予统一写入 `twin.arts`；`foldStone` 记录奇物库存/开关。开战冻结 `battle.variant`、`battle.mirrorUid` 和 `BattleState.twin.folded/assistUid`，多个赋予同时生效时使用 `BattleState.twins`，`learnedVariant` 与 `foundFoldStone` 只用于收据。`battleSession.mirror` 表示本轮借用特性位，`mirrorOffers` 随同批胜利累积，换取后移除对应候选并同步背包和收据，离开结算不保留候选。不增加存档版本。

**双生试验（2026-12-17）。** 不升版本。`PlayerState.twin` 缺失表示未学，空对象表示已经学会但未赋予。对象赋予通过 `twin.arts` 持久化，同一对象只有一条赋予，人物、武器、胸甲之间互不抢位。开战使用 `startBattleSession` 返回的 `battleSession.battle` 快照；`BattleState.twin` / `BattleState.twins` 持久化本场目标、已触发数值和多个并行链接。结算与批次只用 `learnedTwin` 提示，不能据此补发。

> 系统骨架 #11。横切所有系统。  
> **实现状态：** 本地存档；`PlayerState.version` = **16**。云/账号后置。

## 职责

- 本地存档读写（后置云/账号）
- `PlayerState.version` bump；不兼容则作废旧档
- 会话内：冒险 →（布阵/养成）→ 战斗 → 结果 → 回冒险

## 约定

- Demo：bump 即废旧档（已用）；当前 `PlayerState.version` = **16**
  - v4：`towerFloor` / 成长 roster  
  - v5：抽卡券 / `owned` / `cardShards` 等（见 gacha）  
  - v6：`stamina` / `staminaUpdatedAt`（见 stamina）  
  - v7：`chapterCleared` / `chapterNodeIndex`（见 chapter-progress）  
  - v8：`lastDailyClaimDay`（摸鱼补给日戳）  
  - v9：公版卡池换代 — 剔除旧占位 templateId；阵容重置为默认五人（决策史：[public-domain-roster](../2026-08-01-public-domain-roster-design.md)）  
  - v10：卡池扩至 24 + 成长/副本加深 — `ensureRoster` 补齐新卡  
  - v11：属性键 remap（旧双攻/急速/终伤 → 现行字段）  
  - v12：共享衣柜 `equipped` → 每角色 `characterEquip`（16 槽 remap 到 12 槽）  
  - v13：清空旧库存 / 装备栏 / 封存印（词缀生成器换代）  
  - v14：旧 5 境 remap 到 17 档天梯（`LEGACY_REALM_TIER_MAP`）  
  - **v15：** 读档后 `equipped` 恒空；穿戴只认 `characterEquip`  
  - **v16：现行。** 中土卡池：国外 id 映射或折碎片，见 [中土故事圈 §4](../2026-08-26-zhongtu-roster-circles-design.md)  
- 装备槽 **12 全开**（见 [equipment.md](./equipment.md)）；字段预留：`skinId`、套装激活态（非「未露槽」）  
- Web key 与 core `version` 可不同步；读档以 `PlayerState.version` 为准

## 代码

- `packages/game-core/src/save/player.ts`
- `packages/web/src/adapters/localSave.ts`
**万物赋予 P2（2026-12-21）。** `twin.twists` 永久记录已领悟的人物变招，先校验所属基础特性再恢复 `twin.arts`。缺省为空。`learnedTwists` 是单场及连刷收据，不用于重新授予。战中触发标记沿用单位快照。[验证](../../../verification/2026-12-21-trait-twists/README.md)
