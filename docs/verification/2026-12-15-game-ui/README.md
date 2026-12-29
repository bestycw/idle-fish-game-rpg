# 摸鱼修仙 · 手机界面试稿

独立静态设计稿，非正式客户端。以种子 2001 的六胜、五连掉落和首领挑战为样本。三屏分别展示上阵后、首领第二回合、五连配装前的独立时刻。

用浏览器打开 index.html 即可并排对照。图标使用项目已有素材，山景为原创矢量绘制。

## 正式版接入

正式 UI 已接入冒险首屏、地区地图、备战/战斗、结算掉落，以及共用的导航、状态栏、教学弹窗和战报弹窗。战斗、奖励、存档和掉落规则沿用已有 game-core。

- `formal/`：新界面端到端截图与隔离存档报告。
- `formal-world/`：地区地图、首通、回访与险境截图。
- `../2026-12-14-quick-hunt/`：玩法经济的早期验证记录，视觉截图不代表本轮正式版。

复现步骤：确保开发服务在 `http://127.0.0.1:5173/` 运行，然后在项目根目录执行：

```sh
VERIFY_NODE_MODULES=/Users/yangchenwei/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules node scripts/verify-quick-hunt.mjs
VERIFY_NODE_MODULES=/Users/yangchenwei/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules VERIFY_OUTPUT_DIR=docs/verification/2026-12-15-game-ui/formal-world node scripts/verify-adventure-world.mjs
npm --prefix packages/web run build
```

浏览器使用隔离存档；正式挑战走真实战斗引擎。自动战斗脚本有时会使用开发版「秒杀」缩短截图流程，该操作只验证结算界面，不作为战斗平衡证据。
