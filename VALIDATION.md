# 验证记录

正向跳转增量验证：真实 Tinymist 查询覆盖主文件与中文/空格 include 路径；真实 SyncTeX `view` 验证正向记录可解析到目标页；保存后立即请求定位会等待新的编译结果。原有过期记录、编译失败及恢复测试继续通过。

南京大学模板 `thesis.typ:96:4` 返回第 11 页，已实际调用专用 SumatraPDF 的 forward-search 参数。已安装 Zed `save: current` 任务和 Typst 编辑器 Ctrl+S 绑定，实际键盘手势仍需用户验收。无映射位置会超时并让 mapper 自动重建恢复；高亮使用同页邻近文字记录。

环境：Windows，Node 24.13.0，Python 3.12.4，Tinymist 0.14.20 / Typst 0.14.2，Poppler 24.03.0，TeX Live 2024 SyncTeX。

已运行并通过：

- 2 个核心单元测试：代际记录号不复用、含中文/空格/特殊字符的 Zed 参数。
- 真实编译集成：PDF 坐标经 SyncTeX 返回记录号，经 Tinymist 定位主文件与中文空格路径的 include 文件。
- 源码插入两行后返回新行号；旧记录号被拒绝。
- 编译失败保留旧 PDF，但拒绝源码跳转；修复后自动恢复。
- HTTP 请求缺少 token 时返回 403。
- C# 隐藏窗口启动器调用 Node，再启动本机 Zed，退出码 0。
- modern-nju-thesis 默认 template/thesis.typ 成功编译并产生 1,400 个 PDF 文字矩形。

小型样例连续 20 次查询（不含 GUI）：中位 2.86ms，最大 18.73ms，最小 2.04ms。测量包括客户端 HTTP 调用、根目录指纹校验、Tinymist 查询；不代表真实鼠标双击到 Zed 显示完成的端到端延迟，也不代表长论文性能。

尚需人工验收：真实 SumatraPDF 3.6.1 双击手势到 Zed 的最终界面定位、各种中文正文/数学/生成内容、连续快速保存、超长项目性能。现有自动测试使用真实 SyncTeX 解析器，但没有模拟 Sumatra 鼠标操作。

快捷键修复：Zed 1.30.2 的 Editor key context 提供 extension，不提供 language。绑定改为 Editor && (extension == typ || extension == typst)，安装脚本会迁移旧绑定。使用 ZED_FILE/ZED_ROW/ZED_COLUMN 环境变量调用任务入口，已返回模板第 11 页；实际按键仍需人工确认。失败任务现在显示终端且不抢焦点，成功自动隐藏。

启动链优化：运行时改为 cmd.exe /d → Node → 桥接 → Sumatra，终端不自动展开。通过 cmd 调用真实模板正向定位返回第 11 页，未修改源码时耗时约 153ms（不含 GUI 渲染）。

中文正文修复：实际 Zed 请求 thesis.typ:174:46 中列号为 UTF-8 字节位置；转换为第 16 字符列后返回 PDF 第 12 页。用户修改正文并按 Ctrl+S，已确认成功跳转。新增中文列号转换和编译期间再次变化的重试测试，4 个单元测试通过；真实编译集成通过。隐藏任务的开始/转换/结果或错误写入 .runtime/forward.log（不记录令牌或正文）。
