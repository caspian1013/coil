<p align="center">
  <img src="./.github/readme/coil-mark.svg" width="72" height="72" alt="Coil mark" />
</p>

<h1 align="center">Coil</h1>

<p align="center">
  <strong>打开就能记，做完就能勾；需要时，再给 Agent 上发条——还能拉上水豚噜噜和噜妹一起互怼搬砖。</strong>
  <br />
  <em>A personal task, 4-column Kanban &amp; AI-agent workbench built on MIT-licensed T3 Code — with the interactive Lulu &amp; Lumei companion theme.</em>
</p>

<p align="center">
  <a href="https://github.com/caspian1013/coil/releases/latest"><strong>⚡ 下载使用</strong></a> ·
  <a href="#why-coil"><strong>为什么好用</strong></a> ·
  <a href="#minimal-mode"><strong>极简模式</strong></a> ·
  <a href="#lulu-lumei"><strong>🍊 噜噜与噜妹</strong></a> ·
  <a href="#usage"><strong>如何使用</strong></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/lulu-hero-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./.github/readme/lulu-hero-light.png" />
    <img src="./.github/readme/lulu-hero-light.png" width="100%" alt="Coil 噜噜与噜妹主题主界面：明暗自适应四列看板、顶部双人互怼剧场与任务卡片印章" />
  </picture>
</p>

> **非官方说明 / Unofficial Project Notice** — Coil 是基于上游 T3 Code（`v0.1.18`）MIT 源码构建的个人非官方衍生项目，与 T3 Tools, Inc. 无关联，详见 [LICENSE](./LICENSE) 与 [TRADEMARK.md](./TRADEMARK.md)。
>
> **主题素材说明 / Theme Asset Notice** — 内置「噜噜与噜妹」主题素材仅供个人与非商业开源娱乐使用，可在设置中自由替换 17 个槽位，或随时切回 `Coil Minimal`。

---

<a id="why-coil"></a>

## ✨ 核心模式：为什么好用

Coil 把轻量个人待办 / 4 列看板与「按需委派 Coding Agent」收进同一个入口，跑在 T3 Code 里：不需要 AI 时它就是一张安静顺手的个人清单，需要时再让 Agent 介入你选中的那一步。

- **4 列看板 + 紧凑列表**：`待办 → 进行中 → 等我 → 已完成`，拖拽改进度、完成或重开全程 **0 Token**；看板完成有 **6 秒 Toast 撤销**，列表保留 **3.5 秒原地撤销**。
- **随手记，不打断对话**：侧栏 `+` 或全局 `⌘⇧J` 随时速记，自动带入当前项目；多行粘贴自动拆条；对话划词可摘录成卡片并一键回跳原消息。
- **按需委派 Agent，人始终掌舵**：普通待办可设「仅自己处理」；需要 AI 时再选「先调研 / 出方案 / 直接做」，派发前展示完整预览，支持方案固化、验收或退回补充。
- **零配置本机即用**：默认 IndexedDB 本地持久化，支持 JSON 备份导入（含去重与冲突预览）与回收站恢复，无需另搭服务。

---

<a id="minimal-mode"></a>

## 🪶 极简模式（Coil Minimal）

默认启动即进入极简模式：安静、克制、无干扰，专注日常记录与推进；零动画，主题图片资源 **0 KB 加载**。

<table>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-board-light.png" alt="Coil Minimal 四列极简看板" />
      <p align="center"><sub><b>4 列极简看板</b> — 待办 / 进行中 / 等我 / 已完成</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-list-dark.png" alt="Coil Minimal 暗色紧凑列表" />
      <p align="center"><sub><b>暗色紧凑列表</b> — 分组清晰，行内秒改项目</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./.github/readme/coil-detail-light.png" alt="Coil 渐进式详情抽屉" />
      <p align="center"><sub><b>渐进式详情抽屉</b> — 普通待办极简无噪，需要时再请 Agent 介入</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/coil-dispatch-light.png" alt="Coil Agent 派发预览" />
      <p align="center"><sub><b>派发前透明预览</b> — 先调研 / 出方案 / 直接做，确认前绝不调用模型</sub></p>
    </td>
  </tr>
</table>

---

<a id="lulu-lumei"></a>

## 🍊 噜噜与噜妹模式（支持自定义替换主题）

想给工作台加点情绪价值时，一键切到「噜噜与噜妹」——一套会看板面、会接 Agent 事件、还会实时互怼的 **0-Token 互动陪伴层**。

<p align="center">
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/fire-write.anim.webp" width="72" alt="顶火苗狂写" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/pan-wakeup.anim.webp" width="72" alt="平底锅警告" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/office-fish.anim.webp" width="72" alt="上班摸鱼" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/off-work-pig.anim.webp" width="72" alt="下班骑猪" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/bouquet-grin.anim.webp" width="72" alt="捧花求夸" />
  &nbsp;
  <img src="./apps/web/src/features/fatiao/themes/assets/stickers/couple-cuddle.anim.webp" width="72" alt="闭眼贴贴" />
</p>

<table>
  <tr>
    <td width="50%">
      <img src="./.github/readme/lulu-hero-dark.png" alt="Coil 噜噜与噜妹主题暖暗色四列看板" />
      <p align="center"><sub><b>暖暗色 · 噜妹督工 4 列看板</b> — 顶部剧场实时变脸</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/lulu-stamp-hover.png" alt="任务动态印章悬停预览" />
      <p align="center"><sub><b>任务动态印章</b> — 悬停浮出 124×124 动图预览</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./.github/readme/lulu-orange-nest.png" alt="橘子小窝今日战报与投喂面板" />
      <p align="center"><sub><b>🍊 橘子小窝</b> — 8 档搞笑战报、投喂与 4 套氛围皮肤</sub></p>
    </td>
    <td width="50%">
      <img src="./.github/readme/lulu-sticker-dex.png" alt="36 张动态表情包图鉴" />
      <p align="center"><sub><b>36 张动图图鉴</b> — 盲盒解锁 + 一键自由全解锁</sub></p>
    </td>
  </tr>
</table>

- **双角色互怼剧场**：选择 **🎀 我是噜妹（指挥官）** 或 **🍊 我是噜噜（打工人）**，顶部剧场随看板 / 并发 / 逾期 / 深夜自动变脸，支持专属 0-Token 互怼按钮与点击 4 秒动图反应；Agent 派发 / 验收（`+2 🍊`）/ 退回也会实时接戏。
- **36 张动图图鉴 & 卡片印章**：32 张多帧 Animated WebP + 4 张经典神图；悬停卡片一键盖章（悬停浮出 124×124 动图预览）、逾期自动贴「摆烂」章；支持盲盒抽卡或一键「自由全解锁」。
- **🍊 橘子小窝 & 4 套氛围皮肤**：完成任务攒橘子、每日 8 档搞笑战报、投喂搭档、下班彩蛋；内置 **暖橘书房 / 粉甜小窝 / 泳池躺平 / 深夜台灯** 4 套明暗自适应皮肤。
- **支持替换主题 & 17 槽位工坊**：可在设置中自定义昵称、批量导入自己的 **PNG / WebP / GIF**（按文件名自动匹配）替换全部 17 个角色槽位，并一键导出 / 导入 `.coil-theme.json` 主题包，随时换成任意角色或切回极简模式。
- **克制且高性能**：平时静止零重绘，动图按需懒加载并遵循 `prefers-reduced-motion`；所有角色文案仅在前端展示，**绝不污染**发给底层 Agent 的 Prompt。

---

<a id="usage"></a>

## 🚀 如何使用

### 安装（3 步，无需 Node / 编译）

1. 前往 [GitHub Releases](https://github.com/caspian1013/coil/releases/latest) 下载 **`coil-web-dist.zip`** 并解压，得到 `coil-web-dist` 文件夹（内含 `index.html` 与 `assets/`）。
2. 打开 T3 Code 桌面端，菜单栏点击 **查看 → 使用自定义前端…**（英文为 **View → Use Custom Frontend…**）。
3. 选择解压出的 `coil-web-dist` 文件夹并点击 **信任并使用**，窗口重载后点击左侧栏 **Coil** 即可开始。

### 日常使用

- **记录与推进**：在顶部随时记一条（或任意页面按 `⌘⇧J`），拖拽卡片流转状态；需要 AI 时点「请 Agent 帮忙」，在预览中确认后再派发。
- **切换 / 替换主题**：点 Coil 右上角 **⚙ 设置 → 外观与搭档主题**，在 `Coil Minimal` 与 `噜噜与噜妹` 间一键切换、选定角色身份、切换氛围皮肤或批量替换 17 槽位贴纸。
- **切回原版前端**：菜单栏点击 **查看 → 恢复内置前端（Restore Bundled Frontend）**，不影响已有会话与数据。

<details>
<summary><b>从源码运行或自行构建（开发者）</b></summary>
<br />

```bash
vp i
vp run dev:web
cd apps/web && T3CODE_WEB_SOURCEMAP=0 ../../node_modules/.bin/vp build
```

详见 [Coil 设计文档](./docs/coil.md)、[自定义前端指南](./docs/user/custom-frontends.md) 与 [开发环境配置](./docs/operations/00_development.md)。

</details>

## 致谢与协议

- 本项目基于 [T3 Code v0.1.18](https://github.com/pingdotgg/t3code/tree/v0.1.18) 的 MIT 开源源码衍生开发。
- 源代码遵循 [MIT License](./LICENSE)，本仓库不包含任何 T3 商标或品牌授权，请遵守 [TRADEMARK.md](./TRADEMARK.md)。
- 内置「噜噜与噜妹」主题素材仅供个人与非商业开源娱乐使用；你可以自由替换 17 个槽位，或切回 `Coil Minimal`。
