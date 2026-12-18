# 第三方依赖说明

本插件源码不内嵌或再分发下列第三方代码；它们作为运行时依赖由 DSH 的包管理器安装。所列版本是 `package.json` 声明的直接依赖。

| 包 | 版本范围 | 用途 | 许可证 |
|---|---|---|---|
| `zod` | `4.6.6` | Host 会话投影状态与视图的结构校验 | MIT |
| `@deepseek-ai/schemastery` | `~3.20.1` | Host 插件 `Config` 声明、volatile 字段与设置表单投影 | MIT |

`schemastery` 自身还依赖 `@deepseek-ai/cosmokit` 与 `@standard-schema/spec`；这些传递依赖由包管理器解析。未修改其源码。

React 由 DSH 的浏览器模块表提供给 `client.js`，本插件不安装、不打包额外 React。

图标与特性预览图为本插件原创几何 SVG，未使用第三方品牌标识或受限制素材。
