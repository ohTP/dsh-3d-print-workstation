# 3D 打印工作台（DSH 插件）

给 `D:\AI3D` 固定工作流加一个 DSH Web 侧边栏页面：**任务审核、切片报告、打印状态**。

从 DSH 左侧栏的 **3D 打印** 图标打开；页面标题为「3D 打印工作台」。它读取 `D:\AI3D\jobs\*\manifest.json`，不复制状态、不另建数据库；批准按钮调用同一个 `scripts\jobctl.py` 门禁，与对话中的 `/bambu-print-workflow` 完全一致。

## 能做什么

| 页面 | 内容 |
| --- | --- |
| 任务审核 | 任务列表、当前状态、已绑定文件/哈希、审核图/输入图、G1 批准、去 G2/G3 的下一步入口、退回/取消、最近事件 |
| 切片报告 | 预计打印时间、耗材用量、材料/工艺/热床、警告、切片预览；文件列表只列源文件/3MF/STL（G-code 等在任务目录）；**G2 批准在这里** |
| 打印状态 | 打印机设置（IP/SN/access code、方案 A/B、从 Bambu Studio 导入）、端口与网关状态、实时打印进度/温度/层数、暂停/继续/停止、G3 放行、方案 B 备用说明 |

按钮行为：

- **G1 批准模型**：仅 `model_review` 状态可点；调用 `jobctl.py approve --gate G1`，锁定模型哈希。
- **通过 / 需要修改（G1/G2/G3 通用）**：审核区可在「通过审核」与「需要修改」之间切换。通过时「审核备注（可选）」**可以完全留空**，直接批准即可；需要修改时填写「修改意见（必填）」，提交后**不会批准本次审核**，意见写入 manifest 的 `review_feedback` 与事件。G1 保持待审；G2 提交后自动退回切片准备（`slice_ready`）；G3 保持待放行，可用「退回模型审核/重新切片」继续处理。
- **运行切片**：G1 通过且状态为 `slice_ready` 时可点；调用 `slice_pack.py --job ...`，生成切片报告、打印包与 `slice/preview.png`。
- **切片前选材料（以你修改后的为准）**：G1 通过后，在「任务审核」或「切片报告」页选择材料（PLA / PETG / ABS / TPU / ASA / PA / PLA-CF / PA-CF，对应 Bambu Studio `Generic *` 预设）再运行切片。材料选择写入 `material_choice` 与 `brief.material`，切片报告/G2/G3 全部使用它；改材料会作废已有切片和 G2/G3、退回切片准备。若修改意见里明确写“换成PLA材料”等单一材料，会**自动采用**该材料并退回切片准备。
- **采用你修改后的切片打印包**：如果你在 Bambu Studio 或其他工具里改过切片并重新导出 `print/job.gcode.3mf`，顶部会提示打印包与报告不一致；点「采用我修改后的打印包」会校验并按当前文件更新报告/绑定哈希，随后仍需你审核 G2。耗时/耗材统计仍来自原切片，仅供参考。
- **G2 批准切片**：只在「切片报告」页、`slice_review` 状态可点；旁边就是报告、预览、警告和要绑定的打印包 SHA-256。
- **G3 批准打印放行**：只在「打印状态」页、`ready_to_print` 状态可点；必须先勾选打印前检查，再确认。打印前检查的确认会作为 attestation 写入 G3 的审核备注，与 `jobctl` 记录一起留痕。**方案 A 就绪时，确认 G3 后会自动上传打印包并开始打印**（先 `jobctl` 绑定 G3，再 FTPS 上传、MQTT 启动，成功后才把任务切到 `printing`）；方案 B 或自动发送未就绪时仍只记录放行，由你在 Bambu Studio 手动发送。
- **方案 A 自动发送**：网关脚本 `D:\AI3D\scripts\print_gateway.py`；打印机需开启 **LAN Only + 开发者模式**，并与电脑在同一局域网。上传到打印机根目录后发布 `project_file` 启动；要求打印机在发送前处于 `IDLE/FINISH` 且没有未清除的 `print_error`。**G3 仍是必须的人工门禁**：不会在切片完成时直接开打；也不会自动重放 start/stop。
- **打印机设置 / 测试 / 导入**：打印页提供表单填写 IP、序列号、access code，选择方案 A/B 并保存到本机 `.env`；access code 不会回显。可点「从 Bambu Studio 导入 SN / access code」读取本机 Bambu Studio 当前账号的打印机凭据（只写 `.env`，不输出）；IP 仍由你按打印机屏幕填写。`测试打印机连接` 会通过本地 MQTT 读取一次状态。
- **实时状态与控制**：方案 A 打印中，打印页每 8 秒通过网关读取 `gcode_state / 进度 / 层数 / 剩余时间 / 喷嘴热床温度`，自动在 `FINISH` 时标记完成、`FAILED` 时标记失败；提供 **暂停 / 继续 / 停止打印 / 清除错误**。停止会立即向打印机发送 stop 并把任务标记为 `cancelled`；暂停/继续只发打印机命令，不改变任务状态。
- **在 Bambu Studio 打开**：只打开当前任务目录下已有的 `.3mf` / `.gcode.3mf` / `.stl` / `.step` / `.stp` 文件；不会传文件，也不会开始打印。
- **SolidWorks 自动建模任务**：任务会多出 `final/model.step`、`final/model.sldprt` 与 `review/cad_*.png` 审核图；STEP 可在 Bambu Studio 或 SolidWorks 打开，SLDPRT 用「用 SOLIDWORKS 打开模型」、或复制路径（不交给 Bambu Studio）。
- **文件列表只显示源文件/3MF/STL**：`final/model.stl`、`final/model.step`、`final/model.sldprt`、`slice/project/project.3mf`、`print/job.gcode.3mf`。G-code、切片设置、切片报告、Manifest、审核报告不再列在页面上，全部仍保留在任务目录里；文件卡片右上角有「打开任务目录」。每个任务的所有文件都在 `D:\AI3D\jobs\<任务ID>\` 下（`final/`、`review/`、`slice/`、`print/`、`cad/`、`input/`）。
- **用 SOLIDWORKS 打开模型**：G1 审核区、图片与预览区、文件列表都有入口，直接打开任务的 `final/model.sldprt`。会复用已打开的 SOLIDWORKS 并切到该文档；如果另一个任务的同名 `model.SLDPRT` 正在打开且没有未保存修改，会自动关闭它再打开目标；若有未保存修改会拒绝并提示先保存/关闭；切片进行中禁止打开。
- **证据绑定**：G1/G2 批准时，页面会把当前显示的 `file` + `sha256` 发给 Host；Host 按 `jobctl` 相同规则重新解析（G1 含 `.sldprt/.sldasm` 与 `final/` 单文件回退；G2 校验当前打印包与切片报告一致），若文件已变化或与显示不一致会拒绝并要求刷新重审。G1 支持 SolidWorks 原生文件，这类文件在页面上不提供 Bambu Studio 打开按钮。
- **以你在 SolidWorks 里的修改为准**：页面每 5 秒探测 SolidWorks 文档是否有未保存修改；同时对比 `final/model.sldprt`、`final/model.stl` 与 manifest 基线。一旦检测到修改，顶部会出现「模型改动」提示条/徽标（`源文件已修改`、`STL 已修改`、`源文件与 STL 已修改`、`已修改（未保存）`）。**批准 G1 时会先按当前 SolidWorks 源文件重新导出 STL/STEP（包括未保存修改），更新审核图，再用新 STL 绑定 G1**；如果源文件和 STL 都被改过会先阻止并提示选择/重新导出。G1 通过后再改模型，切片/G2/G3 会拒绝（提示先重新审核 G1），可用「重新导出并重新审核 G1」一步完成同步+重审。若你只直接改了 STL（源文件未变），G1 以当前 STL 为准。
- **生成打印中 / 完成 / 失败 / 取消**：方案 B 手动记录，或作为方案 A 的备用记录；自动状态更新失败时可手动修正。
- **退回模型审核 / 重新切片 / 退回打印放行**：按门禁回退；切片运行中不允许退回，避免与切片脚本竞争写 manifest。G2 审核中可重新切片；G2 已通过后只能从 `ready_to_print` / `printing_authorized` 退回切片。
- **撤销上一步**：页面顶部的黄色提示条可在点错时逐步退回：撤销切片（回切片准备）、撤销 G1（回模型审核）、撤销 G2（回切片审核，保留切片结果）、撤销 G3（回打印前）、撤销“打印中/完成/失败/取消”等手动状态。每次都需要确认；生成的文件会保留。

页面每 4 秒轮询任务/报告，每 8 秒刷新打印机探测；打印状态页在 `printing` 且方案 A 就绪时每 8 秒同步打印机实时状态。也可点「刷新」。所有批准/发送/停止操作都在用户点击并确认后才执行。

## 明确的边界

- **不代替用户批准**：没有 agent 工具可以自动批准；G1/G2/G3 只能由页面按钮触发。
- **不伪造打印状态**：网关仅在收到打印机对 `project_file` 的成功确认或 `PREPARE/RUNNING` 状态后才报告启动；网络超时不会自动重发物理启动/停止命令。打印机未配置、未开启开发者模式、连接被占用或发送失败时显示错误，不显示虚假在线/进度/成功。**当前尚未在真实 P1S 上完成端到端上传/开打验证**（本机未配置打印机凭据）；首次启用需先做 Phase 0 联调。
- **不执行建模**：外观建模、SolidWorks 功能件/修改仍在对话里按 `/bambu-print-workflow` 做；工作台负责审核、切片触发和打印跟踪。
- **不暴露密钥**：只读取 `.env` 中 `BAMBU_IP` / `BAMBU_SN` / `BAMBU_ACCESS_CODE` / API Key 是否配置，不返回 access code、序列号值或 API Key 值。
- **不绕过门禁**：任务状态、门禁、G1/G2/G3 哈希绑定仍全部走 `jobctl.py` / `slice_pack.py`；新增的 `solidworks_sync.py` 只从当前 SLDPRT 重导出 STL/STEP、更新文件基线与审核图并记事件，不批准任何门禁。
- **Bambu Studio CLI 运行期间不要同时打开 GUI**：这是原有方案约束；切片进行中 Host 也会拒绝 `open-bambu`。页面只会在你点「打开」时启动 GUI。
- **方案 A 下 P1S 的本地 MQTT 通常只允许一个客户端**：网关连接/发送/轮询时请关闭 Bambu Studio 与 Handy 的本地连接；否则 MQTT 可能被拒绝或超时。当前自动发送按单喷头/外挂料盘（`use_ams=false`）处理，AMS 多色映射尚未验证。

## 数据与接口

Host 插件通过 DSH 的受认证 `/api` 通道注册仅 owner 可访问的精确路由：

- `GET /api/bambu-print/jobs` — 任务摘要列表
- `GET /api/bambu-print/job?id=<job>` — 任务详情、切片报告、图片、文件清单、`print/status.json`（若存在）
- `GET /api/bambu-print/image?job=<job>&path=<rel>` — 仅任务目录内图片
- `GET /api/bambu-print/file?job=<job>&path=<rel>` — 仅任务目录内允许的文件
- `GET /api/bambu-print/printer` — 打印机配置存在性、端口探测、工具/云端准备；不含密钥
- `GET /api/bambu-print/sw-status?id=<job>` — 只读探测该任务的 SLDPRT 是否在 SOLIDWORKS 中打开、是否有未保存修改；不会启动 SolidWorks 或改模型
- `POST /api/bambu-print/action` — `approve` / `request-changes` / `reopen` / `undo` / `sync-model` / `slice` / `set-material` / `adopt-package` / `state` / `open-bambu` / `open-solidworks` / `open-folder` / `save-printer` / `test-printer` / `import-printer` / `send-print` / `print-status` / `print-control`
- 所有请求必须经过 DSH 认证；非 owner 会被拒绝；job id、相对路径、扩展名均有白名单校验，文件读取/打开还会校验 `realpath` 不逃出任务目录。

## 安装与刷新

仓库根目录就是 DSH bundle（`package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；`dsh.client` 声明 web Client）。通过 DSH 插件管理器以本仓库为来源安装后启用；同时它也是 `D:\AI3D` 工作流根目录（脚本、配置、模板、任务都在这里）。

安装/更新后，如果左侧栏暂时没有「3D 打印」图标或按钮没变，请在浏览器/桌面窗口按 `Ctrl+F5`（Mac `Cmd+Shift+R`）强制刷新整个页面；页面上的「刷新」只刷新数据，不重新加载前端代码。页脚版本可作为确认：当前应为 `workbench v1.4.2`。若仍不更新，关闭工作台窗口重开或重启 DSH Desktop。

## 本地验证记录

- Host 数据层已对真实自测任务验证：任务列表、详情、图片/文件读取、G1/G2 证据校验与批准（缺证据/错误 SHA 拒绝）、G3 preflight 与确认、退回与并发切片保护、手工打印状态等。
- 「用 SOLIDWORKS 打开模型」已实测：能复用已运行实例、切换到目标任务文件；遇到其他任务同名未保存文档会拒绝；同名无修改文档会自动关闭后打开目标。
- `jobctl undo` 与页面「撤销上一步」已对状态链验证：切片↔切片准备、G1/G2/G3 撤销、打印中/完成/失败/取消回退。
- 源文件修改/同步已实测：修改 SLDPRT 后 G1 批准自动重新导出（60×40×18 → 80×50×6 STL 与预览更新）、未保存（dirty）文档自动保存并导出、STL-only 修改以当前 STL 批准、源文件与 STL 同时修改被阻止并可由「以源文件为准重新导出」解决、G1 后修改导致切片/G2 被拒绝、`sync-model` 同步并重开 G1。
- 文件过滤已实测：详情接口只返回 `model`、`model_step`、`model_sldprt`、`project_3mf`、`print_package`；隐藏项仍在任务目录中，可用「打开任务目录」查看。
- 打印设置/网关代码已验证（未接真实打印机）：`configure_printer.py` 保存/保留/校验逻辑、`import_bambu_printer.py` 从本地配置导入（不回显凭据）、`print_gateway.py send --dry-run` 生成 G3 绑定校验与 `project_file` 载荷、`probe` 连接失败信息、Host 打印机设置/网关就绪判断/动作参数校验。**真实 FTPS 上传、MQTT 启动、进度与控制尚未在硬件上验证**；需要打印机在线后做 Phase 0。
- 审核「通过 / 需要修改」已实测：无备注可直接批准（G1 note 为空、状态进入 `slice_ready`）；G1 修改意见写 `review_feedback` 且状态不变；G2 修改意见记录后自动退回 `slice_ready`；G3 修改意见记录且保持 `ready_to_print`。
- 切片前选材料已实测：临时任务从 PETG 改为 PLA 后切片，`slice/report.json` 的 `material` 为 PLA、`presets.filaments` 为 `Generic PLA`，G2 绑定哈希匹配；G2 修改意见“给我换成PETG材料”自动改用 PETG 并退回切片准备。
- 采用修改后的打印包已实测：向 `print/job.gcode.3mf` 追加内容后，检测为与报告不一致；执行 `adopt-package` 后更新报告/Manifest 哈希、状态保持 `slice_review`、`print_package_adopted` 事件写入，G2 可重新审核。
- 切片脚本已增加 `slice/preview.png` / `preview_small.png` 提取；G2 报告页使用该预览。
- Client 模块已做语法检查、字典键/占位符审计、槽位注册验证；真实页面视觉、原生确认框与按钮点击需在 DSH 页面中确认（当前无浏览器截图控制）。

## 卸载

在 DSH 插件管理器停用/移除 `dsh-3d-print-workstation` 即可；不会影响 `D:\AI3D` 的任务数据。
