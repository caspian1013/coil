<p align="center">
  <img src="./.github/readme/coil-mark.svg" width="76" height="76" alt="Coil mark" />
</p>

<h1 align="center">Coil</h1>

<p align="center">
  <strong>打开就能记，做完就能勾；需要时，再给 Agent 上发条——还能拉上水豚噜噜和噜妹一起互怼搬砖。</strong>
</p>

<p align="center">
  <em>A personal task, 4-column Kanban &amp; AI-agent workbench built on MIT-licensed T3 Code — featuring the interactive animated <strong>Lulu &amp; Lumei (噜噜与噜妹)</strong> companion theme.</em>
</p>

<p align="center">
  <a href="https://github.com/caspian1013/coil/releases/latest"><strong>⚡ 10 秒免编译下载</strong></a> ·
  <a href="#lulu-lumei"><strong>🍊 噜噜与噜妹主题</strong></a> ·
  <a href="#kanban-workflow"><strong>4 列看板与工作流</strong></a> ·
  <a href="#preview"><strong>界面预览</strong></a> ·
  <a href="#quick-start"><strong>快速开始</strong></a> ·
  <a href="./docs/coil.md"><strong>设计文档</strong></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/lulu-hero-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/lulu-hero-light.png" />
    <img src="./.github/readme/lulu-hero-light.png" width="100%" alt="Coil 噜噜与噜妹主题主界面：明暗自适应四列看板、顶部双人互怼剧场与任务卡片印章" />
  </picture>
</p>

<p align="center">
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/fire-write.anim.webp" width="88" alt="顶火苗狂写" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/pan-wakeup.anim.webp" width="88" alt="平底锅警告" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/office-fish.anim.webp" width="88" alt="上班摸鱼" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/off-work-pig.anim.webp" width="88" alt="下班骑猪" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/bouquet-grin.anim.webp" width="88" alt="捧花求夸" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/couple-cuddle.anim.webp" width="88" alt="闭眼贴贴" />
</p>

<p align="center"><sub>↑ 现场营业的 6 张动图，更多表情和互动都在应用里等你戳。</sub></p>

> **非官方说明 / Unofficial Project Notice**  
> **Coil** 是由个人独立维护的非官方开源衍生项目，基于上游 T3 Code（`v0.1.18`）的 MIT 开源源码构建，与 T3 Tools, Inc. 无关联、未经其官方认可或维护。详见 [LICENSE](./LICENSE) 与 [TRADEMARK.md](./TRADEMARK.md)。
>
> **主题素材说明 / Theme Asset Notice**  
> 内置「噜噜与噜妹」主题素材随仓库提供，仅供个人与非商业开源娱乐使用；你可以在设置里自由替换全部 17 个槽位，或随时切回 `Coil Minimal` 极简模式。

---

<a id="lulu-lumei"></a>

## 🍊 主打特色：「噜噜与噜妹」深度动图互动工作台

这不是一层换张壁纸的「皮肤」——而是一套会看板面、会接 Agent 事件、还会跟你实时互怼的 **0-Token 互动陪伴层**。从顶部剧场到任务卡片印章，每一次变脸都对应你真实的待办与 Agent 进度；把它关掉，Coil 依然是那个安静利落的极简工作台。

### 🎭 双角色不对称互怼剧本

在设置里打开「噜噜与噜妹」，再挑一个你今天的身份——同一张看板，两套完全不对称的互动剧本：

| 互动维度                     | 🎀 我是噜妹（指挥官模式）                                                                                                                                                                                       | 🍊 我是噜噜（打工人 / 摸鱼模式）                                                                                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **顶部剧场人设 & 实时变戏**  | 剧场主角是打工人「噜噜」：待办正常时随叫随到听候吩咐；Agent 狂肝时头顶冒火喊你先喝茶；3+ 并发时一起敲到键盘冒烟；「等我」堆积时满头问号催你拍板；逾期时暗中观察催办；深夜劝你骑小猪下班；全清后戴墨镜躺平贴贴。 | 剧场主角换成督工「噜妹」：待办正常时泡好热茶陪你慢慢来；Agent 狂肝时亲自下场盯进度条；3+ 并发时吐槽键盘敲冒烟；「等我」堆积时直接举平底锅喊救火；逾期时催你救火；深夜劝你骑小猪下班；全清后戴墨镜躺平贴贴。 |
| **专属 0-Token 互怼按钮**    | `催一下噜噜` · `平底锅警告` · `赏颗橘子 🍊`                                                                                                                                                                     | `向噜妹交差` · `申请摸鱼 5 分钟`（带加权平底锅驳回盲盒：急活未清必被驳回，其余时候也可能被「平底锅骑脸」）· `哭哭太难了`                                                                                    |
| **点击 76×76 剧场大图**      | 噜噜原地变脸，随机甩梗并播放 4 秒真动图；再戳一下，它可能就给你表演键盘敲出火星子。                                                                                                                             | 噜妹原地变脸，端茶、夸夸、平底锅警告随机掉落；4 秒后自动回到当前看板的实时状态。                                                                                                                            |
| **Agent 派发 / 验收 / 退回** | 派发与开工时骑小电驴冲锋；验收通过弹出「大桔已定 **+2 🍊**」；退回返工立刻认怂「知道错了 / 泪水蒙蔽双眼」。                                                                                                     | 同一组 Agent 事件换噜妹督工接戏：盯着开工、验收发双倍橘子、退回照样押回去返工；所有台词只活在界面气泡里，**0 Token** 不进模型。                                                                             |

> 点击剧场 76×76 主形象即可原地变脸并播放 4 秒真动图；角色互动全部发生在本机界面，消耗 0 Token，也绝不改写给底层 Coding Agent 的工程提示词。

<a id="preview"></a>

### 📸 一眼入坑：4 张实测界面

<table>
  <tr>
    <td width="50%">
      <img src="./.github/readme/lulu-hero-dark.png" alt="Coil 噜噜与噜妹主题暖暗色四列看板" />
      <p align="center"><sub><b>暖暗色 · 噜妹督工 4 列看板</b> — 顶部剧场实时变脸，四列卡片一眼看清</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/lulu-stamp-hover.png" alt="任务动态印章悬停预览" />
      <p align="center"><sub><b>任务动态印章 · 悬停浮出 124×124 动图预览</b> — 给任务卡盖个「问题不大」</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./.github/readme/lulu-orange-nest.png" alt="橘子小窝今日战报与投喂面板" />
      <p align="center"><sub><b>🍊 橘子小窝 · 8 档搞笑战报、投喂与 4 套氛围皮肤</b> — 看看今天是卷王还是摸鱼王</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/lulu-sticker-dex.png" alt="36 张动态表情包图鉴" />
      <p align="center"><sub><b>36 张动图图鉴 · 盲盒解锁 + 一键自由全解锁</b> — 抽到的表情都能给卡片盖章</sub></p>
    </td>
  </tr>
</table>

### 四大好玩又克制的细节亮点

- **36 张动图图鉴 + 卡片情绪印章**：32 张多帧 Animated WebP + 4 张经典神图（`问题不大`、`摆烂`、`大桔已定`、`暗中观察`）；卡片悬停一键盖章，逾期未动自动贴「摆烂」提醒章；盲盒抽到的全部表情都能给卡片盖章，也支持一键开启「自由全解锁」。
- **🍊 橘子养成与 4 套氛围皮肤**：手动完成 `+1 🍊`、Agent 验收 `+2 🍊`、连续开工天数统计、花 `1 🍊` 投喂搭档、随时点「下班结算彩蛋 🐷」；内置 **暖橘书房 / 粉甜小窝 / 泳池躺平 / 深夜台灯** 4 套明暗自适应氛围皮肤。
- **17 槽位自定义贴纸工坊**：支持批量导入 PNG / WebP / GIF（单张 ≤ 1.5MB，按文件名自动匹配槽位），纯存本机 IndexedDB；一键导出 / 导入 `.coil-theme.json` 主题包，轻松扩展任意开源萌宠或二次元双角色搭档。
- **性能与工程洁癖底线**：平时静止不重绘，仅在悬停、事件触发或主动开启「顶部剧场常驻动图」时播放动图（默认短促 2.8 秒，并遵循 `prefers-reduced-motion`）；所有动图按需懒加载，切回 `Coil Minimal` 后主题图片资源 **0 KB 加载**；发给底层 Coding Agent 的 Prompt **100% 纯净无角色扮演污染**。

---

<a id="kanban-workflow"></a>

## 📋 实用底座：4 列看板 × 个人待办 × AI Agent 委派

把噜噜和噜妹收起来，Coil 的底子仍是一张安静、利落、零配置的个人工作台：**把「个人待办」和「按需委派给 Agent」收进同一个轻量入口——哪怕一次 Agent 都不用，你也愿意每天打开它。**

### 三种日常，同一张卡片

| 场景         | 使用方式                                                                                          | Agent 参与                           |
| ------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **普通待办** | 随手记下 → 做完直接点勾（看板 6 秒 Toast 撤销；列表 3.5 秒原地「已完成 · 撤销」；也可取消或重开） | 全程零模型调用，可标记「仅自己处理」 |
| **突发想法** | 先记一句放进收件箱 → 行内秒改项目、排进「今天」→ 自己做或取消                                     | 仅在需要时请 Agent 帮忙「先调研」    |
| **复杂需求** | 记下目标 → 「出方案」并固化采纳版本 → 自己做或「按此方案实施」→ 验收 / 退回                       | 仅介入你选中的一步，确认预览后才派发 |

### 🧱 4 列看板工作流

- **四列流转**：`待办 → 进行中 → 等我 → 已完成`。拖到「已完成」即完成，拖出「已完成」即重开；拖动只改变进度与顺序，**永远不会调用模型**。
- **两套撤销手感**：看板完成弹出 **6 秒 Toast 撤销**；列表保留 **3.5 秒原地撤销**，手滑勾错也能一键回头。
- **随手记不打断聊天**：侧栏 `+` 或全局 `⌘⇧J`（Windows / Linux 为 `Ctrl+Shift+J`）随时弹出速记框，自动带入当前对话所属项目；对话内划词可摘录成卡片，并一键回跳原消息。
- **人始终掌舵**：记录、改归属、排「今天」、拖拽排序、勾选完成都不花 Token；每次请求 Agent 前先展示完整发送预览与权限，支持「仅自己处理」防误触，断线重连与多窗口防重复派发。
- **零配置且可备份**：默认使用本机 IndexedDB，打开即记；设置里可一键导出 / 导入 JSON 备份（带去重与冲突预览）与回收站恢复，同时兼容已有文件目录存储。

<details>
<summary><b>偏爱极致安静？一键切回「默认极简 (Coil Minimal)」</b></summary>
<br />
<p align="center">
  <img src="./.github/readme/coil-board-light.png" width="92%" alt="Coil Minimal 四列极简看板：待办、进行中、等我、已完成" />
</p>
<p align="center"><sub><b>4 列极简看板</b> — 待办 / 进行中 / 等我 / 已完成，拖拽即流转，全程 0 Token</sub></p>
<table>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-list-dark.png" alt="Coil Minimal 暗色列表" />
      <p align="center"><sub><b>暗色主列表</b> — 进行中 / 待办分组、今日排期、行内秒改项目</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-detail-light.png" alt="Coil 渐进详情抽屉" />
      <p align="center"><sub><b>渐进式详情抽屉</b> — 普通待办极简无噪，需要时再请 Agent 介入</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-dispatch-light.png" alt="Coil Agent 派发预览" />
      <p align="center"><sub><b>透明派发预览</b> — 先调研 / 出方案 / 直接做，确认前绝不调用任何模型</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-quick-capture.png" alt="Coil 全局速记弹窗" />
      <p align="center"><sub><b>随时全局速记（⌘⇧J）</b> — 任意对话里随手记一条，自动带入当前项目</sub></p>
    </td>
  </tr>
</table>
</details>

---

<a id="quick-start"></a>

## 🚀 快速开始（含开启「噜噜与噜妹」主题 3 步指引）

默认启动是安静的 `Coil Minimal`。推荐直接下载发布包，10 秒免编译加载自定义前端；需要开发或自行构建时再走源码方式。进入 Coil 后，再花 30 秒把水豚搭档叫出来。

### ⚡ 方式一：10 秒免编译体验（推荐，无需 Node / 编译）

1. 前往 [GitHub Releases](https://github.com/caspian1013/coil/releases/latest) 下载 **`coil-web-dist.zip`** 并解压（得到 `coil-web-dist` 文件夹，内含 `index.html` 与 `assets/`）。
2. 打开已安装的 T3 Code 桌面端，在系统菜单栏点击 **查看 → 使用自定义前端…**（英文为 **View → Use Custom Frontend…**）。
3. 选择刚才解压出的 `coil-web-dist` 目录并点击 **信任并使用**，窗口自动重载后点击左侧栏 **Coil** 即可使用！

> 如需切回原版界面，点击菜单栏 **查看 → 恢复内置前端（Restore Bundled Frontend）** 即可，不会影响已有会话和服务端。更多细节见 [自定义前端指南](./docs/user/custom-frontends.md)。

### 🛠️ 方式二：从源码开发或自行构建

#### 环境要求

- Node.js `26.15.1`
- pnpm `12.26.0`
- Vite+：仓库内已附带 `./node_modules/.bin/vp`（若 `vp` 不在 PATH，直接使用该路径即可）

#### 1. 安装依赖

```bash
vp i
```

#### 2. 开发模式预览

```bash
vp run dev:web
```

启动后终端会输出本地 URL（如 `http://localhost:5173`），可直接在浏览器打开，或在桌面端加载实时热更新。

#### 3. 构建并在桌面端试用（Custom Frontend）

```bash
cd apps/web && T3CODE_WEB_SOURCEMAP=0 ../../node_modules/.bin/vp build
```

构建完成后会在 `apps/web/dist` 生成静态前端。打开桌面端：

1. 在系统菜单栏点击 **查看 → 使用自定义前端…**（英文菜单为 **View → Use Custom Frontend…**）。
2. 选择或粘贴绝对路径：`<你的仓库路径>/apps/web/dist`。
3. 点击 **信任并使用**，窗口会自动重载；随后在左侧栏点击 **Coil**（或按 `⌘⇧J` 随手记一条）即可使用。

### ✨ 开启「噜噜与噜妹」主题（3 步）

1. 打开 Coil 右上角 **⚙ 设置**。
2. 在「外观与搭档主题」中选择 **「噜噜与噜妹」**。
3. 挑选你的身份——**「我是噜妹 · 指挥噜噜」** 或 **「我是噜噜 · 噜妹督工」**，回到主界面戳戳顶部剧场、打开「橘子小窝」、给任务卡盖个章。

> 设置里还能修改两人昵称、开启「安静模式 / 顶部剧场常驻动图 / 拖延自动贴催办章」、切换 4 套氛围皮肤、替换 17 槽位贴纸，或随时切回 `Coil Minimal`。

### 🧪 运行 Coil 专项测试

```bash
./node_modules/.bin/vp test run apps/server/src/workspace/FatiaoStorage.test.ts apps/web/src/features/fatiao/
```

---

## 🗺️ 当前状态与路线图

- [x] 零配置本机 IndexedDB、JSON 导出 / 导入备份（去重与冲突预览）、回收站恢复与旧文件目录兼容
- [x] 「我的事项」、「等我」、「已结束」完整工作流，4 列看板（待办 / 进行中 / 等我 / 已完成）与紧凑列表随意切换
- [x] 看板拖拽完成 / 重开、6 秒 Toast 撤销、列表 3.5 秒原地撤销
- [x] 侧栏 `+` / `⌘⇧J` 全局速记、对话划词摘录与原消息回跳、「仅自己处理」防误发开关
- [x] Agent 按需委派预览（先调研 / 出方案 / 直接做）、方案版本固化、幂等派发与轮次验收
- [x] 「噜噜与噜妹」双角色主题：不对称互怼剧本、顶部实时剧场、0-Token 互动按钮与 Agent 事件反应
- [x] 36 张动态表情图鉴（32 张 Animated WebP + 4 张经典神图）、盲盒解锁、自由全解锁、卡片情绪印章与逾期自动贴章
- [x] 橘子小窝：8 档搞笑战报、橘子养成与投喂、下班结算彩蛋、4 套明暗自适应氛围皮肤
- [x] 17 槽位自定义贴纸工坊、批量按文件名匹配导入与 `.coil-theme.json` 主题包导出 / 导入
- [ ] **后续规划**：手机端轻量 PWA 与搭档陪伴联动、多设备同步与离线收件箱、社区可分享主题包

---

## 📚 文档导航

- [Coil · 产品与技术设计](./docs/coil.md) — 完整产品原则、交互流程、数据契约与验收标准
- [自定义前端指南](./docs/user/custom-frontends.md) — 桌面端加载构建产物与热更新说明
- [开发环境配置](./docs/operations/00_development.md) — Monorepo 脚本与本地调试说明

---

## 致谢与协议

- 本项目基于 [T3 Code v0.1.18](https://github.com/pingdotgg/t3code/tree/v0.1.18) 的 MIT 开源源码衍生开发，省略了上游参考仓库目录与自动发布工作流。
- 源代码遵循 [MIT License](./LICENSE)。本仓库不包含任何 T3 商标或品牌授权，请遵守 [TRADEMARK.md](./TRADEMARK.md)。
- 内置「噜噜与噜妹」主题素材仅供个人与非商业开源娱乐使用；你可以自由替换 17 个槽位，或切回 `Coil Minimal`。
