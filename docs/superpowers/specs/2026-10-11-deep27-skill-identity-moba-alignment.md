# 深做 27 · 技能身份去同质化

> **地位：** 2026-10-11 拍板。第一批 **仅 `DEEP_TEMPLATE_IDS` 27 人**；扩展卡/kit 拼盘后续跟。  
> **原则：** 王者/LOL 等仅作 **公版人物「玩家脑子里那条玩法」的参考**——**不必像**那些游戏的具体一招；最终必须 **贴合本游戏**：九宫站位、气资源、1 招牌主动 + ★星章、职能解法核。  
> **目标：** 避免同质化（遮住名字仍能认出谁；机制指纹不撞车）。  
> **规范母体：** [skill-design-spec](./2026-08-02-skill-design-spec.md) §1–§4。

---

## 1. 为什么要改

| 问题 | 表现 | 深做 27 的改法 |
|------|------|----------------|
| Kit 拼盘 | 扩展卡像「穿透+流血+先声」换名 | 深做 **禁止** 再依赖 `composeKitSkill` 三 kit；只认 `skills.ts` + `DEEP_SKILL_OVERRIDES` + `STAR_OVERRIDES` |
| 钩子模板化 | `first_cast +0.1` 泛滥 | 每人 **主循环族** 唯一（见 §3）；★3/★6 质变不得再用纯 `skill_mult` 敷衍 |
| 公版认知错位 | 关羽像赵云、谋士都像闭气 | 按 §2 **身份表** 改 `targetPattern` / 主状态 / `effects` / 星章标题 |

**验收：** 遮住名字，看主动名 + 形状 + ★3 标题，玩家能猜出是谁；与同职能另一深做卡 **机制指纹** 不重复（见 §5）。

---

## 2. 本游戏差异化锚点（优先于「像谁」）

| 锚点 | 深做技能必须回答的问题 |
|------|------------------------|
| **九宫** | 打哪一格、列/排/十字/后排——形状是否只有这人常这么打？ |
| **气** | 开招贵不贵、打完是否还气、是否闭气/灌气——是否形成 **本场节奏** 而非纯倍率？ |
| **1 主动 + 星章** | 底板一招定身份；★3/★6 改 **玩法**（连击/结界/净化/斩杀线），不是叠 `%` |
| **职能解法** | 对遭遇是穿后排、磨盾、控场、续航——与同 `role` 另一张卡 **职责不同** |
| **典故动词** | skill-design-spec 动词表主选 1 个，状态跟着动词走 |

外部手游只用来校对：**玩家会不会把关羽当成赵云**——若会，就改形状/循环，而不是去复刻某技能。

---

## 3. 深做 27 · 玩法身份表（去撞车用）

「外部记忆」列 = 公版 + 市面游戏的粗类型（突进/控链/阵地…），**仅防撞玩家预期**，不是实现目标。

| id | 外部记忆（粗类型） | 动词 | 主动形状/轴 | 主状态/效果 | 禁克隆 |
|----|-------------------|------|-------------|-------------|--------|
| hero | 主角破妄、驱邪开路 | 驱 | single + purge | purge / 低倍 | — |
| zhaoyun | 突进切后、七进 | 穿 | pierce + backline | bleed + execute 线 | houyi, lvbu |
| guanyu | 重刀压迫、追残 | 斩 | col_focus / 前排重击 | bleed 浅层或 **无穿透** | zhaoyun |
| zhangfei | 吼开阵、硬控坦克 | 慑 | row_front 低倍 | stun + team_shield 星 | dianwei 纯盾 |
| lvbu | 单挑、破盾斩杀 | 斩 | single vs_shield | execute + high_hp | guanyu |
| dianwei | 护主、濒死反打 | 守 | guard + self_low_hp | earth / shield | zhangfei 纯吼 |
| liubei | 仁德续航、桃园 | 济/守 | team heal / shield 低伤 | team_shield + revive 星 | tangseng |
| pangtong | 连环、落凤脆阵 | 破 | surround / shred | shred_trap 向 | zhuge 闭气 |
| zhuge | 阵地控资源 | 破 | qi_drought / slow 场 | 低直伤 + 闭气 | zhouyu 火排 |
| zhouyu | 火烧排、业扩 | 扫 | row_front 火灵 | shred + surround | zhuge |
| huatuo | 残血急救 | 济 | heal + cleanse 条件 | self_low_hp 加疗 | change 月华 |
| wukong | 搅阵、十字浪 | 扫 | cross / row | first_wave + pierce | nezha |
| tangseng | 紧箍、团队净 | 济/慑 | heal + silence 单点 | cleanse + heal_block 星 | liubei |
| nezha | 冲阵、混伤灵活 | 穿/扫 | flex 近身 | flex_qi + stun 短 | wukong |
| yangjian | 天眼、稳戳后排 | 穿 | pierce backline | vs_back，**非** execute 线 | zhaoyun |
| jiangziya | 封神榜、抽气控场 | 破 | qi_drought | slow，无高爆发 | zhuge |
| daji | 魅惑连控 | 乱 | single havoc/stun | **控链** softModes | xishi |
| baigujing | 化骨、叠 debuff | 乱 | mass_slow / heal_block | sleep→压 | daji |
| nuwa | 补天、团队保 | 济 | team_heal / aegis | team_aegis | change |
| houyi | 神射点残 | 猎 | pierce lowest_hp | mark_prey / execute | zhaoyun |
| xishi | 沉鱼、封疗 | 慑 | heal_block + slow | silence 向 | daji |
| change | 月华、护盾奶 | 济 | team_aegis | regen | huatuo |
| sunbin | 减灶、陷阱破甲 | 破 | shred_trap | **唯一** shred 机关 | gongshuban（非深做） |
| xiangyu | 破釜、前排碾压 | 扫 | first_wave + high_hp | surround | lvbu |
| yuefei | 忠枪、稳戳 | 穿 | single 高倍 | slow_pin，无猎印 | zhaoyun |
| niumowang | 魔王墙、反打 | 守 | team_wall + tank | hp_guard | dianwei |
| tieshan | 芭蕉扇、群沉默 | 慑 | mass_silence / row | silence 链 | zhouyu 火 |
| niumowang | （已列） | | | | |

---

## 4. 主循环族（深做钩子 / softMode 分配）

每人 **只能占 1 族**；★3 必须体现该族，禁止 27 人里 >3 人共用「仅 first_cast 增伤」。

| 族 id | 含义 | 适用人数上限 | 典型 when | 深做示例 |
|-------|------|--------------|-----------|----------|
| `opener` | 开战定型 | ≤4 | first_cast | 项羽 first_wave、周瑜业火 |
| `cc_chain` | 控住再加码 | ≤4 | target_under_cc / has stun | 妲己、张良系 |
| `mark_chain` | 印/流血后续 | ≤4 | has bleed / mark_prey | 后羿、赵云（猎印） |
| `resource` | 抽气/闭气 | ≤3 | qi_drought / 低气 | 诸葛、姜子牙 |
| `tank_turn` | 残血/承伤 flip | ≤4 | self_hp_below | 典韦、司马懿系 |
| `support` | 净/抬/盾 | ≤4 | ally low hp / cleanse | 华佗、嫦娥 |
| `position` | 后排/列/十字 | ≤5 | backline / col / cross | 杨戬、悟空 |

实施时：`deepKits.ts` 里 `softModes` 按上表改写；**删除**与身份表冲突的 kit 残留描述。

---

## 5. 实施顺序（27 人）

1. **指纹审计**：从当前 `DEEP_SKILL_OVERRIDES` + `STAR_OVERRIDES` 导出 pattern+主状态+钩子族，标红碰撞对（关张赵、诸周、妲西施等）。  
2. **批次 A（10）**：赵云、关羽、吕布、诸葛亮、周瑜、妲己、悟空、华佗、后羿、主角 —— 玩家最熟、撞车最重。  
3. **批次 B（9）**：张飞、典韦、刘备、庞统、哪吒、杨戬、姜子牙、项羽、岳飞。  
4. **批次 C（8）**：白骨精、西施、嫦娥、孙膑、女娲、牛魔王、唐僧、铁扇。  
5. **测试**：`roster.test` 深做技能名唯一；`skillCompose.test` 关键 blurb；新增 `deep27Identity.test.ts` 检查钩子族配额。  
6. **UI**：`skillDisplayFor` 增加一行 **循环摘要**（从身份表 `oneLiner` 或 blurb 首句）。

---

## 6. 机制指纹（CI 意向）

```ts
// 深做卡 fingerprint = targetPattern + primaryStatus + softMode.when.kind（首条）
// 规则：全池相同 fingerprint ≤ 2；违规在 PR 里必须写 forbiddenClone 例外
```

---

## 7. 与扩展卡的关系（本轮不做，但口径冻结）

- 深做 27 改完后，**扩展绝品**钩子向 §3 族迁移，并删除已退场 id。  
- 珍品 24 逐步改为 **1 主 kit + 身份表一行**，不再三 kit 满配。

---

## 8. 待确认后开工

- [ ] §3 身份表：只校对「别和谁谁一个味」，**不要求像任何手游技能**  
- [ ] 批次 A 十人先动代码  
- [ ] 数值：形状/状态/星章为主，系数 ±10% 内随战报测  

确认后从批次 A 改 `deepKits.ts` / `skills.ts` / `starTracks.ts`，并用 §6 指纹约束防同质化。
