# NiceNCM Legacy 兼容程序操作与上游更新说明

本文说明这个 fork 的日常使用方式，以及原作者更新 NiceNCM 后，如何安全同步、重新适配、测试并发布 32 位 BetterNCM 插件。

## 项目位置与用途

仓库位置：

```text
E:\Vibe Coding项目\NiceNCM(fork)
```

远程仓库：

- `origin`：`https://github.com/edwardsolome-pixel/NiceNCM-betterNCM-.git`
- `upstream`：`https://github.com/Asumiv/NiceNCM.git`

目录用途：

- `betterncm-legacy/`：32 位云音乐 2.10.x 的兼容层、主题补丁、构建脚本、测试和发布插件。
- `src/`、`themes/`、`third_party/`：老版构建会读取的 NiceNCM SDK、Apple Music 与 Spotify 主题源码。
- `native/`、`installer/`、`plugins/NiceNCM/`、`tools/`、`test/`、`docs/`：原 64 位 NiceNCM 的源码与文档，保留用于同步和对照。
- `UPSTREAM_README.md`：原 64 位 NiceNCM 的完整说明。

当前兼容版本为 `0.4.8`，构建基线是 NiceNCM v1.2.0 之后的 `c6b7dc4`。上游后来拆分了 Apple Music 模块并加入 YouTube Music 等内容，因此不能直接把最新上游合并后发布。

## 日常安装与使用

1. 完全退出网易云音乐。
2. 选好要安装的插件包。以当前版本为例：

```text
E:\Vibe Coding项目\NiceNCM(fork)\betterncm-legacy\release\NiceNCMLegacy-0.4.8.plugin
```

3. 把插件包复制到以下目录，确保目录中只保留一个版本的 NiceNCM Legacy：

```text
C:\betterncm\plugins
```

4. 重新启动 32 位网易云音乐。
5. 在 BetterNCM 插件管理中启用并设置 **NiceNCM Legacy**。

主题右上角的设置按钮会打开 BetterNCM 插件管理，并定位到 NiceNCM Legacy。切换主题、自定义 CSS、快捷键、歌词卡片和其他插件设置都在这里完成。

## 检查仓库与同步上游

进入项目目录并确认工作区干净：

```powershell
Set-Location 'E:\Vibe Coding项目\NiceNCM(fork)'
git status --short --branch
```

如果仓库中没有 `upstream` 远程，先添加一次：

```powershell
git remote add upstream https://github.com/Asumiv/NiceNCM.git
```

获取两个远程仓库的更新，查看上游新增的提交和文件差异：

```powershell
git fetch origin
git fetch upstream
git log --oneline HEAD..upstream/main
git diff --stat HEAD..upstream/main
```

如果 `git fetch upstream` 成功，且 `git log --oneline HEAD..upstream/main` 没有输出，说明当前分支已包含上游最新提交。

## 安全更新流程

更新前先切回 `main`，确认工作区没有未提交修改，再保留一个可回退分支：

```powershell
git switch main
$dirty = @(git status --porcelain)
if ($dirty.Count -gt 0) { throw '工作区有未提交修改，请先提交或暂存。' }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
git branch "backup/pre-upstream-$stamp"
git switch -c "sync/upstream-$stamp"
git merge --no-ff upstream/main
```

后续命令建议在同一个 PowerShell 窗口执行。

合并时按以下原则处理：

- `UPSTREAM_README.md`、`src/`、`themes/`、`third_party/` 接受上游更新。
- 如果 `README.md` 出现冲突，保留本 fork 的老版安装说明，再把上游需要保留的内容放进 `UPSTREAM_README.md`。
- 如果 `package.json` 出现冲突，同时保留上游脚本和 `build:legacy`、`test:legacy`。
- `betterncm-legacy/` 中的兼容代码按新 SDK、主题结构逐项适配。

合并完成后，与备份分支对比，查看哪些文件有改动：

```powershell
git diff --name-status "backup/pre-upstream-$stamp"
```

## 修改兼容层

### 1. 更新模块清单

打开：

```text
betterncm-legacy/build.mjs
```

重点检查 `apple`、`spotify`、`sdkHelpers`、`onlineSdk` 四个数组。

如果上游新增、移动或重命名了主题文件和 SDK 文件，需要同步修改这些数组。构建报 `ENOENT` 时，通常表示这里仍然指向旧路径。

### 2. 更新主题补丁

打开：

```text
betterncm-legacy/theme-patches.mjs
```

构建出现以下错误时，表示上游改动了补丁目标：

```text
Theme patch target not found: ...
```

先在 `src/` 或 `themes/` 中找到对应功能的新位置，再更新 `applyThemePatches` 中的源文件分支和目标字符串。补丁应保持最小范围，只修改老版布局、交互和兼容逻辑。

当前需要重点核对的补丁包括：

- Apple Music 首页网格标记、最近播放、推荐歌单两行显示。
- Apple Music 响应式网格和卡片数量限制。
- Spotify 首页最近播放、推荐歌单两行、个人歌单一行。
- 上游 `src/sdk/library.js` 对旧推荐缓存的重新加载。

### 3. 更新 SDK 与客户端桥接

如果上游改变了以下接口，需要同步检查 `betterncm-legacy/compat.js`、`adapter.js` 和 `app.js`：

- `sdk.recommendations`
- `sdk.playlists`
- `sdk.cloud`
- `sdk.comments`
- `sdk.lyrics`
- 账号、最近播放和播放队列状态
- 主题注册与设置字段

### 4. 提升插件版本

修改：

```text
betterncm-legacy/manifest.json
```

把 `version` 改为新版本号。搜索旧版本号，更新两份 README 中的下载链接：

```powershell
rg "0\.4\.5" README.md betterncm-legacy/README.md
```

新版本的构建产物会写入：

```text
betterncm-legacy/release/NiceNCMLegacy-<version>.plugin
```

## 构建与自动测试

需要 Node.js 和 7-Zip。执行：

```powershell
npm run build:legacy
npm run test:legacy
npm test
```

预期结果：

- `build:legacy` 输出新的 `.plugin` 文件并通过压缩包完整性检查。
- `test:legacy` 通过全部适配测试。
- `npm test` 通过上游回归测试；依赖本地编译产物的项目可能显示为跳过。

## 安装新构建版本

请先核对网易云音乐的安装路径。脚本会先检查新包，备份并校验现有插件，再复制并校验新包。校验通过后，脚本会强制关闭网易云音乐，删除旧包，安装新包，清理插件运行目录并重新启动网易云音乐。备份目录已由 `betterncm-legacy/.gitignore` 排除，不会进入 Git 提交。

```powershell
$ErrorActionPreference = 'Stop'
$project = 'E:\Vibe Coding项目\NiceNCM(fork)'
$manifest = Get-Content "$project\betterncm-legacy\manifest.json" -Raw | ConvertFrom-Json
$package = Join-Path $project "betterncm-legacy\release\NiceNCMLegacy-$($manifest.version).plugin"
$plugins = 'C:\betterncm\plugins'
$backup = Join-Path $project 'betterncm-legacy\backup\plugins'
$cloudMusic = 'C:\Program Files\NetEase\CloudMusic\cloudmusic.exe'

if (-not (Test-Path -LiteralPath $package -PathType Leaf)) {
  throw "未找到插件包：$package"
}
if (-not (Test-Path -LiteralPath $plugins -PathType Container)) {
  throw "未找到 BetterNCM 插件目录：$plugins"
}
if (-not (Test-Path -LiteralPath $cloudMusic -PathType Leaf)) {
  throw "未找到网易云音乐：$cloudMusic"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
$existing = @(Get-ChildItem -LiteralPath $plugins -Filter 'NiceNCMLegacy-*.plugin' -File)

foreach ($item in $existing) {
  $saved = Join-Path $backup $item.Name
  Copy-Item -LiteralPath $item.FullName -Destination $saved -Force
  if ((Get-FileHash -LiteralPath $saved -Algorithm SHA256).Hash -ne
      (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash) {
    throw "旧插件备份校验失败：$($item.Name)"
  }
}

$targetPlugin = Join-Path $plugins (Split-Path -Path $package -Leaf)
$newPlugin = "$targetPlugin.new"
Copy-Item -LiteralPath $package -Destination $newPlugin -Force
if ((Get-FileHash -LiteralPath $newPlugin -Algorithm SHA256).Hash -ne
    (Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash) {
  throw '新插件包复制校验失败。'
}

Get-Process cloudmusic -ErrorAction SilentlyContinue | Stop-Process -Force
foreach ($item in $existing) {
  Remove-Item -LiteralPath $item.FullName -Force
}

Move-Item -LiteralPath $newPlugin -Destination $targetPlugin -Force

$runtime = 'C:\betterncm\plugins_runtime\NiceNCMLegacy'
if (Test-Path -LiteralPath $runtime) {
  Remove-Item -LiteralPath $runtime -Recurse -Force
}

Start-Process -FilePath $cloudMusic
```

如果 32 位网易云音乐安装在其他目录，请修改 `$cloudMusic`。复制或校验失败时，脚本会立即停止。

## 真实客户端验收

每次更新后至少检查以下项目：

- Apple Music 与 Spotify 都能正常挂载，重启后自动恢复上次主题。
- Apple Music 推荐歌单显示完整两行，“最近播放”显示完整一行。
- Spotify 推荐歌单显示完整两行，“我创建的歌单”“我收藏的歌单”和“最近播放”各显示完整一行。
- 主题右上角按钮能打开 BetterNCM 插件管理并定位到 NiceNCM Legacy。
- 修改设置后，设置窗口仍保持打开。
- 最小化、最大化、还原、关闭到托盘和退出正常。
- `Inflinks-rs`、`ncm compressor` 等非主题插件仍能加载。
- 点击最近播放卡片能够切歌，歌词、收藏和队列正常。

## 提交与发布

测试通过后先检查差异，再提交：

```powershell
git status --short
git diff --check
git add betterncm-legacy README.md UPDATE_GUIDE.md package.json
git commit -m "feat: 同步上游并更新老版适配"
```

同步分支验证完成后合入主分支并推送：

```powershell
git switch main
git merge --ff-only "sync/upstream-$stamp"
git push origin main
```

## 回滚方法

新开 PowerShell 窗口时，先用下面的命令查看实际备份分支名：

```powershell
git branch --list 'backup/pre-upstream-*'
```

更新失败时，先按以下方式处理当前工作区，再切换回对应的备份分支重新构建并安装插件：

- 合并仍停在冲突状态：执行 `git merge --abort`。
- 工作区有未提交修改：执行 `git stash push -u -m "before-rollback"`。
- 切换到实际备份分支：

```powershell
git switch "backup/pre-upstream-<实际后缀>"
```

如果错误提交已经推送到 GitHub，优先使用 `git revert` 撤销提交，不要直接强制推送覆盖远程历史。

## 不要删除的文件

- `.git/`：保留完整提交历史。
- `LICENSE`、`THIRD_PARTY.md`：保留许可与第三方来源说明。
- `src/`、`themes/`、`third_party/`：老版构建会直接读取这些文件。
- `betterncm-legacy/release/`：保留可安装插件包。
- `UPSTREAM_README.md`：保留原 64 位项目说明。
- `native/`、`installer/`、`tools/`、`test/`：保留用于上游同步、对照与回归测试。
