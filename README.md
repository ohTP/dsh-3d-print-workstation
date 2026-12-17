# dsh-3d-print-workstation

<p align="center">
  <img src="./icon.svg" width="72" alt="3D 打印工作站图标" />
</p>

<p align="center">
  <a href="https://github.com/ohTP/dsh-3d-print-workstation/actions/workflows/check.yml"><img src="https://github.com/ohTP/dsh-3d-print-workstation/actions/workflows/check.yml/badge.svg" alt="check" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT" /></a>
</p>

一个给 **DeepSeek Harness（DSH）** 用的 3D 打印工作站：把「图片/尺寸 → 3D 建模 → G1 审核 → Bambu Studio 切片 → G2 审核 → G3 放行 →（可选）局域网自动上传并开打 → 实时状态/控制」串成一条可审计的工作流。

它不是单纯的切片 GUI：核心是**任务目录 + 状态机 + 哈希门禁 + 可复核的审核页面**。适合 Windows 上使用 **Bambu Lab P1S + Bambu Studio + SolidWorks（可选）** 的个人/小工作室场景。

> 当前版本：`1.4.2`。打印自动发送代码已实现并做了离线验证，但**尚未在真实 P1S 上完成端到端联调**；首次启用请先做 Phase 0 小件验证，详见 [docs/GATEWAY.md](docs/GATEWAY.md)。

<img src="./docs/flow.png" alt="图片 → 3D 模型 → 拓竹切片 → 3D 打印 流程图" width="100%" />

## 功能

### 工作台（DSH Web 插件）

- **任务列表 / 审核**：查看任务、状态、G1/G2/G3 进度、绑定文件与 SHA-256、审核图/输入图。
- **三道门不可跳**：
  - **G1 模型**：绑最终 STL 哈希，通过后才允许切片；
  - **G2 切片**：绑 `.gcode.3mf` 打印包哈希并校验与切片报告一致；
  - **G3 打印放行**：打印前检查 + 明确确认，之后才允许上传/启动。
- **通过 / 需要修改**：审核区可切换「通过审核」和「需要修改」。通过时备注**可选**、可留空直接批准；需要修改时填写修改意见（不批准），写入 `review_feedback`。G1 保持待审；G2 自动退回切片准备；G3 保持待放行。
- **切片前选材料（以你修改后的为准）**：G1 通过后，在「任务审核」或「切片报告」页先选材料（PLA / PETG / ABS / TPU / ASA / PA / PLA-CF / PA-CF，对应 Bambu Studio `Generic *` 预设），再运行切片；所选材料写入 `material_choice`，切片报告/G2/G3 全部使用它。改材料会作废旧切片与 G2/G3、退回切片准备；修改意见里明确写“换成PLA材料”会自动采用。
- **采用你修改后的切片打印包**：在 Bambu Studio 或其他工具里改过切片并重新导出 `print/job.gcode.3mf` 后，页面会提示与切片报告不一致；点「采用我修改后的打印包」会校验并按你修改后的文件更新报告/绑定哈希，随后仍需你审核 G2（耗时/耗材统计仍来自原切片，仅供参考）。
- **SolidWorks 源文件即真相**：在工作台打开 `.SLDPRT` 修改（保存或未保存均可），批准 G1 时会先自动保存/重新导出 STL/STEP、刷新审核图，再用修改后的 STL 绑定 G1；G1 后再改模型会阻止后续步骤并要求重审。
- **文件规范**：每个任务的所有文件都在 `D:\AI3D\jobs\<id>\` 下；页面文件列表只显示源文件/3MF/STL，G-code/设置/报告留在任务目录，一键「打开任务目录」。
- **自动发送（方案 A）**：打印机设置支持 IP/SN/access code、从本机 Bambu Studio 导入凭据、测试 MQTT 连接；G3 确认后自动上传并启动，失败可重试；保留方案 B（Bambu Studio 手动发送）。
- **实时状态 / 控制**：进度、层数、剩余时间、喷嘴/热床温度；自动 `FINISH → 完成`、`FAILED → 失败`；支持暂停/继续/停止/清除错误。
- **撤销上一步**：误点可逐级回退（切片、G1/G2/G3、手动打印状态）；生成的文件保留。
- **不暴露密钥**：access code、SN、API Key 只保存在本机 `.env`；插件不返回这些值。

### 本地工作流脚本（`scripts/`）

| 脚本 | 作用 |
|---|---|
| `intake.py` | 从图片/模型创建任务，写入 `jobs\<id>\input` 与 `manifest.json` |
| `solidworks_model.py` | SolidWorks COM 参数化建模：SLDPRT/STEP/STL + 审核图 + build report |
| `solidworks_sync.py` | 以当前 SLDPRT 为准重新导出 STL/STEP、校验 STL、刷新审核图 |
| `open_solidworks.py` / `solidworks_status.py` | 在 SolidWorks 中打开模型 / 只读探测未保存修改 |
| `jobctl.py` | 状态机、G1/G2/G3 批准与哈希、`feedback` 修改意见、`set-material` 材料、`adopt-package` 采用修改后的打印包、`reopen`、`undo`、`verify` |
| `slice_pack.py` | Bambu Studio 预设合并 → 切片 → 项目 3MF → 设置 → `.gcode.3mf` 打包/校验 |
| `print_gateway.py` | 本地 FTPS 上传 + MQTT `project_file` 启动、状态查询、暂停/继续/停止 |
| `configure_printer.py` / `import_bambu_printer.py` | 保存打印机设置 / 从本机 Bambu Studio 导入 SN 与 access code（不回显） |
| `doctor.py` | 环境、软件、模块、配置、端口与网关就绪检查 |
| `presets.py` / `common.py` | Bambu 预设合并、公共函数 |

### 路线

- **功能件 / 配合件 / 承力件**：SolidWorks 参数化路线（`--mode solidworks`）。需要尺寸/公差/接口或图纸；支持 Front Plane 矩形/圆/多边形 + Z 向加料/切除 + 孔/凸台/凹槽/通槽；**不支持圆角/倒角、螺纹、侧孔、自由曲面、装配体、工程图**，复杂件人工 SolidWorks 更稳。
- **外观 / 手办 / 摆件**：AI 图生 3D + Blender 后处理路线（`--mode ai`），由 DSH 技能编排；需要云端模型 API Key 与一次上传同意，Blender 可选。**单张图片的背面/内部为推断**，不适合要求配合精度的功能件。
- **实物复刻**：多角度照片/扫描 + Blender 清理（`--mode replica`）。
- **混合**：SolidWorks 做接口/底座，AI/Blender 做外形，最后合并或分件。

## 环境要求

- **Windows 10/11**（脚本使用 Windows 路径、COM；当前在 Windows 11 验证）。
- **DeepSeek Harness（DSH）** 0.3.x 或更新版本（插件与技能依赖 DSH 的 slot/locale/connection API）。
- **Python 3.12** + [uv](https://docs.astral.sh/uv/)（或自建 venv）。
- **Bambu Studio**（当前在 `02.08.02.61` 验证）与 **Bambu Lab P1S**（其他机型未验证）。
- **SOLIDWORKS 2026**（可选；仅功能件自动建模/源文件编辑需要）。
- **Blender**（可选；外观路线修复/渲染）。
- 自动发送：P1S 开启 **LAN Only + 开发者模式**，与电脑同一局域网；关闭 Bambu Studio/Handy 的本地连接。

第三方软件（Bambu Studio、SOLIDWORKS、Blender）不随本仓库分发；请自行安装并遵守其许可。

## 安装

> 推荐把仓库克隆到 **`D:\AI3D`**。脚本默认以 `D:\AI3D` 为根目录；插件读取 `AI3D_ROOT` 或 `D:\AI3D`。如果放在其他路径，请同时设置 `AI3D_ROOT` 并修改 `config/workflow.json` 中的 `paths`。

### 1. 获取代码与 Python 环境

```powershell
git clone https://github.com/ohTP/dsh-3d-print-workstation.git D:\AI3D
cd D:\AI3D

uv venv .venv --python 3.12
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
```

没有 `uv` 时可用 `py -3.12 -m venv .venv`，再用 `.venv\Scripts\python.exe -m pip install -r requirements.txt`。

### 2. 安装 DSH 插件

仓库根目录就是 DSH bundle，可直接作为本地插件安装：

```powershell
dsh plugin --profile desktop add D:\AI3D
```

也可以在 DSH 桌面版 **插件 → 添加插件** 中选择 `D:\AI3D`。安装/更新后重启 DSH 或强制刷新页面（`Ctrl+F5`）；页脚应显示 `workbench v1.4.2`。

> 如果只想安装插件、已有独立的 `D:\AI3D` 工作流，也可用 `dsh plugin --profile desktop add github:ohTP/dsh-3d-print-workstation`。完整工作站（含脚本/任务目录）推荐上面的本地克隆安装。

### 3. 安装 DSH 技能（让 AI 按固定流程工作）

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.dsh\skills\bambu-print-workflow" | Out-Null
Copy-Item D:\AI3D\skill\bambu-print-workflow\SKILL.md "$env:USERPROFILE\.dsh\skills\bambu-print-workflow\SKILL.md"
```

重开对话后 `/` 菜单应出现 `bambu-print-workflow`；也可以直接说“按 3D 打印流程做”。

### 4. 配置

1. 复制环境变量模板并填写需要项（`.env` 已被忽略，不要提交）：
   ```powershell
   Copy-Item D:\AI3D\config\.env.example D:\AI3D\.env
   ```
2. 修改 `config/workflow.json` 中与你机器相关的路径：`paths.bambu_studio`、`paths.bambu_resources`、`paths.solidworks`、`paths.blender`（没有就留 `null`）。
3. 运行环境检查：
   ```powershell
   .\.venv\Scripts\python.exe D:\AI3D\scripts\doctor.py
   ```
4. 启动 DSH，打开左侧栏 **3D 打印**。首次进入工作台先做打印机设置（见下）。

### 5. 打印机设置（方案 A 自动发送，可选）

1. 打印机开机、接入同一局域网；在打印机上开启 **LAN Only + 开发者模式**；关闭 Bambu Studio/Handy。
2. 工作台 → **打印状态 → 打印机设置** → 点 **从 Bambu Studio 导入 SN / access code**（只写入本机 `.env`，不回显）→ 填打印机屏幕上的 IP → 选择 **方案 A** → 保存。
3. 点 **测试打印机连接**，确认返回状态（如 `IDLE`）。
4. 首次使用先做 **Phase 0**：用一个小件走 G1 → 切片 → G2 → G3，确认上传/启动/进度/暂停/继续/停止正常；再用于正式件。

不配置打印机也能使用 G1/G2/切片和方案 B（在 Bambu Studio 手动发送）。

## 使用流程

```text
① 收图/尺寸 → ② 建模/后处理 → ③ G1 模型审核 → ④ 切片 + 打包 → ⑤ G2 切片审核 → ⑥ G3 打印放行 → ⑦ 自动发送/手动发送 → 打印/监控
```

- 在对话中发送图片/模型/尺寸，或直接说明需求；DSH 技能会调用脚本、生成审核材料并停在 G1。
- 工作台审核：通过（备注可选）或提交修改意见；需要修改时不会批准。
- G1 通过后可运行切片；G2 通过后进入打印状态页；G3 需要完成打印前检查。
- 方案 A：G3 确认后自动上传并开打；方案 B：在 Bambu Studio 打开 `print/job.gcode.3mf` 手动发送。
- 所有批准/发送/停止操作都由用户在工作台点击并确认；`jobctl verify` 校验绑定哈希。

更详细的按钮说明与接口见 [docs/PLUGIN.md](docs/PLUGIN.md)；打印机网关、协议与排错见 [docs/GATEWAY.md](docs/GATEWAY.md)；SolidWorks 规格与限制见 [docs/SOLIDWORKS.md](docs/SOLIDWORKS.md)。

## 目录结构

```text
dsh-3d-print-workstation/        # 同时也是 D:\AI3D 工作流根目录
├─ client.js / index.js / lib/   # DSH 插件前端 + Host 路由/数据层
├─ cordis.patch.yml / icon.svg / locale/ / package.json
├─ scripts/                      # Python 工作流与打印网关
├─ config/workflow.json          # 路径、预设、门禁、预算（无密钥）
├─ config/.env.example           # 密钥/打印机变量名模板
├─ templates/                    # 审核模板 + CAD 示例规格
├─ docs/                         # 插件、网关、SolidWorks 文档与流程图
├─ skill/bambu-print-workflow/   # DSH 技能
├─ inbox/                        # 输入文件兜底入口（内容不提交）
├─ jobs/                         # 运行时任务数据（不提交）
└─ requirements.txt / README.md / LICENSE
```

每个任务的所有文件都在 `jobs\<job-id>\` 下：`input/`、`final/`、`review/`、`slice/`、`print/`、`cad/`、`manifest.json`。页面文件列表只列源文件/3MF/STL，其余仍保留在任务目录中。

## 配置与密钥

- 密钥与打印机凭据只放 `D:\AI3D\.env` 或系统环境变量；`config/workflow.json` 不存密钥。
- `.env` 被 `.gitignore` 忽略；不要提交、截图或发到聊天。
- 变量：`TENCENT_TOKENHUB_API_KEY`、`TRIPO_API_KEY`（AI 路线，可选）；`BAMBU_IP`、`BAMBU_SN`、`BAMBU_ACCESS_CODE`（方案 A，可选）。
- 不把 8883/990 暴露到公网；开发者模式只用于可信局域网。
- `doctor.py` 只报告是否配置/端口可达，不输出密钥值。

## 已知限制

- **自动发送未做硬件验证**：`print_gateway.py` 按社区实测的 P1S 本地 FTPS/MQTT 格式实现，但本仓库整理时没有在线打印机可联调；不同 P1S 固件可能需要微调 `project_file` 载荷/URL。首次使用必须先做 Phase 0。
- **单喷头/外挂料盘**：当前自动发送使用 `use_ams=false`；AMS 多色映射、P1S 固件 01.08+ 的开发者模式差异未验证。
- **Windows 专用**：路径、COM、注册表、Bambu Studio 配置读取都面向 Windows；未适配 macOS/Linux。
- **SolidWorks 自动建模范围有限**：仅 Front Plane 轮廓 + Z 向分层特征；复杂件仍需人工建模。
- **AI 路线**：依赖外部云 API 和上传同意；单图存在背面/内部推断；Blender 不随仓库分发。
- **第三方软件不包含**：Bambu Studio、SOLIDWORKS、Blender 需自行安装；Bambu Studio 版本/预设变化可能影响切片。
- **DSH API 变化**：插件依赖 DSH 的 slot/locale/connection 接口，DSH 升级后可能需要适配。
- **非官方本地协议**：Bambu Lab 不提供稳定的公开本地打印 API；本仓库不做云端账户登录/云打印。

## 开发与自检

```powershell
npm run check                      # 检查 JS 语法
python -m compileall -q scripts    # 检查 Python 语法
.\.venv\Scripts\python.exe D:\AI3D\scripts\doctor.py
```

- 修改 `client.js`/`lib/data.js` 后：重启/重载 DSH 插件并强制刷新页面；页脚版本用于确认前端已更新。
- 修改 `index.js`/`lib/data.js` 后需要重新加载 Host 插件；仅刷新页面不够。
- GitHub Actions 的 `check` 只做语法检查，不连接打印机、不下载第三方软件。
- 提交前确认 `git status` 中没有 `.env`、`jobs/`、`inbox/`、`examples/`、模型/密钥文件。

## 安全与免责声明

- 3D 打印涉及高温、运动部件和用电安全；**打印前必须自行完成热床、耗材、喷嘴、板型和通风检查**。
- 本工具不会替你批准 G1/G2/G3，也不会在切片完成时自动开打；方案 A 的自动上传/启动发生在**用户确认 G3 之后**。
- 自动发送失败时不会自动重试物理启动/停止；如打印机报错，请先排除故障。
- 按 `LICENSE`（MIT）提供，不附带任何明示或暗示的适销性/安全性保证；使用风险由使用者承担。

## English

A DeepSeek Harness (DSH) plugin plus a local Windows workflow for Bambu Lab P1S 3D printing. It adds a **3D print workstation** sidebar panel with task review, G1/G2/G3 hash gates, SolidWorks source editing and re-export, per-job material selection before slicing, adoption of user-modified print packages, Bambu Studio slicing, optional LAN auto-send after G3 (FTPS + MQTT), live print progress, and pause/resume/stop controls.

The repository is both the DSH plugin (repo root) and the `D:\AI3D` workflow root (`scripts/`, `config/`, `templates/`, `docs/`, `skill/`). For the complete workstation, clone it to `D:\AI3D`, install the Python requirements, add the local folder as a DSH plugin, and install the bundled skill. Auto-send requires LAN Only + Developer Mode on a P1S and is **not yet hardware-validated**; use Phase 0 first. See [docs/GATEWAY.md](docs/GATEWAY.md), [docs/PLUGIN.md](docs/PLUGIN.md), and [docs/SOLIDWORKS.md](docs/SOLIDWORKS.md).

## Acknowledgements

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — plugin host.
- [Bambu Studio](https://github.com/bambulab/BambuStudio) — slicing presets / CLI.
- [Bambuddy](https://github.com/maziggy/bambuddy) and [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI) — community references for Bambu LAN FTPS/MQTT behavior.
- Local printer protocol behavior is experimental and undocumented by Bambu Lab; verify against your firmware.

## License

[MIT](./LICENSE)
