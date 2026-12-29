# NiceNCM Legacy for BetterNCM

NiceNCM Legacy 是一款适用于 **32 位网易云音乐 2.10.x** 的 **BetterNCM** 插件，提供 Apple Music 和 Spotify 两套主题。插件沿用客户端的播放功能、歌单、歌词、账号和最近播放记录。

支持环境：

- Windows 11
- 网易云音乐 2.10.13.202675，32 位
- BetterNCM 1.0 或更高版本
- NiceNCM Legacy 0.4.7

## 直接安装

1. 退出网易云音乐。
2. 下载 [NiceNCMLegacy-0.4.7.plugin](https://github.com/edwardsolome-pixel/NiceNCM-betterNCM-/raw/main/betterncm-legacy/release/NiceNCMLegacy-0.4.7.plugin)。
3. 把插件包复制到 `C:\betterncm\plugins`。
4. 重新启动网易云音乐，在 BetterNCM 插件管理中启用并配置 **NiceNCM Legacy**。

点击主题右上角的设置按钮，即可打开 BetterNCM 插件管理并定位到 NiceNCM Legacy。你也可以直接在这里切换或调整其他插件。

## 主要功能

- Apple Music 与 Spotify 两种主题，可在 BetterNCM 插件设置中切换。
- 首页推荐歌单按列数显示完整两行，“最近播放”显示完整一行。
- Spotify 主题中的“我创建的歌单”和“我收藏的歌单”各显示完整一行。
- 使用老版客户端现有播放队列与音源，保留其他非主题 BetterNCM 插件。
- 主题设置、歌词卡片、自定义 CSS、应用快捷键、账号快照、曲库缓存和原版迷你播放器。
- 窗口最小化、最大化、还原、关闭到托盘和退出仍由 BetterNCM 与主题处理。

## 构建与测试

需要 Node.js 和 7-Zip。

```powershell
npm run build:legacy
npm run test:legacy
npm test
```

构建脚本默认读取本仓库中的 NiceNCM SDK、主题和许可证，产物位于：

```text
betterncm-legacy/release/NiceNCMLegacy-<version>.plugin
```

详细构建说明见 [betterncm-legacy/README.md](betterncm-legacy/README.md)。
同步上游、更新补丁、测试、安装和回滚的完整步骤见 [UPDATE_GUIDE.md](UPDATE_GUIDE.md)。

## 仓库内容

| 路径 | 用途 | 处理建议 |
| --- | --- | --- |
| `betterncm-legacy/` | 32 位 BetterNCM 兼容层、构建脚本、测试与发布插件 | 保留并持续维护 |
| `src/`、`themes/`、`third_party/` | 老版插件构建时读取的 NiceNCM SDK 与双主题源码 | 保留；更新上游后需重新验证补丁 |
| `native/`、`installer/`、`plugins/NiceNCM/`、`tools/` | 原 64 位 NiceNCM 的原生模块、安装器与构建工具 | 保留用于同步和对照，老版插件构建不依赖这些目录 |
| `test/`、`docs/` | 原项目测试、开发文档与上游截图 | 保留用于回归与上游同步 |
| `UPSTREAM_README.md` | 原 NiceNCM v1.2.0 使用说明 | 保留 |
| `UPDATE_GUIDE.md` | 原作者更新后的同步、构建、安装与回滚手册 | 长期维护 |

## 上游同步说明

本 fork 当前以 NiceNCM v1.2.0 之后的提交 `c6b7dc4` 为基线。此后，上游拆分了 Apple Music 模块，并加入了 YouTube Music 等内容。直接合并这些改动会改变老版构建补丁所依赖的文件结构。

更新上游代码时，需要同步检查 `betterncm-legacy/build.mjs` 的模块清单和 `betterncm-legacy/theme-patches.mjs` 的补丁目标，然后重新运行 `npm run build:legacy`、`npm run test:legacy` 和 `npm test`。

## 许可与来源

本仓库基于 [Asumiv/NiceNCM](https://github.com/Asumiv/NiceNCM) 的 v1.2.0 源码，沿用根目录的 AGPL-3.0-only 许可。第三方来源说明见 [THIRD_PARTY.md](THIRD_PARTY.md)，原 64 位项目说明见 [UPSTREAM_README.md](UPSTREAM_README.md)。
