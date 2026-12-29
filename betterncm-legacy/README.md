# NiceNCM Legacy for BetterNCM

本插件让安装了 BetterNCM 的 32 位网易云音乐 2.10.x 支持 NiceNCM 的 Apple Music 和 Spotify 两款主题。原 64 位 NiceNCM 的源码、主题和原生模块仍保留在仓库中，本目录只负责老版本兼容层与 BetterNCM 插件打包。

## 已完成

- Apple Music 与 Spotify 双主题，复用上游主题源码并在构建时应用兼容补丁。
- BetterNCM 插件设置、插件管理入口、歌词卡片、自定义 CSS、快捷键与系统托盘行为。
- 老版客户端播放、队列、歌单、歌词、最近播放和账号快照桥接。
- 首页的推荐歌单和最近播放会按网格列数补齐最后一行。

## 构建

需要 Node.js 和 7-Zip。默认从仓库根目录读取上游源码：

```powershell
node betterncm-legacy/build.mjs
```

也可以显式指定另一份 NiceNCM 源码目录：

```powershell
node betterncm-legacy/build.mjs C:\path\to\NiceNCM
```

构建生成的插件包位于 `betterncm-legacy/release/NiceNCMLegacy-<version>.plugin`。用于浏览器测试的未打包文件位于 `betterncm-legacy/bundle/`。

## 测试

```powershell
node --test betterncm-legacy/adapter-online.test.mjs betterncm-legacy/compat.test.mjs betterncm-legacy/features.test.mjs
```

## 安装

退出网易云音乐，把 `release/NiceNCMLegacy-<version>.plugin` 复制到 `C:\betterncm\plugins`，重新启动 32 位网易云音乐。BetterNCM 会将其解压到 `C:\betterncm\plugins_runtime\NiceNCMLegacy` 并加载。

## 目录

- `build.mjs`：配对上游主题模块、注入兼容层并打包 BetterNCM 插件。
- `theme-patches.mjs`：针对上游 Apple Music 与 Spotify 模块的最小构建时补丁。
- `adapter.js`：32 位客户端状态、队列、播放与窗口桥接。
- `compat.js`：NiceNCM SDK、主题宿主、歌词与账号状态兼容层。
- `settings.js`、`app.js`：BetterNCM 设置页与主题生命周期。
- `idb-cache.js`、`online.js`、`shortcuts.js`：缓存、网络与快捷键适配。

## 许可

本目录沿用仓库根目录的 AGPL-3.0 许可，主题源码与接口设计基于 Asumiv/NiceNCM v1.2.0。
