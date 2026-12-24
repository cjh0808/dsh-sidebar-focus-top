# dsh-sidebar-focus-top

DeepSeek Harness 客户端插件：把**有新内容**的会话提到侧边栏会话列表的**最上方**，读完（状态点消失）自动归位。

**兼容性**：已验证 DSH `0.3.0-rc.4` 及 0.3.x（`^0.3.0-rc.4`）；`engines.dsh` 故意放宽为 `>=0.3.0-rc.4`，以便未来 DSH 升级时插件仍能加载并显示兼容提示。0.2.x 请使用旧版本插件。

## 它解决什么

侧边栏按工作区分组时，一个带绿点／橙点的会话藏在某个文件夹的分区里，打开它要点好几次。这个插件在最上方加一个 **最新** 分区，把这类会话直接列出来，点一下就进。

## 什么算「有新内容」

只认侧边栏本来就在显示的状态点，不额外发明判定：

| 状态点 | 含义 |
| --- | --- |
| 橙点 · 进行中 | 正在生成 / 有子智能体在跑 |
| 橙点 · 待审批 / 计划待审 / 待回答 | 停下来等你处理 |
| 绿点 · 已完成 | 后台跑完但你还没看 |

状态回到「空闲」——也就是状态点消失的那一刻——这一行立刻离开顶部。

## 行为

- **顶部一份，原位保留一份。** 顶部是快捷入口，不把会话从它所在的工作区里搬走。
- **最多 5 行**，多出来的收成一行「还有 N 条」。
- **排序**：先要你处理的（待审批／待回答），再运行中的，最后未读完成；同一档里按最近更新时间。
- **可折叠**，折叠状态记在浏览器里；重启后按当时真实状态重算，只记住折叠与否。
- **不改文件夹展开状态**，不自动展开父目录。
- 三种分组模式（按工作区 / 按工作区树 / 单列表）都生效；搜索时自动隐藏。
- 中英双语，跟随 DSH 的界面语言。
- 行内保留：点击打开、状态点实时更新、置顶标记。
- **兼容自检**：静默比对当前 DSH 版本与已验证范围；超出范围（如 DSH 升到 0.4.x）时在侧边栏顶部显示醒目提示条，写明当前版本与要求范围，方便及时更新插件。兼容时完全无感。

### 视觉分层

顶部这块要和下面的会话列表一眼分得开。DSH 亮色主题下 `bg-layer-1/2/3` 全部解析成同一个白色，**只靠背景色是看不出来的**，所以这里叠了三层线索：

1. **淡色底板** —— `interactive-bg-hover`，深色主题下它就是主要的分隔
2. **顶部发丝线** —— `box-shadow: inset 0 1px 0`，用 `state-warn-secondary`（浅橙）
3. **底部分隔线** —— `:after` 伪元素，2px，用 `state-warn-primary`（橙），把这块和下方会话封口

标题「最新」用 `state-warn-primary`（橙）加粗，右侧一条浅橙细线接到边缘，计数「3 条」用次级灰。

**为什么用橙色而不是灰或红：** 灰色发丝线在浅色侧边栏上几乎看不见，实测后换掉；红色在 DSH 里专门表示失败/错误，用在「有新内容」上会被误读；橙色本来就是 DSH 表示「需要你关注／待处理」的语义色，正好对上这个分区要传达的意思。

所有颜色都走 `--dsw-alias-*` 语义变量，明暗两套主题各自解析，**没有硬编码色值**——测试里有一条断言专门拦截硬编码颜色，因为那会把这块冻在某一个主题的配色上。


## 实现

插件不碰 DSH 的任何排序逻辑，也不改 `app.asar`：

- 数据全部来自 Cordis 服务，不复制状态：
  - `sessions.list` — 会话标题 / 时间 / 是否空白 / 是否子智能体
  - `workspaces.list` — 工作区归属、置顶集合、归档集合
  - `uiSession.sessionStatus` — 运行中 / 待处理 / 未读完成
  - `uiWorkspace.openSession` — 点行导航
- 渲染：插件自建一个 React root，挂到侧边栏列表容器上方。`sidebar.workspaces` 是 `single` 插槽且 ui-workspace 没有在列表上方开插槽，所以这是唯一能排在所有工作区分组之前的位置。
- 定位方式：锚在列表区自带的稳定属性 `[data-sidebar-list-area]` 上（DSH 0.3.0-rc.4 起存在；更早版本的 `data-slot="sidebar.workspaces"` DOM 属性已不存在），插入到列表区正上方。列表行带 `data-row-key="session:…"` / `"workspace:…"` 前缀，搜索结果行没有——同一个检查让插件在搜索时自动隐藏。刻意不依赖带哈希的 CSS 模块类名，那些每次构建都会变。
- 列表被整体替换（切换分组模式）时，由 `MutationObserver` 重新挂载；没有 MutationObserver 时插件照常工作，只是不再自动跟随重建。
- 兼容自检读 `window.__DSH_BOOT__.release.version`（Host 发布在启动图里的版本标签），用内置 SemVer caret 比较，不新增依赖；Host 不发布该字段时不误报。DSH 升级需刷新页面，因此在挂载及 `visibilitychange` / `pageshow` 时检查。

## 安装

在 DSH 里直接安装：

```powershell
dsh plugin --profile <profile> add github:cjh0808/dsh-sidebar-focus-top
```

或从 npm 安装：

```powershell
dsh plugin --profile <profile> add dsh-sidebar-focus-top
```

也可以先把仓库克隆下来，再从本地目录装：

```powershell
git clone https://github.com/cjh0808/dsh-sidebar-focus-top.git
dsh plugin --profile <profile> add ./dsh-sidebar-focus-top
```

装好后重启 DSH。卸载：

```powershell
dsh plugin --profile <profile> remove dsh-sidebar-focus-top
```

## 测试

```powershell
node test/smoke.mjs
```

用无渲染器的 React 替身真实执行 bundle，验证：注册与导出、成员判定（含归档／子智能体／空白会话的排除）、优先级排序、5 行上限与隐藏计数、标题回退、置顶标记、点击导航、中英文字典切换、无新内容时整体不渲染、视觉分层（橙色分隔线存在、无硬编码色值）、DOM 挂载与搜索隐藏、以及兼容自检（范围内静默、越界提示含实际版本与要求范围、缺版本标签不误报、`engines.dsh` 放宽约定）。

## 已知边界

- 依赖侧边栏的 DOM 形状（`data-sidebar-list-area` 锚点、`data-row-key` 前缀）。DSH 大版本升级若改这些结构，顶部提示条也可能一并找不到挂载点；插件可单独关闭，不影响本体。
- 不接管行尾「...」菜单（置顶／重命名／分支／归档）。那些操作仍走原位置的系统行。

## 许可证

MIT，见 [LICENSE](LICENSE)。
