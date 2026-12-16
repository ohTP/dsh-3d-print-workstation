# Print gateway (Plan A: G3 后自动上传并开打)

`scripts/print_gateway.py` 通过 Bambu Lab 打印机的本地 FTPS / MQTT 服务，把已经通过 G2、并由用户明确批准 G3 的打印包上传并启动。它**不批准任何门禁**，也不会在切片完成时自动开打。

> 当前状态：代码与离线验证已完成；**尚未在真实 P1S 上做过端到端上传/启动/控制联调**。第一次使用请先按本页做 Phase 0 小件验证。Bambu Lab 没有稳定公开的本地打印 API，以下行为来自社区实测与项目实践，固件差异可能导致需要调整载荷。

## 前置条件

- **打印机**：Bambu Lab P1S（其他机型未验证），LAN 与电脑在同一可信局域网。
- **打印机设置**：打开 **LAN Only** + **开发者模式**。P1S 新固件（约 01.08.05+）要求开发者模式才允许第三方本地写命令；开启后云端/Handy 远程功能不可用。
- **连接**：`BAMBU_IP`、`BAMBU_SN`、`BAMBU_ACCESS_CODE`。SN 与 access code 可在工作台从本机 Bambu Studio 导入；IP 看打印机屏幕。
- **单 MQTT 客户端**：P1S 通常只允许一个本地 MQTT 连接。发送/查询状态期间关闭 Bambu Studio 与 Handy 的本地连接，否则可能被拒绝或超时。
- **microSD 卡**：P1S 打印包保存在打印机存储中；确保卡可写且空间足够。
- **耗材**：当前载荷使用 `use_ams=false`（单喷头/外挂料盘）；AMS 多色映射尚未验证。

## 配置

### 工作台（推荐）

打印状态 → 打印机设置：

1. 点 **从 Bambu Studio 导入 SN / access code**（读取本机 `%APPDATA%\BambuStudio\BambuStudio.conf` 的当前用户打印机条目，写入 `.env`，不回显）。
2. 填打印机 IP。
3. 选择 **方案 A**，保存。
4. 点 **测试打印机连接**，应返回打印机状态（如 `IDLE`）。

### 命令行

```powershell
$py = 'D:\AI3D\.venv\Scripts\python.exe'

# 保存 IP/SN/access code（access code 走环境变量，避免进入命令行历史）
$env:AI3D_PRINTER_ACCESS_CODE = '<access-code>'
& $py D:\AI3D\scripts\configure_printer.py --mode A --ip 192.168.1.50 --serial <SN>
Remove-Item Env:AI3D_PRINTER_ACCESS_CODE

# 只读测试连接 / 查询状态
& $py D:\AI3D\scripts\print_gateway.py probe

# 查看某个任务在打印机上的状态（并更新 print/status.json）
& $py D:\AI3D\scripts\print_gateway.py status --job <job-id>
```

`.env` 示例见 `config/.env.example`；`.env` 已被 `.gitignore` 忽略。

## G3 后的自动发送流程

```text
G1 模型审核 → 切片 → G2 切片审核 → 用户点 G3 并确认
  → jobctl approve G3（绑定 G2 打印包哈希，状态 printing_authorized）
  → print_gateway.py send --job <id>
       1. 校验 G3/G2、打印包 SHA-256 与任务状态
       2. 读打印机状态：必须 IDLE/FINISH 且无 print_error
       3. FTPS 上传 print/job.gcode.3mf → 打印机根目录 <job-id>.gcode.3mf
       4. 再次确认打印机空闲，MQTT 发布 project_file
       5. 等待 project_file 成功 ACK 或 gcode_state 进入 PREPARE/RUNNING
  → 成功后 Host 调 jobctl state --to printing
  → 打印状态页读取进度/层数/温度；FINISH→done，FAILED→failed
```

失败时：G3 保持已放行，任务停在 `printing_authorized`，页面显示错误并可重试 **自动上传并开始打印**。**不会自动重放 start/stop**。

## 协议要点（实现参考）

- **FTPS**：`bblp@<ip>:990`，**隐式 TLS**（不是显式 STARTTLS），passive 模式；P1S/vsFTPd 数据通道需要 TLS session reuse。打印机证书为设备自签，客户端不校验证书。
- **MQTT**：`bblp@<ip>:8883`，TLS（不校验证书），MQTT 3.1.1；订阅 `device/<SN>/report`，发布 `device/<SN>/request`。
- **上传位置**：打印包上传到 FTPS **根目录**（不是 `cache/`）；发送 `project_file` 时 URL 使用 `ftp://<filename>`。
- **启动载荷**：`print.command = "project_file"`，`param = "Metadata/plate_<N>.gcode"`，`url = "ftp://<filename>"`，`file = <filename>`，`md5 = ""`，`bed_type = "auto"`，`use_ams = false`，`subtask_name` 为任务名，`project_id/subtask_id/task_id` 使用唯一 int32 值，`profile_id = "0"`，并带 `bed_leveling/auto_bed_leveling/flow_cali/extrude_cali_flag/vibration_cali/layer_inspect/timelapse` 等字段。完整实现见 `scripts/print_gateway.py` 的 `build_payload()`。
- **控制**：`pause` / `resume` / `stop` / `clean_print_error` 走同一请求主题。
- **状态**：`print.gcode_state`、`mc_percent`、`mc_remaining_time`、`layer_num`、`total_layer_num`、喷嘴/热床温度、`subtask_name`、`gcode_file`、`print_error` 等。

## 文件与可观测性

- `print/launch.json`：本任务最近一次上传/启动的文件名、盘号、打印包哈希、启动时间（用于判断状态是否属于当前任务）。
- `print/status.json`：实时状态（`gcode_state`、进度、层数、温度、`stage`、`error`、`matches_job`、`updated_at`）。
- `print/gateway.log`：网关操作日志；不含 access code。
- 工作台每 8 秒（打印状态页打开且任务为 `printing` 时）调用 `print-status` 同步；离开页面后下次打开会补同步终端状态。

## 排错

| 现象 | 检查 |
|---|---|
| MQTT connection failed / timed out | 打印机是否 LAN Only + 开发者模式；IP/SN 是否正确；access code 是否最新；Bambu Studio/Handy 是否占用了单客户端；8883 是否可达 |
| MQTT Connected 但无状态 | SN 是否正确（主题 `device/<SN>/report`）；是否被其他客户端挤掉；等待 2–5 秒重试 |
| FTPS 连接/认证失败 | 990 是否可达；access code；隐式 TLS；关闭其他 FTP 会话 |
| 上传返回 553 / 存储错误 | microSD 是否插好、可写、空间足够；打印机是否报存储错误 |
| `project_file` 被拒绝或 0500-C010 | 打印包是否上传到根目录而不是 `cache/`；G3 绑定哈希是否与打印包一致；固件是否要求不同 URL 形式（`ftp:///`）或额外字段；先清除打印机错误 |
| 打印机 busy / not ready | 打印机可能仍在执行旧任务或处于 FAILED；在打印机上确认空闲/清除错误后再发送；不要同时用 Bambu Studio 发同一任务 |
| 自动完成后状态不更新 | 任务名/文件名是否匹配 `launch.json`；`matches_job=false` 时不会自动标记 done/failed，可在页面手动记录 |
| AMS 打印失败 | 当前自动发送按外挂料盘 `use_ams=false`；AMS 映射未实现，先用 Bambu Studio 手动发送 |

## 安全边界

- **G3 必须由用户在工作台点击并确认**；切片完成不会自动开打。
- 发送失败/超时不会自动重发物理启动/停止命令；重复启动由用户确认重试。
- access code、SN 不进入日志、URL 或聊天；只保存在本机 `.env`。
- 不把 8883/990 暴露到公网；开发者模式只用于可信局域网。
- 网关是本地自动化辅助，不替代打印前检查（热床、耗材、喷嘴、板型）；首次启用必须先小件验证。
