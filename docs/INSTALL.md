# 安装、启用与升级说明

## 交付形式

本交付同时提供：

- 插件源码目录：`dsh-work-narrator/`（含运行时依赖 `node_modules`，可直接被当前 profile 链接）；
- 可安装发布包：`dsh-work-narrator-1.1.1.tgz`（由 `pnpm pack` 生成，不包含 `node_modules`，依赖由 DSH 的包管理器按清单安装）。

两者都遵循 DSH 的插件授权机制。推荐普通用户直接在 DSH 的 **添加插件** 输入框中填写仓库地址；离线或无法访问 GitHub 时使用 `.tgz`；开发者使用目录便于修改和重载。

当前本机 profile 最终通过 GitHub 仓库地址安装，依赖记录为 `github:wxnlP/dsh-work-narrator`；Host 配置条目、Client 状态栏槽位、右侧边栏标签槽位和设置页槽位均 active。此前也验证了 `.tgz` 安装方式。

## 方式一：在添加插件框输入 GitHub 仓库地址（推荐）

1. 打开 **Plugins（插件）→ 添加插件**。
2. 在输入框填写：

   ```text
   https://github.com/wxnlP/dsh-work-narrator
   ```

3. 点击 **安装**，按 DSH 授权提示确认。
4. 在插件列表中启用 **工作旁白**。

DSH 的安装规格解析器会把该 URL 识别为 Git 插件源，读取仓库根目录的 `package.json`，再按其中的 `dsh.bundle.patch` 与依赖完成安装；不需要预先下载 `.tgz`。

通过工具安装时对应如下：

```json
{
  "action": "install_bundle",
  "target": "https://github.com/wxnlP/dsh-work-narrator"
}
```

本机已经实测：移除现装插件后，用这个 URL 重新安装，返回 `application: applied`，profile 依赖记录为 `github:wxnlP/dsh-work-narrator`，配置条目与槽位恢复 active。

## 方式二：从 GitHub Release 下载安装包

仓库：<https://github.com/wxnlP/dsh-work-narrator>  
Release：<https://github.com/wxnlP/dsh-work-narrator/releases/latest>

```bash
curl -L -o dsh-work-narrator-1.1.1.tgz \
  https://github.com/wxnlP/dsh-work-narrator/releases/download/v1.1.1/dsh-work-narrator-1.1.1.tgz
```

下载后，在 DSH 的 **Plugins（插件）→ 添加插件** 中输入该 `.tgz` 的绝对路径，或把它的绝对路径作为 `plugin_manager` 的 `install_bundle.target`。安装包已声明依赖，由 DSH 的包管理器负责安装。

如果从源码构建：

```bash
git clone https://github.com/wxnlP/dsh-work-narrator.git
cd dsh-work-narrator
pnpm install --prod
pnpm pack --pack-destination .
```

## 依赖与版本

- DSH：`0.3.0-rc.3`（`engines.dsh: ^0.3.0-rc.3`）。
- 运行时依赖：`zod@4.6.6`、`@deepseek-ai/schemastery@~3.20.1`。
- Client 侧声明依赖 DSH 随附的 `@deepseek-ai/dsh-client-ui-sidebar-right`（右侧边栏标签系统），不向 npm 额外安装 DSH 包。
- Host 插件只导入 Node 内置模块、`zod`、`schemastery`、自身源码。
- Client 模块只通过 DSH 浏览器模块表获取 React，不导入其他 Harness Client 包作为实现库，不使用 CDN、UMD 或独立 React 安装。

## 通过 DSH 插件管理器安装

1. 打开 **Plugins（插件）→ 添加插件**。
2. 输入 `https://github.com/wxnlP/dsh-work-narrator`；或者输入下载后的 `.tgz` / `dsh-work-narrator/` 目录的绝对路径。
3. 阅读并确认 DSH 的插件授权提示。
4. 等待安装结束。查看管理器返回的 `application` 与 `warnings`，不要只看 pnpm 的退出码。
5. 如插件行仍为停用，在插件列表中启用 **工作旁白**。
6. 刷新页面（或按 DSH 提示重启）使 Client 插件进入页面。Host 激活成功不等同于页面已渲染。

对应到 `plugin_manager` 工具（如果你的会话有该工具）：

```json
{
  "action": "install_bundle",
  "target": "/absolute/path/to/dsh-work-narrator-1.1.1.tgz"
}
```

启用行时，不要猜条目 ID。用插件列表、`cordis_inspect` 的 `Config.listConfigs` 按包名 `dsh-work-narrator` 查询实际条目。本机当前行 ID 为 `include:work-narrator`，patch 行 ID 为 `work-narrator`。

## 本地目录安装的依赖说明

DSH 对本地目录的安装是**链接**，不是复制。Node 从链接目标的真实路径解析 imports；因此 `zod` 和 `schemastery` 必须能从插件目录解析。

本交付目录已经包含安装好的 `node_modules`。如果你从源码重新开始，或者换一台机器复制了目录，请先在插件目录中安装生产依赖：

```bash
cd dsh-work-narrator
pnpm install --prod
```

如果未安装依赖，管理器可能出现：

```text
failed to import: Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'zod'
```

这不是 DSH 核心问题，也不是需要修改 DSH 安装目录的问题；只需补齐插件自身依赖。使用 `.tgz` 安装时，依赖由 DSH 的包管理器按 `package.json` 安装，不需要手动进入 profile 的 `node_modules`。

## 验证安装

安装并启用后：

1. 在插件详情页确认标题为 **工作旁白 / Work Narrator**，显示中文介绍、图标和特性图。
2. 打开一个会话，确认输入框下方出现 `work-narrator` 状态栏条目；点击它后，右侧边栏出现 **工作旁白** 标签并显示摘要/历史区域。也可以从右侧边栏的标签指南打开。
3. 在设置页确认 17 个字段、保存按钮和“恢复默认设置”可用。
4. 在一个复杂任务中，确认系统提示词包含“工作旁白”规范；在连续工具调用或等待较久后，确认模型在下一个允许步骤收到汇报提醒。
5. 如使用 Browser 开发者工具，查找 `slot entry crashed` 或 `work-narrator` 相关错误；不要通过读取其他插件 DOM 来验证本插件。

本机实际验证记录见 [测试报告](TEST-REPORT.md)。本环境没有浏览器自动化权限，因此页面视觉渲染（亮暗主题、窄窗口、移动端像素级布局）未做截图级验证；已做主题令牌、槽位注册、配置表单和组件工厂的代码级检查。

## 停用、重新启用和移除

- **停用插件**：由 DSH 的插件管理器执行。Host 会移除系统提示词章节、注销投影、清除计时器与待发提醒，并中止进行中的摘要调用；Client 移除状态栏和设置页注册。
- **重新启用**：投影从已提交会话事件重建；不在会话日志里的临时摘要需要重新生成。配置（若已保存）保留在配置档案中。
- **移除 bundle**：通过 DSH 插件管理器移除。本插件不追加自定义会话事件，不写入 `plugin:` 记录，因此会话日志没有需要清理的插件事件。移除后不会安装任何远端组件。
- **升级**：新版本应继续使用 `work-narrator` 配置行和 `workNarrator` 投影键；若状态字段语义改变，需要递增投影的 `stateVersion`，让旧检查点被安全丢弃。当前版本 `stateVersion = 1`。

## 远程 SSH 工作区

不需要在远端主机安装本插件，也不需要复制状态文件。工作旁白只读取运行 DSH 的 Host 上的会话事件：

- `ssh_workspace_*` 工具调用会进入 `tool/call` / `tool/result` 事件，状态栏可显示 SSH 工作区操作；
- 对 `ssh_workspace_exec` / `ssh_workspace_shell` 中明确的 `pytest`、`npm test`、`go test`、`npm run build` 等命令，会保守分类为测试/构建；其余命令使用通用 SSH 状态；
- 远端工作区不会改变状态隔离、计时器和提醒目标。

## 与 Timeline 同时安装

两者可以同时启用。Timeline 仍使用自己的任务树、报告和侧栏；工作旁白只占用：

- `workNarrator` 投影键；
- `work-narrator:communication` 系统提示词章节；
- `conversation.composer.dock` 的 `work-narrator` 条目（order 2，只负责紧凑状态）；
- `sidebarRightTabs` 的 `work-narrator` 页面类型、guide 条目，以及 `sidebar.right.pane.tab` / `sidebar.right.pane.tab.title` 中 key 为 `dsh-work-narrator` 的面板与标签标题；
- `plugins.bundle.config` 的 `dsh-work-narrator` 设置页；
- `/work-narrator` owner RPC 通道。

这些标识与 Timeline 的投影、提示词、槽位和设置页不冲突。本机已确认 Timeline 保持启用且两个插件同时 active。

## 常见安装问题

| 现象 | 处理 |
|---|---|
| `application: failed` 且日志为 `Cannot find package 'zod'` | 本地链接安装缺少目录内依赖；在插件目录运行 `pnpm install --prod` 后，用管理器对同一行执行启用/重新组合。 |
| Host 激活但页面没有状态栏 | 确认 Client bundle 已加载，刷新页面；确认“总开关”和“工作状态栏”开启；检查是否只有简单问答，按设计不显示。 |
| 设置页不出现 | 确认插件版本包含 `client.js` 与 `dsh.client` 清单；确认 `plugins.bundle.config` 槽位键为 `dsh-work-narrator`。 |
| 配置保存被拒绝 | 检查档案是否只读、是否有旧 revision；刷新设置页后重试。 |
| 旧版本兼容失败 | 当前 `engines.dsh` 只接受 `0.3.0-rc.3` 所在的 `^0.3.0-rc.3` 范围；升级 DSH 后请用 `dsh-upgrade-plugin` 流程核对接口再调整范围，不要通过版本豁免强行加载。 |
