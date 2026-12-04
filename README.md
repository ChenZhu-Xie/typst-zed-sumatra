# typst-zed-sumatra

Windows 本地 Typst 反向跳转桥接：在 SumatraPDF 双击文字，打开 Zed 中对应的 `.typ` 文件、行和列。

原型，无需 WSL 或浏览器。支持保存后重新编译、PDF 自动刷新、跨文件反向定位，以及 Zed 保存后正向跳到 PDF。

## 完整小节样本（Typst 0.15.1）

桥接支持 Tinymist 0.14.20 和 0.15.12；后者内嵌 Typst 0.15.1，已用完整多极理论小节验证。PDF 编译和 preview 映射必须使用配置中的同一个 Tinymist，不能用独立 Typst 生成 PDF 后继续沿用旧映射。

`node src/cli.mjs ensure CONFIG` 在 watcher 未运行时启动隐藏进程，等待映射就绪；已运行则复用。其日志在输出 PDF 旁的 `.watch.log` / `.watch-error.log`。`stop` 命令仍按下文使用。

当前 Ctrl+S 热路径使用 `save-jump CONFIG FALLBACK_CONFIG`，在一个 Node 进程中完成项目路由、ensure 和光标查询。Zed task 的 `shell.with_arguments.program` 直接指定 `node.exe`，固定参数为本 CLI、`save-jump`、样本配置与旧项目配置；任务 `command` 仅作显示标记。Zed 附加的 `-C` 等 shell 参数位于脚本参数末尾，本 CLI 不解释或执行它们，因此不会额外启动 PowerShell/cmd.exe。任务使用 `save: current`、`reveal: never`、`hide: on_success`。失败详情在 `.runtime/forward.log`，也可手动查看任务终端。

若输出位于源工程内部，配置 `ignorePaths`（相对 `root`）排除整个生成目录，例如 `["migration-section/build", "migration-pilot/build"]`。否则 JSON 记录索引的写入会改变源指纹，反复触发编译。排除目录不能存放待编辑的正文源文件。

当前样本通过 `modern-nju-thesis/scripts/zed-save-open.ps1` 连接保存、ensure、光标正向查询与 Sumatra 正向搜索。对应 PDF 同目录必须同时存在 `.synctex`、`.sync.json` 和 `.records.local.json`；单独打开普通 PDF 无法反查源码。专用 Sumatra profile 的反向命令仍是本仓库的 `InverseSearch.exe`。

中文整行文字块的正向目标按矩形距离选择，避免块中心离光标太远而误选附近公式。反查的粒度仍为 PDF 文字块：普通正文和脚注正文能返回源行及附近列；宏生成的字形可能指向函数定义，自动编号和“返回”文字可能没有源 span。这不等于任意生成字符的逐字精确映射。

验证命令：`node test/integration.mjs section.local.json` 对新编译器运行隔离夹具；`node test/section-sync.mjs section.local.json` 对实际完整小节做只读验收，检查正文、公式正文、脚注，以及真实 SyncTeX 正反解析。机器配置不入库。

## 快速开始

依赖 Windows x64、Node.js 22+、Python 3、Poppler 的 `pdftotext`、Zed、SumatraPDF。测试还需要 TeX Live 的 `synctex` 命令。不需要 npm 安装依赖。

```powershell
pwsh -NoProfile -File scripts/setup.ps1
node src/cli.mjs watch demo.local.json
```

setup 会下载并校验 Tinymist 0.14.20（内嵌 Typst 0.14.2），用系统 .NET Framework C# 编译器构建隐藏窗口启动器，生成本机配置。依赖程序必须在 PATH，或通过 setup 的 `-Python`、`-PdfToText`、`-Zed` 指定路径。

等终端出现 `READY` 后，在专用 SumatraPDF 中打开 `.runtime/demo/main.pdf`。双击 `AlphaMarker` 应跳到 `examples/main.typ` 第 5 行；双击 `BetaMarker` 应跳到 `examples/章节 空格.typ` 第 1 行。

配置独立 Sumatra profile（先关闭该分身）：

```powershell
pwsh -NoProfile -File scripts/setup.ps1 -SumatraProfile "$env:LOCALAPPDATA\SumatraPDF-Zed-1\profile"
```

脚本备份指定 profile 的设置到 `.runtime`，仅修改其中的自动刷新与反向搜索命令。不修改默认 PDF 文件关联。使用此前创建的“SumatraPDF 分身1号（Zed）”快捷方式打开输出 PDF。

关闭：在 watcher 终端按 Ctrl+C，或从另一个终端执行：

```powershell
node src/cli.mjs stop .runtime/demo/main.sync.json
```

意外终止留下 `.sync.json.lock` 时，先确认其中 PID 的桥接进程已经退出，再手动删除该 lock。它用于防止两个 watcher 同时覆盖同一份 PDF。

## 自己的项目

复制 `demo.local.json` 为 `thesis.local.json`，编辑：

```json
{
  "root": "D:/your-project",
  "input": "D:/your-project/template/thesis.typ",
  "output": "D:/typst-zed-sumatra/.runtime/thesis/thesis.pdf",
  "tinymist": "D:/typst-zed-sumatra/.tools/tinymist.exe",
  "python": "C:/path/python.exe",
  "pdftotext": "C:/path/pdftotext.exe",
  "zed": "C:/path/Zed.exe",
  "fontPaths": ["D:/your-project/fonts"]
}
```

运行 `node src/cli.mjs watch thesis.local.json`。本机已生成南京大学模板对应配置；它是 gitignore 中的机器专属文件。

输出请放在桥接仓库 `.runtime` 中或项目根目录以外。桥接程序管理这份 PDF；Zed Tinymist 如需导出 PDF，请使用另一输出路径，避免两个编译器竞争。保存 `.typ` 后 watcher 会检测变化；尚未保存的 Zed buffer 不在桥接的检查范围内。

## Ctrl+S 保存并跳转

保持 watcher 运行，执行一次：

```powershell
pwsh -NoProfile -File scripts/setup-forward.ps1 -Config thesis.local.json
```

脚本备份并更新 Zed 全局 tasks.json/keymap.json，为 Typst 编辑器绑定 Ctrl+S：先保存当前 buffer，再等待 watcher 编译完成，定位 PDF。Normal/Insert 模式共用此绑定。`:w` 继续只保存。其他语言保留原保存绑定。全局任务当前只对应所选配置的一个项目；项目外 Typst 文件仍会先保存，但跳转会报告不属于当前项目。再次运行脚本可切换配置。

将光标放在实际排版的正文文字上再按 Ctrl+S。注释、空白、未排版代码和部分生成内容可能没有定位结果；此时保存仍完成，可在任务终端查看错误。任务不会启动 watcher，需先按快速开始运行它。其他未保存的 include 文件需分别保存。

也可手动调用（行列从 1 开始）：

```powershell
node src/cli.mjs jump thesis.local.json 'D:/your-project/template/thesis.typ' 96 4
```

Tinymist 返回页面坐标后，桥接选择同页 60pt 内最近文字记录，通过 Sumatra 的 `-forward-search` 定位、高亮；因此高亮是附近文字矩形，不是精确字符。附近没有文字记录时用页面和滚动坐标定位。内容重复出现时采用 Tinymist 返回的第一处位置。

配置增加 `sumatra`（专用程序路径）及 `sumatraProfile`（独立 profile）；安装脚本默认使用 `%LOCALAPPDATA%/SumatraPDF-Zed-1`。光标信息通过 Zed 环境变量读取，支持空格路径。

参考：[Zed 保存任务](https://zed.dev/docs/tasks)、[Sumatra 正向搜索参数](https://www.sumatrapdfreader.org/docs/Command-line-arguments)。

## 原理和边界

1. 同一个固定版本 Tinymist 分别编译 PDF 和提供源码位置查询，使用相同根目录、字体路径。
2. Poppler 提取 PDF 文字矩形，生成带唯一记录号的 SyncTeX 适配文件。
3. SumatraPDF 双击返回记录号；C# 启动器调用 Node 客户端，访问仅监听 localhost、带随机 token 的常驻服务。
4. 服务把页码/坐标发给 Tinymist，再用参数数组调用 Zed 的 `文件:行:列` CLI。

这份 SyncTeX 记录的是桥接坐标索引，不能直接使用通用 `zed "%f:%l"` 命令；必须经本项目启动器解析。

- 只保证有源码 span 的文字；自动页码、生成内容、图形、空白点击可能没有结果。当前遇到这种情况会报告错误，不猜测附近行。
- 源文件内容改变、编译失败、旧 PDF 记录、mapper 断线均拒绝跳转。修复编译错误并保存后自动恢复。
- 仅支持根目录内普通文件的变化检测；跳过符号链接、`.git`、`.tools`、`.runtime`、`node_modules` 及生成 PDF/同步文件。根目录外字体或包变化需要重启。
- 当前每 600ms 对源目录计算内容指纹；大项目和大量图片可能开销明显。每次更新都会重启 mapper，不是低延迟增量方案。
- PDF 和 SyncTeX 不是单文件事务；短暂更新窗口内跳转会被拒绝，旧记录号不会映射到新文本。
- 列号来自当前固定版本 Tinymist 的位置协议，复杂 Unicode、生成文本仍需更多实测。
- token、机器路径、日志、生成 PDF 和下载的二进制均在忽略规则内，不要提交 `.runtime` 或 `*.local.json`。

## 验证

```powershell
just test
just integration
```

也可直接运行 `npm test`、`npm run integration`。集成测试使用真实 Tinymist、Poppler、SyncTeX，验证主文件、含中文/空格的 include 文件、改行后的定位、过期记录拒绝、编译失败与恢复、未授权请求。测试样本保留在 `.runtime/integration-*`。

阶段一自动化验收不等于已验证所有 PDF 点击位置。完整 GUI 验收：保持 watcher READY，在分身打开 PDF，双击两个 Marker；修改文件并保存，等重新 READY 后重复。

## 性能目标

暖状态点击至编辑器响应以 500ms 左右为目标，超过 1 秒排查；这是体验目标而非保证。查坐标、每次启动 Node、Zed 激活、冷编译分别计时。优化优先级是 C# 直接访问常驻服务和增量 mapper，之后才考虑更换桥接语言。

## 后续阶段

- C# 常驻服务客户端，消除每次点击的 Node 冷启动。
- 保存后的增量更新、依赖文件监控、中文/数学/重复内容准确性测试。
- 多项目配置自动选择及安装/卸载命令。
- 用自动化 GUI 测试覆盖不同 SumatraPDF 版本。

## 参考与实现来源

独立实现的 Windows/Zed 原型，参考 [typst-sumatra-wsl](https://github.com/wei-yuhang/typst-sumatra-wsl) 的坐标 SyncTeX 适配思路及 Tinymist 协议使用方式；没有引入该仓库源文件。该项目面向 VS Code/WSL，本项目面向 Windows/Zed。

上游：[Tinymist](https://github.com/Myriad-Dreamin/tinymist)、[SumatraPDF 命令行](https://www.sumatrapdfreader.org/docs/Command-line-arguments)、[Zed CLI](https://zed.dev/docs/reference/cli)。Tinymist 二进制通过上游 Release 获取，不纳入本仓库分发。

保存跳转任务显式使用 Windows cmd.exe /d，禁用 AutoRun，不经过 PowerShell 或其 profile；任务终端设为 reveal: never，不自动展开。一次性安装脚本仍使用 PowerShell，它不参与按键跳转。

Zed 任务的 ZED_COLUMN 是 UTF-8 字节列，任务入口会转换为预览协议字符列；手动 jump 参数仍使用从 1 开始的字符列。隐藏任务诊断见 .runtime/forward.log。保存期间再次修改导致编译重试时，客户端会继续等待。

连续 Ctrl+S 时保存仍由 Zed 执行。桥接检测源文件变化后额外等待 250ms 稳定窗口再编译，编译串行执行，不积压历史版本。正向请求等待 250ms，并在查询前后淘汰被新请求替代的光标；被替代的任务正常退出，不打开查看器。已经发送给查看器的跳转无法撤回。升级后重启 watcher，并重新运行 setup-forward.ps1 启用并发任务。源目录仍每 600ms 轮询，因此稳定窗口不是从最后一次按键精确计时。

## Isolated viewer bridge

Build with `pwsh -NoProfile -File scripts/build-viewer-bridge.ps1`.
The hidden C# `.runtime/ViewerBridge.exe` accepts `EXE PROFILE` followed by
`-forward-search SOURCE LINE PDF` or `-page PAGE PDF`.
Both profiles must use `ReuseInstance = false`; the bridge serializes launches
and sends WM_COPYDATA only to a window owned by the requested executable path.
Errors are recorded in `.runtime/viewer-bridge.log`. Restart Helix/texlab after
changing its forwardSearch command. Separate executable paths are required.
Profile directories remain in their existing locations; migration is independent.

## Dedicated save-and-jump key (local configuration)

Caps+T now sends left Ctrl+Alt+Shift+F12. Zed binds this carrier to the
Typst save-and-jump task; Ctrl+S inherits the editor defaults. Caps+semicolon
sends Escape globally through the existing AHK U1 dispatcher.
Helix binds the carrier in normal/insert/select modes to save and then run
`scripts/helix-viewer.mjs jump SOURCE LINE`. Texlab's after-build callback
runs `record PDF SOURCE` only: ordinary saves compile without opening Sumatra.
The jump waits up to two minutes for matching source content, a current PDF,
and SyncTeX. Errors are shown through Helix's shell command result.
Reload Helix configuration and restart texlab after installation.
