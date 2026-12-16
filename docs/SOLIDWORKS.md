# SolidWorks 自动建模（AI3D）

> 2026-12-15 已在本机 **SOLIDWORKS 2026 SP0** 上实测打通：
> `CAD spec JSON → SolidWorks COM 建模 → SLDPRT / STEP / STL → 审核图 → G1 待审`。
> 脚本：`D:\AI3D\scripts\solidworks_model.py`；示例规格：`D:\AI3D\templates\cad\`。

## 能做什么

给定一个参数化 JSON 规格，脚本会：

1. 启动或连接已打开的 SOLIDWORKS，新建零件；
2. 按规格画轮廓、拉伸/切除、打孔；
3. 导出 `final/model.sldprt`、`final/model.step`、`final/model.stl`；
4. 用 SolidWorks 生成等轴测/前/上/右视图与拼图，保存到 `review/cad_*.png`；
5. 校验 STL 是否 watertight、尺寸是否与规格一致；
6. 把任务状态推进到 `model_review`（G1 仍为 pending，**不会代替你批准 G1**），并更新 manifest / 文件哈希；
7. 写 `cad/spec.json`、`cad/build_report.json`，供复核与追溯。

已实测零件：

- `adapter_plate.json`：60×40×8 转接板 + 4×Ø5 孔 + 20×20×10 凸台 + 12×8×4 凹槽 + 中心 Ø4 通孔；STL 846 面、watertight、60×40×18 mm。
- `mounting_plate.json`：80×50×6 安装板 + 4×Ø5.5 通孔；**已通过 G1 并成功切片**（21.1 min / 12.47 g，无警告）。
- `enclosure_base.json`：80×50×25 简易外壳底座（3 mm 底、2.5 mm 壁）。

## 适用边界（重要）

当前自动建模是**参数化棱柱类（2.5D）**能力：

| 支持 | 不支持（需人工 SolidWorks 或扩展模板/脚本） |
| --- | --- |
| 在 Front Plane 上画矩形、圆、任意闭合多边形（含 L 形截面） | 自由曲面、有机造型、复杂倒角/圆角、螺纹、齿轮、钣金 |
| 沿 +Z 方向分层加料（凸台/台阶）与切除（凹槽/通槽/通孔） | 侧向孔、斜孔、多方向特征、装配体、工程图 |
| add 轮廓内圆孔（一次拉伸成孔） | 需要装配约束/运动/公差链的部件 |
| 多孔阵列（在 `holes` 里列坐标） | 自动做 FEA/拔模/壁厚优化 |

这套能力覆盖安装板、转接板、垫块、简单外壳底座、L 形截面支架等常见功能件；**不要**把它说成“任意 CAD 都能自动生成”。更复杂的零件，应由用户在 SolidWorks 里改，或扩展脚本的特征词汇。

## 依赖与启动

- SOLIDWORKS 2026 SP0：`C:\Program Files\SOLIDWORKS Corp\SOLIDWORKS\SLDWORKS.exe`
- Python 3.12 环境：`D:\AI3D\.venv`；已安装 `pywin32`（COM）和 `trimesh/Pillow`。
- 脚本会优先连接已运行的 SOLIDWORKS；没运行就启动它（可等待最长 120 秒）。
- 默认保留生成的 SolidWorks 文档窗口，方便你直接看模型；加 `--close` 则导出后关闭。
- 需要交互式桌面会话；无桌面/服务会话里 COM 和截图可能失败。

## 工作流

1. 建任务（功能件可以只有文字尺寸，不需要先传图）：

```powershell
& 'D:\AI3D\.venv\Scripts\python.exe' D:\AI3D\scripts\intake.py `
  --title "60x40 转接板" --mode solidworks `
  --notes "60x40x8 平板；4x Ø5 孔；中心 20x20x10 凸台；12x8x4 凹槽；中心 Ø4 通孔" `
  --material PETG --target-size "60x40x18mm"
```

2. 写/改 CAD 规格，先校验：

```powershell
& 'D:\AI3D\.venv\Scripts\python.exe' D:\AI3D\scripts\solidworks_model.py `
  --spec D:\AI3D\templates\cad\adapter_plate.json --dry-run
```

3. 自动建模：

```powershell
& 'D:\AI3D\.venv\Scripts\python.exe' D:\AI3D\scripts\solidworks_model.py `
  --job <JOB_ID> --spec D:\AI3D\templates\cad\adapter_plate.json
```

4. 到 DSH「3D 打印工作台」看任务审核图、模型文件和 `cad/build_report.json`。需要修改时点「用 SOLIDWORKS 打开模型」，直接在 SOLIDWORKS 里改；**批准 G1 时会先按当前源文件重新导出 STL/STEP、更新审核图，再用新 STL 绑定 G1**（未保存的修改也会自动保存并导出）。
5. `slice_pack.py` / 工作台「运行切片」→ 审切片（G2）→ 打印状态（G3）。切片与打印门禁不变。

也可以独立运行（不建任务）：

```powershell
... solidworks_model.py --spec ... --out D:\AI3D\examples\my-part
```

## 坐标与单位

- 规格单位一律 **mm**；脚本内部换算成 SolidWorks API 使用的米。
- 轮廓画在 **Front Plane**：X 向右、Y 向上；Z 是拉伸/切除方向。
- `add`：从 `z` 开始向 +Z 拉伸 `height`。
- `cut`：从 `z` 开始向 +Z 切除 `depth`；`through: true` 表示从该处向上贯穿。
  - 顶部凹槽：`z = 顶面高度 - 深度`，`depth = 深度`。
- 导出的 STL 以 Z 为打印高度方向；SolidWorks 导出时会把坐标平移到正区间，脚本只比较包围盒尺寸。
- 轮廓可用坐标不必非负；`expected_extents` 用外轮廓包围盒计算。

## 规格参考

```json
{
  "schema": 1,
  "name": "adapter_plate_60x40",
  "description": "说明文字",
  "units": "mm",
  "features": [
    {
      "id": "base",
      "op": "add",
      "profile": { "type": "rect", "cx": 0, "cy": 0, "w": 60, "h": 40 },
      "z": 0,
      "height": 8,
      "holes": [{ "cx": -22, "cy": -12, "d": 5 }]
    },
    {
      "id": "boss",
      "op": "add",
      "profile": { "type": "rect", "cx": 0, "cy": 0, "w": 20, "h": 20 },
      "z": 8,
      "height": 10
    },
    {
      "id": "pocket",
      "op": "cut",
      "profile": { "type": "rect", "cx": 0, "cy": 0, "w": 12, "h": 8 },
      "z": 14,
      "depth": 4
    },
    {
      "id": "center_hole",
      "op": "cut",
      "profile": { "type": "circle", "cx": 0, "cy": 0, "d": 4 },
      "z": 0,
      "through": true
    }
  ]
}
```

- 轮廓类型：
  - `rect`: `cx`, `cy`, `w`, `h`（中心 + 宽高）
  - `circle`: `cx`, `cy`, `d`（或 `r`）
  - `polygon`: `points: [[x,y], ...]`（至少 3 点，自动闭合；不能自交）
- add 的 `holes` 只接受圆形孔：`{cx, cy, d}`（或 `r`），必须完全落在外轮廓内；孔贯穿本次 add 的整个高度。
- 通孔/凹槽优先用单独的 `cut` 特征；`cut` 的 profile 同样支持 rect/circle/polygon。
- 第一项必须是 `z=0` 的 add；`cut` 必须在至少一个 add 之后。
- 最多 48 个特征、每个 add 最多 100 个孔、polygon 最多 100 点。

## 输出

任务内（`--job`）：

| 路径 | 内容 |
| --- | --- |
| `final/model.sldprt` | SolidWorks 源文件 |
| `final/model.step` | STEP 归档 |
| `final/model.stl` | 送切片/打印；G1 绑定它 |
| `cad/sync_report.json` | 从修改后的 SLDPRT 重新导出时生成：新 STL 尺寸/水密/体积、审核图清单、是否保存了未保存修改 |
| `review/cad_iso.png` 等 | 等轴测/前/上/右视图 |
| `review/cad_contact_sheet.png` | 2×2 拼图（工作台审核图会显示） |
| `cad/spec.json` | 本次规格副本 |
| `cad/build_report.json` | 版本、模板、特征、导出哈希、STL 体检、预览和警告 |
| `manifest.json` | `state=model_review`、`gates` 全 pending、`files` 增加 CAD 条目 |

- STL 会校验：非空、watertight、体积 > 0、包围盒与规格一致；不通过则不推进到 `model_review`。
- 如重新建模，G1/G2/G3 全部重置为 pending；旧切片文件不应当继续使用，重新通过 G1 后重新切片覆盖。
- 旧文件名大小写：SolidWorks 可能把 `.SLDPRT/.STL` 写成大写；Windows 路径不区分大小写，manifest/G1 使用小写逻辑路径，`jobctl` 会在批准时记录实际大小写。

## 审核时修改模型（以用户修改为准）

- **SLDPRT 是源文件。** 在工作台点「用 SOLIDWORKS 打开模型」打开 `final/model.sldprt` 后，任何修改都以 SOLIDWORKS 当前文档为准。
- 工作台每 5 秒只读探测 SOLIDWORKS 中该文档是否有未保存修改；同时对比磁盘上 SLDPRT/STL 与 manifest 基线。检测到改动时显示「已修改」徽标/提示条。
- **批准 G1 时自动同步**：运行 `solidworks_sync.py --job <id> --auto`；若 SLDPRT 有磁盘修改或文档未保存（dirty），先保存 SLDPRT，再导出 STL/STEP、检查 STL watertight、刷新 `review/cad_*.png`，更新文件基线与 `cad/sync_report.json`，然后 G1 绑定新 STL。未保存修改也会被采用。
- **只改 STL、不改源文件**：`--auto` 不覆盖 STL，G1 直接以当前 STL 为准，并在页面标注「STL 已修改」。
- **两者都改**：页面与 G1 批准都会先阻止；点「以 SolidWorks 源文件为准重新导出」运行 `solidworks_sync.py --job <id>`（显式以源文件覆盖 STL/STEP），再重新审核。
- **G1 通过后又改模型**：切片/G2/G3/标记打印前会再次 `--auto`；若 STL 与 G1 绑定不一致，`jobctl` 门禁被阻断，页面提示先重新审核 G1。「重新导出并重新审核 G1」会同步并 `jobctl reopen --stage model`。
- 手动命令：

```powershell
$py = 'D:\AI3D\.venv\Scripts\python.exe'
& $py D:\AI3D\scripts\solidworks_sync.py --job <id> --auto   # 有修改才导出
& $py D:\AI3D\scripts\solidworks_sync.py --job <id>          # 强制以 SLDPRT 为准重导出
& $py D:\AI3D\scripts\solidworks_status.py --job <id>        # 只读查看是否打开/未保存
```

- 同步只更新文件与审核记录，不批准任何门禁；G1/G2/G3 仍由用户在工作台点击并由 `jobctl` 绑定哈希。所有输出仍在 `jobs\<id>\` 内。

## G3 后自动发送

- 切片 ≠ 发送：`slice_pack.py` 只在本机生成并校验 `print/job.gcode.3mf`，不连接打印机。
- 方案 A（LAN Only + 开发者模式）就绪时，工作台在用户**明确批准 G3 之后**调用 `print_gateway.py send`：FTPS 上传打印包到打印机根目录、MQTT 发布 `project_file`，收到打印机成功确认/进入 `PREPARE`/`RUNNING` 后才把任务切到 `printing`。
- 仍需保留 G3 门禁：**不会在切片完成时直接开打**；G3 后才自动发送，避免误打。G2 切片审核、G3 放行仍由用户点击。
- 工作台「打印状态 → 打印机设置」可填写 IP/SN/access code、从本机 Bambu Studio 导入 SN/access code、测试 MQTT 连接；打印中读取进度/层数/温度并支持暂停/继续/停止。
- 当前代码已完成离线验证（dry-run 载荷、参数与配置校验），**尚未在真实 P1S 上完成上传/启动/控制联调**；首次启用需做 Phase 0。方案 B（Bambu Studio 手动发送）始终可用。
- 安全：`BAMBU_IP` / `BAMBU_SN` / `BAMBU_ACCESS_CODE` 只放 `.env`；access code 不进聊天、日志、manifest 或 URL。P1S 本地 MQTT 通常只允许一个客户端，方案 A 时关闭 Bambu Studio/Handy。

## 排错

- `failed to load SolidWorks type library` / COM 启动失败：确认 SOLIDWORKS 2026 能正常登录/打开零件；关闭启动时的许可/恢复/欢迎对话框后重试。
- 卡在启动：脚本最多等 120 秒；检查 SOLIDWORKS 是否有模态对话框。
- 截图失败（但导出成功）：以 `cad/build_report.json` 的 warnings 为准；可手动在 SOLIDWORKS 查看模型；`--no-previews` 可跳过截图。
- STL 非 watertight：不要继续切片；检查是否有重叠/零厚度/孔越界等特征，改规格后重跑。脚本不会假装通过。
- 需要重建已进入 G1 之后的任务：先 `jobctl reopen --stage model`，再运行脚本。
- 不要同时手动改同一个 .SLDPRT 或打开同名模型做保存；脚本会新建零件并写回 `final/`。
