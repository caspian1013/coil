<p align="center">
  <img src="./.github/readme/coil-mark.svg" width="76" height="76" alt="Coil mark" />
</p>

<h1 align="center">Coil</h1>

<p align="center">
  <strong>打开就能记，做完就能勾；需要时，再给 Agent 上发条。</strong>
</p>

<p align="center">
  A calm, personal task &amp; idea workbench for the coding-agent era — built on the MIT-licensed T3 Code source code.
</p>

<p align="center">
  <a href="#快速开始"><strong>快速开始</strong></a> ·
  <a href="#界面预览">界面预览</a> ·
  <a href="#三种日常同一张卡片">设计理念</a> ·
  <a href="./docs/coil.md">产品与技术设计</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/coil-list-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/coil-list-light.png" />
    <img src="./.github/readme/coil-list-light.png" width="100%" alt="Coil 主列表视图，支持明暗双主题、零配置速记、今日排期、行内改项目与仅自己处理" />
  </picture>
</p>

> **非官方说明 / Unofficial Project Notice**  
> **Coil** 是由个人独立维护的非官方开源衍生项目，基于上游 T3 Code（`v0.1.18`）的 MIT 开源代码构建，与 T3 Tools, Inc. 无关联、未经其官方认可或维护。详见 [LICENSE](./LICENSE) 与 [TRADEMARK.md](./TRADEMARK.md)。

---

## 为什么做 Coil

和 Coding Agent 一起干活久了，日常会有大量碎片：突然冒出的优化点子、跨好几个仓库的需求、顺手要确认的琐事，以及正在跑着的 Agent 线程。

重型团队看板太繁琐，纯聊天窗口又留不住待办和决策脉络。Coil 想解决的是一件很具体的事：

**把「个人待办」和「按需委派给 Agent」收进同一个轻量工作台——哪怕一次 Agent 都不用，你也愿意每天打开它管自己的事。**

---

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-list-dark.png" alt="Coil 暗色模式列表" />
      <p align="center"><sub><b>暗色模式 · 极简主列表</b> — 进行中 / 待办分组、今日排期、行内秒改项目</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-board-light.png" alt="Coil 三列看板" />
      <p align="center"><sub><b>三列看板视图</b> — 待办 / 进行中 / 等我，自由拖拽永不误触模型</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-detail-light.png" alt="Coil 渐进详情抽屉" />
      <p align="center"><sub><b>渐进式详情抽屉</b> — 普通待办极简无噪，需要时一键请 Agent 介入</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-dispatch-light.png" alt="Coil Agent 派发预览" />
      <p align="center"><sub><b>透明派发预览</b> — 先调研 / 出方案 / 直接做，确认前绝不调用任何模型</sub></p>
    </td>
  </tr>
</table>

<details>
  <summary><b>更多界面：随时全局速记（⌘⇧J）</b></summary>
  <br />
  <p align="center">
    <img src="./.github/readme/coil-quick-capture.png" width="88%" alt="Coil 全局速记弹窗" />
  </p>
</details>

---

## 三种日常，同一张卡片

新建时只需要写一句话，不用先给它贴「想法 / 需求 / 任务」的标签：

| 场景         | 使用方式                                                                    | Agent 参与                           |
| ------------ | --------------------------------------------------------------------------- | ------------------------------------ |
| **普通待办** | 随手记下 → 做完直接点勾（原地「已完成 · 撤销」、取消、重开）                | 全程零模型调用，可标记「仅自己处理」 |
| **突发想法** | 先放进收件箱 → 行内秒改项目、排进「今天」→ 自己做或取消                     | 仅在需要时请 Agent 帮忙「先调研」    |
| **复杂需求** | 记下目标 → 「出方案」并固化采纳版本 → 自己做或「按此方案实施」→ 验收 / 退回 | 仅介入你选中的一步，确认预览后才派发 |

---

## 核心设计

- **开箱即用，零配置**  
  默认本机 IndexedDB 自动初始化，打开即记第一条；内置 JSON 一键导出 / 导入备份（带去重与冲突预览）与回收站恢复，同时兼容已有文件目录存储。
- **极简视图，低干扰**  
  主界面只保留 **我的事项**（默认居中紧凑列表，可切换三列看板）、**等我**（集中处理提问、审批、方案确认与交付验收）、**已结束**（已完成 / 已取消独立区分、可检索可重开）。
- **随时速记，不打断聊天**  
  侧栏 `+` 按钮与全局快捷键 `⌘⇧J`（Windows / Linux 为 `Ctrl+Shift+J`）可在任意对话中弹出极简速记框，自动带入当前对话所属项目；也支持对话内划词摘录并一键回跳原消息。
- **不维护第二棵项目树**  
  直接复用宿主已有的项目与多仓配置；事项「归属哪个业务项目」与本轮「让 Agent 在哪个仓库执行」相互独立，个人杂事允许长期未分配。
- **人始终掌舵，不乱花 Token**  
  记录、改归属、排「今天」、拖拽排序、勾选完成永不触发模型。每次请求 Agent 都会先展示完整发送预览、目标项目与权限，确认后才执行；断线重连与多窗口操作防重复派发。

---

## 快速开始

### 环境要求

- Node.js `26.15.1`
- pnpm `12.26.0`
- Vite+（仓库内已附带 `./node_modules/.bin/vp`）

### 1. 安装依赖

```bash
vp i
```

### 2. 开发模式预览

```bash
vp run dev:web
```

启动后终端会输出本地 URL（如 `http://localhost:5173`），可直接在浏览器打开，或在桌面端加载实时热更新。

### 3. 构建并在桌面端试用（Custom Frontend）

```bash
cd apps/web
vp build
```

构建完成后会在 `apps/web/dist` 生成静态前端。打开桌面端：

1. 在系统菜单栏点击 **查看 → 使用自定义前端…**（英文菜单为 **View → Use Custom Frontend…**）。
2. 选择或粘贴绝对路径：`<你的仓库路径>/apps/web/dist`。
3. 点击 **信任并使用**，窗口会自动重载；随后在左侧栏点击 **Coil**（或按 `⌘⇧J` 随手记一条）即可使用。

> 如需切回原版界面，点击菜单栏 **查看 → 恢复内置前端（Restore Bundled Frontend）** 即可，不会影响已有会话和服务端。更多细节见 [自定义前端指南](./docs/user/custom-frontends.md)。

### 4. 运行 Coil 专项测试

```bash
./node_modules/.bin/vp test run apps/server/src/workspace/FatiaoStorage.test.ts apps/web/src/features/fatiao/
```

---

## 当前状态与路线图

- [x] 零配置本机 IndexedDB 存储、JSON 导出/导入备份与冲突预览、兼容旧文件目录与一键迁移
- [x] 「我的事项」（紧凑列表 / 三列看板）、「等我」、「已结束」完整工作流与原地「已完成 · 撤销」
- [x] 侧栏 `+` / `⌘⇧J` 全局速记、对话划词摘录与原消息回跳、「仅自己处理」防误发开关
- [x] Agent 按需委派预览（先调研 / 出方案 / 直接做）、方案版本固化、派发幂等占位（`commandId`）与轮次验收
- [ ] **后续规划**：可切换趣味搭档主题系统、手机端轻量联动、跨设备共享存储与离线收件箱

---

## 文档导航

- [Coil · 产品与技术设计](./docs/coil.md) — 完整产品原则、交互流程、数据契约与验收标准
- [自定义前端指南](./docs/user/custom-frontends.md) — 桌面端加载构建产物与热更新说明
- [开发环境配置](./docs/operations/00_development.md) — Monorepo 脚本与本地调试说明

---

## 致谢与协议

- 本项目基于 [T3 Code v0.1.18](https://github.com/pingdotgg/t3code/tree/v0.1.18) 的 MIT 开源源码衍生开发，省略了上游参考仓库目录与自动发布工作流。
- 源代码遵循 [MIT License](./LICENSE)。本仓库不包含任何 T3 商标或品牌授权，请遵守 [TRADEMARK.md](./TRADEMARK.md)。
