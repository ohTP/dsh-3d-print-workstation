window.__ModuleLoader__.load({
  id: 'dsh-3d-print-workstation',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const NS = 'bambuPrint'
    const API = '/api/bambu-print'

    const ZH = {
      title: '3D 打印工作台',
      kicker: 'AI3D · Bambu Lab P1S',
      subtitle: '任务审核 · 切片报告 · 打印状态',
      refresh: '刷新',
      loading: '加载中…',
      loadingShort: '加载中…',
      retry: '重试',
      loadFailed: '加载失败',
      connected: '服务已连接',
      disconnected: '服务未连接',
      jobsCount: '{count} 个任务',
      connectError: '无法连接 3D 打印服务：{message}',
      serviceNote: '数据来自 D:\\AI3D\\jobs；建模在对话中执行，切片可在此页或 /bambu-print-workflow 中运行。',
      tabsReview: '任务审核',
      tabsSlice: '切片报告',
      tabsPrint: '打印状态',
      emptyTitle: '还没有任务',
      emptyBody: '在对话里发图并输入 /bambu-print-workflow 开始第一单；或者把图片放进 D:\\AI3D\\inbox。',
      emptyCode: '/bambu-print-workflow 打印一个 12cm 高的猫摆件',
      noSelection: '从左侧选择一个任务',
      noSelectionHint: '任务列表来自 D:\\AI3D\\jobs。',
      statusTitle: '当前状态',
      sliceRun: '运行切片',
      sliceRunning: '正在切片…',
      sliceActionDone: '切片完成，请审核 G2',
      sliceActionFailed: '切片失败：{message}',
      sideJobs: '任务',
      jobId: '任务 ID',
      jobUpdated: '更新于 {time}',
      jobNoSlice: '尚未切片',
      jobMode: '路线',
      jobBrief: '需求',
      jobNoBrief: '未填写需求',
      jobImages: '图片与预览',
      jobInputImages: '输入图',
      jobReviewImages: '审核图',
      jobNoImages: '暂无审核图或输入图',
      jobImageFailed: '图片加载失败',
      jobArtifacts: '文件',
      jobNoArtifacts: '暂无文件',
      jobEvents: '最近记录',
      jobMore: '更多操作',
      jobOpenFolder: '打开任务目录',
      jobOpenBambu: '在 Bambu Studio 打开',
      jobOpenSolidWorks: '用 SOLIDWORKS 打开模型',
      jobOpenSolidWorksRequested: '已请求 SOLIDWORKS 打开模型',
      jobOpenSolidWorksHint: '在 SOLIDWORKS 中旋转、测量、查看特征树；预览图只用于快速查看。',
      jobArtifactsHint: '只显示模型源文件、3MF 和 STL；G-code、切片设置和报告都在任务目录里。',
      sourceTitle: '模型改动：',
      sourceSldprtPending: '检测到 SolidWorks 源文件已修改；批准 G1 时会先按修改版重新导出 STL/STEP，并更新审核图。',
      sourceSldprtApproved: 'SolidWorks 源文件已修改，当前 G1/切片仍是旧 STL；请按修改版重新导出并重新审核 G1。',
      sourceBothModified: 'SolidWorks 源文件和 STL 都检测到修改；为避免用错版本，请先选择以哪个为准。推荐「以 SolidWorks 源文件为准重新导出」。',
      sourceStlPending: 'STL 文件已修改（SolidWorks 源文件未变）；批准 G1 将以当前 STL 为准。',
      sourceStlApproved: 'STL 已修改，且 G1 是按当前 STL 批准的；后续切片会使用该 STL。',
      sourceStlApprovedInvalid: 'STL 已被修改，与 G1 批准时不一致，G1 审批已失效；请重新审核 G1。',
      sourceG1Stale: '模型在 G1 批准后被修改或替换，当前 STL 与 G1 绑定不一致；请重新审核 G1。',
      sourceStepModified: 'STEP 已修改（不影响 STL/切片）；G1 与切片仍以 STL 为准。',
      sourceSourceMissing: 'SolidWorks 源文件缺失；仍可用现有 STL 审核，但无法在 SolidWorks 中检查或重新导出。',
      sourceStlMissing: 'STL 文件缺失；请重新导出后才能批准 G1。',
      sourceSyncNow: '用修改版重新导出',
      sourceSyncReReview: '重新导出并重新审核 G1',
      sourceSyncFromSource: '以 SolidWorks 源文件为准重新导出',
      sourceReReview: '重新审核 G1',
      sourceSyncConfirm: '确认以当前 SolidWorks 源文件重新导出 STL/STEP 并更新审核图？任务：{job}。{hint}',
      sourceSyncReopenHint: 'G1/G2/G3 将回到待审，G1 需重新批准。',
      sourceSyncPendingHint: 'G1 仍需你审核通过。',
      sourceSyncDone: '已从 SolidWorks 源文件重新导出 STL/STEP，审核图已更新',
      sourceBadgeModified: '源文件已修改',
      sourceBadgeStl: 'STL 已修改',
      sourceBadgeBoth: '源文件与 STL 已修改',
      sourceBadgeStep: 'STEP 已修改',
      sourceBadgeMissing: '模型文件缺失',
      sourceBadgeStale: 'G1 已失效',
      sourceBadgeUnsaved: '已修改（未保存）',
      sourceUnsavedPending: 'SolidWorks 里有未保存修改；无需手动保存，批准 G1 时会先按当前模型重新导出 STL/STEP。',
      sourceUnsavedApproved: 'SolidWorks 里有未保存修改；当前 G1/切片仍是旧版本，请按当前模型重新导出并重新审核 G1。',
      undoButton: '撤销上一步',
      undoTitle: '点错了？',
      undoConfirm: '确认对“{job}”执行：{action}？',
      undoG1: '撤销 G1 批准，回到模型审核',
      undoG2: '撤销 G2 批准，回到切片审核',
      undoG3: '撤销 G3 放行，回到打印前',
      undoSlicing: '撤销本次切片，回到切片准备',
      undoPrinting: '撤销“打印中”，回到已放行',
      undoDone: '撤销“完成”，回到打印中',
      undoFailed: '撤销“失败”，回到打印中',
      undoCancel: '撤销取消，恢复取消前状态',
      jobCopyPath: '复制路径',
      jobCopied: '路径已复制',
      jobCopyFailed: '复制失败，请手动复制路径',
      jobOpenRequested: '已请求在 Bambu Studio 打开',
      jobFolderOpened: '已打开任务目录',
      jobReopenModel: '退回模型审核',
      jobReopenSlice: '重新切片（退回 G2）',
      jobReopenPrint: '退回打印放行',
      jobCancel: '取消任务',
      jobConfirmReopenModel: '确认退回“{job}”的模型审核？后续切片与打印放行会失效。',
      jobConfirmReopenSlice: '确认重新切片“{job}”？G2/G3 会失效，需要重新运行切片。',
      jobConfirmReopenPrint: '确认退回“{job}”的打印放行？G3 会失效。',
      jobConfirmCancel: '确认取消任务“{job}”？',
      actionOk: '操作成功',
      actionFailed: '操作失败',
      actionFailedWith: '操作失败：{message}',
      stateIntake: '待分流',
      stateModeling: '建模中',
      stateModelReview: '待审模型',
      stateSliceReady: '可切片',
      stateSlicing: '切片中',
      stateSliceReview: '待审切片',
      stateReadyToPrint: '待放行',
      statePrintingAuthorized: '已放行',
      statePrinting: '打印中',
      stateDone: '已完成',
      stateFailed: '失败',
      stateCancelled: '已取消',
      modeAi: 'AI 外观',
      modeSolidworks: 'SolidWorks 功能件',
      modeReplica: '实物复刻',
      gateG1: 'G1 模型',
      gateG2: 'G2 切片',
      gateG3: 'G3 打印放行',
      gatePending: '待审核',
      gateApproved: '已通过',
      gateApprovedAt: '通过于 {time}',
      reviewWaiting: '等待你审核：{gate}',
      reviewNote: '审核备注',
      reviewNotePlaceholder: '写下选择、修改意见或确认语…',
      reviewDefaultG1: '模型通过',
      reviewDefaultG2: '切片通过',
      reviewDefaultG3: '打印放行',
      reviewApproveG1: '批准模型（G1）',
      reviewApproveG2: '批准切片（G2）',
      reviewApproveG3: '批准打印放行（G3）',
      reviewModeApprove: '通过审核',
      reviewModeChanges: '需要修改',
      reviewNoteOptional: '审核备注（可选）',
      reviewNotePlaceholderOptional: '可不填；直接点批准即可',
      reviewChangesLabel: '修改意见（必填）',
      reviewChangesPlaceholder: '写清楚要改什么；提交后不会批准本次审核',
      reviewChangesRequired: '请先填写修改意见',
      reviewChangesNotApproved: '提交后不会批准本次审核',
      reviewSubmitChanges: '提交修改意见（不批准）',
      reviewChangesConfirm: '确认向“{job}”提交 {gate} 修改意见（不批准本次审核）？\n{note}',
      reviewChangesDone: '修改意见已提交，本次未批准；请在对话里让我按意见修改，或调整后重新审核。',
      reviewChangesDoneG1: '修改意见已提交（未批准）；请在对话里让我按意见修改模型。',
      reviewChangesDoneG2: '修改意见已提交（未批准）；已退回切片准备，修改后请重新切片。',
      reviewChangesDoneG3: '修改意见已提交（未批准）；如涉及材料变更会自动退回切片准备，否则请用「退回模型审核」或「重新切片」调整后再放行。',
      reviewLatestFeedback: '最近修改意见：',
      reviewConfirmG1: '确认“{job}”的模型通过并锁定哈希？文件：{file}；SHA-256：{sha}',
      reviewConfirmG1WithSource: '确认“{job}”的模型通过并锁定哈希？文件：{file}；当前哈希：{sha}。如果你在 SOLIDWORKS 里改过模型（包含未保存修改），会先按当前模型重新导出 STL/STEP 再锁定。',
      reviewConfirmG1Source: '确认按修改后的 SolidWorks 源文件重新导出并批准 G1？任务：{job}；源文件：{file}；SHA-256：{sha}',
      reviewConfirmG2: '确认“{job}”的切片通过并锁定打印包哈希？文件：{file}；SHA-256：{sha}',
      reviewConfirmG3: '确认记录“{job}”的 G3 打印放行？实际发送仍需你在 Bambu Studio 中操作。文件：{file}；SHA-256：{sha}',
      reviewPreflight: '打印前检查',
      reviewPreflightBed: '热床已清空，板型与切片一致',
      reviewPreflightMaterial: '耗材/AMS 映射与切片一致',
      reviewPreflightNozzle: '喷嘴、温度与 microSD 已确认',
      reviewPreflightGates: 'G1/G2 有效（哈希一致）',
      reviewPreflightCheck: '我已逐项确认以上打印前检查',
      reviewPreflightRequired: '请先勾选打印前检查',
      reviewG1Hint: 'G1 通过后锁定模型哈希；模型改动需退回重审。',
      reviewG2Hint: '可在 Bambu Studio 打开项目 3MF 查看层预览；G2 通过后锁定打印包哈希。',
      reviewG3Warning: '打印网关尚未接入：G3 只记录放行，不会自动上传/开打。之后请用方案 B 在 Bambu Studio 中发送。',
      reviewSliceHint: '模型已通过 G1，正在等待切片；可在对话里继续，或稍后刷新。',
      reviewImagesHint: '审核图由模型自动生成，模型修改后会更新；完整检查请用 SOLIDWORKS 打开模型。',
      reviewBoundFile: '绑定文件',
      reviewBoundSha: 'SHA-256',
      reviewBoundNoteG1: 'G1 通过时绑定最终 STL 的哈希；SolidWorks 源文件修改会先重新导出再绑定。',
      reviewBoundNoteG1Source: 'SolidWorks 源文件已修改；批准 G1 时会先重新导出 STL/STEP，再绑定新 STL 的哈希。',
      reviewG1SourceHint: '在 SOLIDWORKS 里修改后无需手动保存；批准 G1 会按当前模型重新导出 STL/STEP（包括未保存修改）。',
      reviewBoundNoteG2: 'G2 通过时绑定该打印包的哈希；请对照上方报告、预览与警告。',
      reviewBoundNoteG3: 'G3 放行绑定 G2 已通过的打印包；方案 A 会在放行后自动上传/开打，方案 B 需要手动发送。',
      evidenceUnavailable: '绑定文件或 SHA-256 不可用；请刷新，确认文件存在后再批准。',
      slicePackageChanged: '当前打印包与切片报告不一致（或缺失）；请先重新切片，避免批准错误文件。',
      reviewGoSlice: '查看切片报告并批准 G2',
      reviewGoPrint: '查看打印状态并放行 G3',
      reviewNextHintG2: '完整切片报告、预览和 G2 批准按钮在「切片报告」页。',
      reviewNextHintG3: 'G3 放行按钮、打印前检查、自动发送/方案 B 说明在「打印状态」页。',
      backToReview: '返回任务审核',
      goSlice: '去切片报告',
      goReview: '去任务审核',
      hintIntake: '已收单，等待分流与建模。',
      hintModeling: '建模/后处理中；完成后刷新审核。',
      hintSliceReady: '模型已通过 G1，可以运行切片。',
      hintSlicing: '切片中；稍后刷新查看报告。',
      hintPrintingAuthorized: 'G3 已放行；请到「打印状态」页查看发送/自动打印状态。',
      hintPrinting: '打印中；可在「打印状态」页查看实时进度。',
      hintDone: '任务已完成。',
      hintFailed: '任务失败。',
      hintCancelled: '任务已取消。',
      sliceEmpty: '还没有切片报告。通过 G1 后可在此页或对话中运行切片。',
      sliceTime: '预计打印',
      sliceFilament: '耗材用量',
      sliceWarnings: '切片警告',
      sliceNone: '无',
      sliceMaterial: '材料',
      sliceProcess: '工艺',
      sliceBed: '热床',
      slicePackageHash: '打印包 SHA-256',
      slicePreview: '切片预览',
      sliceNoPreview: '暂无切片预览图',
      sliceGenerated: '生成于 {time}',
      sliceMaterialLabel: '材料',
      sliceMaterialHint: '先选材料再切片；之后都以你选的材料为准，修改材料会作废已有切片/G2/G3。',
      sliceMaterialUpdated: '材料已改为 {material}；请重新切片，后续以新材料为准。',
      sliceMaterialUpdatedReopen: '材料已改为 {material}；原切片/G2/G3 已失效，已退回切片准备。',
      sliceMaterialChangeConfirm: '确认把“{job}”的材料从 {from} 改为 {to}？已有切片和 G2/G3 会失效，需要重新切片。',
      slicePrepTitle: '准备切片',
      slicePrepStale: '上次切片报告已失效（状态或材料已变）；重新切片后才会进入 G2，新切片会以当前材料为准。',
      slicePrepMaterialHint: '选择材料后运行切片；之后的 G2/G3 都使用这份材料。',
      packageAdoptHint: '检测到 print/job.gcode.3mf 已被你修改，与上次切片报告不一致。可采用你修改后的打印包为准，采用后仍需你审核 G2。',
      packageAdoptAction: '采用我修改后的打印包',
      packageAdoptConfirm: '确认以当前 print/job.gcode.3mf 作为“{job}”的打印包？将更新校验哈希；耗时/耗材统计仍来自原切片，G2 保持待审。',
      packageAdoptDone: '已采用你修改后的打印包；请审核 G2',
      packageAdoptedNote: '当前打印包是你修改后的版本，已采用；耗时/耗材统计来自原切片，仅供参考。',
      sliceOpenProject: '在 Bambu Studio 打开项目',
      sliceOpenPackage: '在 Bambu Studio 打开打印包',
      sliceGoPrint: '查看打印状态',
      sliceWaitingG2: '当前等待 G2 切片审核；批准按钮在下方。',
      sliceApproved: 'G2 已通过，打印包哈希已锁定。',
      printTitle: '打印状态',
      printPrinter: '打印机',
      printModel: '型号',
      printMode: '模式',
      printModeA: '方案 A · LAN Only + 开发者模式',
      printModeB: '方案 B · Bambu Studio 内发送',
      printModeUnset: '未选择',
      printIp: 'IP',
      printSerial: '序列号',
      printAccess: 'Access code',
      printReachable: '端口可达性',
      printMqtt: 'MQTT 8883',
      printFtps: 'FTPS 990',
      printGateway: '打印网关',
      printGatewayPending: '未就绪',
      printGatewayNote: '自动发送未就绪；G3 放行后需按方案 B 在 Bambu Studio 中手动发送。',
      printGatewayReadyNote: '方案 A 自动发送已就绪：G3 放行后会自动上传打印包并开始打印。',
      printGatewayModeBNote: '当前为方案 B（手动发送）；在下方选择方案 A 并保存后可启用自动发送。',
      printPlanB: '方案 B：手动发送',
      printPlanBSteps: '1) 在 Bambu Studio 打开 print/job.gcode.3mf；2) 确认打印机、耗材、热床；3) 发送并开始打印；4) 回到这里标记打印中/完成。',
      printTools: '软件与准备',
      printBambu: 'Bambu Studio',
      printSolidworks: 'SolidWorks',
      printBlender: 'Blender',
      printCloud: '云端建模',
      printConsent: '图片上传同意',
      printApiKey: 'API Key',
      printReady: '已就绪',
      printNotReady: '未就绪',
      printSet: '已配置',
      printUnset: '未配置',
      printRefresh: '刷新打印机状态',
      printSelectedJob: '当前任务',
      printNoJob: '从左侧选择一个任务查看它的打印状态',
      printJobState: '任务状态',
      printPackage: '打印包',
      printNoPackage: '尚未生成打印包',
      printManual: '手动打印记录',
      printMarkPrinting: '标记为打印中',
      printMarkDone: '标记完成',
      printMarkFailed: '标记失败',
      printMarkCancelled: '取消任务',
      printConfirmPrinting: '确认“{job}”已在打印机上开始打印？',
      printConfirmDone: '确认“{job}”打印已完成？',
      printConfirmFailed: '确认“{job}”打印失败？',
      printConfirmCancel: '确认取消任务“{job}”？',
      printLastUpdated: '打印机状态更新于 {time}',
      printNotConfigured: '请在上方「打印机设置」填写 IP、序列号和 access code，并选择方案 A 或 B。',
      printNoGateway: '实时进度与自动开打需要先完成打印机设置并选择方案 A。',
      printNextStep: '先完成前面的审核，再到本页放行。',
      printNoJobSelected: '未选择任务',
      printPreflightForG3: 'G3 打印放行需要你先完成打印前检查。',
      printReachableYes: '可达',
      printReachableNo: '不可达',
      printerSetupTitle: '打印机设置（方案 A 自动发送）',
      printerSetupHint: '打印机需开启 LAN Only + 开发者模式。IP/序列号/access code 只保存在本机 .env，保存后不会显示回来；Bambu Studio/Handy 不要同时占用本地连接。',
      printerSetupIp: '打印机 IP',
      printerSetupSerial: '序列号（SN）',
      printerSetupAccess: 'Access code',
      printerSetupKeep: '已配置；留空保持不变',
      printerSetupMode: '发送方式',
      printerSetupModeA: '方案 A：G3 后自动上传/开打',
      printerSetupModeB: '方案 B：手动在 Bambu Studio 发送',
      printerSetupSave: '保存打印机设置',
      printerSetupTest: '测试打印机连接',
      printerImport: '从 Bambu Studio 导入 SN / access code',
      printerImportDone: '已从本机 Bambu Studio 导入 SN 和 access code（不会显示）；请填写 IP 后保存方案 A。',
      printerSetupSaved: '打印机设置已保存',
      printerTestOk: '连接成功：打印机状态 {state}',
      printerTestFailed: '连接测试失败：{message}',
      printLiveTitle: '打印机实时状态',
      printLiveNoData: '暂无实时状态；开始打印后会自动刷新，也可点「刷新状态」。',
      printLiveUpdated: '更新于 {time}',
      printLiveState: '打印机状态',
      printLiveProgress: '进度',
      printLiveLayer: '层',
      printLiveRemaining: '剩余时间',
      printLiveTemps: '喷嘴 / 热床',
      printLiveMatch: '匹配当前任务',
      printLiveYes: '是',
      printLiveNo: '否',
      printRefreshStatus: '刷新状态',
      printAutoSendNow: '自动上传并开始打印',
      printAutoSendConfirm: '确认立即上传“{job}”的打印包并开始打印？',
      printAutoSendDone: '已上传并开始打印',
      printAutoSendFailed: '自动发送失败；G3 已放行，可点「自动上传并开始打印」重试，或按方案 B 手动发送。',
      printPause: '暂停',
      printResume: '继续',
      printStop: '停止打印',
      printStopConfirm: '确认停止“{job}”的打印？打印机会立即停止，任务将标记为已取消。',
      printStopDone: '已发送停止指令，任务已取消',
      printPauseDone: '已发送暂停指令',
      printResumeDone: '已发送继续指令',
      printClearError: '清除打印机错误',
      printClearErrorDone: '已发送清除错误指令',
      printManualFallback: '手动记录（备用）',
      printAutoModeHint: '方案 A：G3 放行后自动上传并开打。',
      gcodeIdle: '空闲',
      gcodePrepare: '准备中',
      gcodeRunning: '打印中',
      gcodePause: '已暂停',
      gcodeFinish: '已完成',
      gcodeFailed: '失败',
      gcodeSlicing: '处理中',
      reviewG3WarningAuto: 'G3 放行后会自动上传打印包并开始打印。请确认打印机在线、空闲、热床清空、耗材就绪；Bambu Studio/Handy 已关闭。',
      reviewConfirmG3Auto: '确认 G3 放行并自动上传、开始打印？任务：{job}；文件：{file}；SHA-256：{sha}。点击确认后会立即发送到打印机。',
      reviewPreflightPrinter: '打印机在线、空闲，已开启 LAN Only + 开发者模式；Bambu Studio/Handy 已关闭',
      hintPrintingAuthorizedAuto: 'G3 已放行，正在发送/等待打印机启动；如果发送失败，可在下方点「自动上传并开始打印」重试。',
      artifactModel: '定稿模型',
      artifactModelStep: 'STEP 模型（归档/打印）',
      artifactModelSldprt: 'SolidWorks 源文件（SLDPRT）',
      artifactProject: '项目 3MF',
      artifactPackage: '打印包 .gcode.3mf',
      artifactGcode: 'G-code',
      artifactSettings: '切片设置 JSON',
      artifactReport: '切片报告 JSON',
      artifactManifest: 'Manifest',
      artifactReviewReport: '体检报告',
      artifactUnknown: '文件',
      errorLoad: '加载失败：{message}',
      errorAction: '操作失败：{message}',
      copyFailed: '复制失败',
      close: '关闭',
      lightboxAlt: '图片预览',
      badgeReady: '就绪',
      noData: '暂无数据',
      selectJob: '请选择任务',
      jobFolder: '任务目录',
      updatedAt: '更新于 {time}',
      briefSize: '尺寸：{value}',
      briefMaterial: '材料：{value}',
      briefColor: '颜色：{value}',
    }

    const EN = {
      ...ZH,
      title: '3D print workbench',
      kicker: 'AI3D · Bambu Lab P1S',
      subtitle: 'Task review · slice reports · printer status',
      refresh: 'Refresh',
      loading: 'Loading…',
      loadingShort: 'Loading…',
      retry: 'Retry',
      loadFailed: 'Failed to load',
      connected: 'Service connected',
      disconnected: 'Service disconnected',
      jobsCount: '{count} job(s)',
      connectError: 'Cannot reach the 3D print service: {message}',
      serviceNote: 'Data comes from D:\\AI3D\\jobs; modeling runs in chat, while slicing can run here or via /bambu-print-workflow.',
      tabsReview: 'Review',
      tabsSlice: 'Slice report',
      tabsPrint: 'Printer status',
      emptyTitle: 'No jobs yet',
      emptyBody: 'Send images in chat with /bambu-print-workflow, or drop images into D:\\AI3D\\inbox.',
      emptyCode: '/bambu-print-workflow print a 12 cm tall cat figurine',
      noSelection: 'Select a job on the left',
      noSelectionHint: 'Jobs come from D:\\AI3D\\jobs.',
      statusTitle: 'Current status',
      sliceRun: 'Run slicing',
      sliceRunning: 'Slicing…',
      sliceActionDone: 'Slicing finished; review G2',
      sliceActionFailed: 'Slicing failed: {message}',
      sideJobs: 'Jobs',
      jobId: 'Job ID',
      jobUpdated: 'Updated {time}',
      jobNoSlice: 'Not sliced yet',
      jobMode: 'Route',
      jobBrief: 'Brief',
      jobNoBrief: 'No brief',
      jobImages: 'Images & previews',
      jobInputImages: 'Inputs',
      jobReviewImages: 'Review images',
      jobNoImages: 'No review or input images',
      jobImageFailed: 'Image failed to load',
      jobArtifacts: 'Files',
      jobNoArtifacts: 'No files yet',
      jobEvents: 'Recent events',
      jobMore: 'More actions',
      jobOpenFolder: 'Open job folder',
      jobOpenBambu: 'Open in Bambu Studio',
      jobOpenSolidWorks: 'Open model in SOLIDWORKS',
      jobOpenSolidWorksRequested: 'Asked SOLIDWORKS to open the model',
      jobOpenSolidWorksHint: 'Rotate, measure, and inspect the feature tree in SOLIDWORKS; previews are only a quick look.',
      jobArtifactsHint: 'Only CAD source files, 3MF and STL are shown; G-code, slice settings and reports live in the job folder.',
      sourceTitle: 'Model change:',
      sourceSldprtPending: 'The SolidWorks source was modified; approving G1 will re-export STL/STEP from the modified model and refresh previews first.',
      sourceSldprtApproved: 'The SolidWorks source was modified while G1/slicing still use the old STL; re-export and re-review G1.',
      sourceBothModified: 'Both the SolidWorks source and the STL were modified; choose which one is authoritative first. Recommended: re-export from SolidWorks.',
      sourceStlPending: 'The STL was modified (source unchanged); G1 approval will bind the current STL.',
      sourceStlApproved: 'The STL was modified and G1 was approved against it; slicing will use this STL.',
      sourceStlApprovedInvalid: 'The STL no longer matches the G1 approval; G1 is invalid. Re-review G1.',
      sourceG1Stale: 'The model changed after G1 approval, so the current STL no longer matches G1. Re-review G1.',
      sourceStepModified: 'STEP was modified (does not affect STL/slicing); G1 and slicing still use the STL.',
      sourceSourceMissing: 'The SolidWorks source is missing; the existing STL can still be reviewed, but SolidWorks inspection/re-export is unavailable.',
      sourceStlMissing: 'The STL is missing; export it before approving G1.',
      sourceSyncNow: 'Re-export modified model',
      sourceSyncReReview: 'Re-export and re-review G1',
      sourceSyncFromSource: 'Re-export from SolidWorks source',
      sourceReReview: 'Re-review G1',
      sourceSyncConfirm: 'Re-export STL/STEP from the current SolidWorks source and refresh previews? Job: {job}. {hint}',
      sourceSyncReopenHint: 'G1/G2/G3 return to pending; G1 must be approved again.',
      sourceSyncPendingHint: 'G1 is still waiting for your approval.',
      sourceSyncDone: 'STL/STEP re-exported from the SolidWorks source; previews refreshed',
      sourceBadgeModified: 'Source modified',
      sourceBadgeStl: 'STL modified',
      sourceBadgeBoth: 'Source & STL modified',
      sourceBadgeStep: 'STEP modified',
      sourceBadgeMissing: 'Model file missing',
      sourceBadgeStale: 'G1 invalid',
      sourceBadgeUnsaved: 'Modified (unsaved)',
      sourceUnsavedPending: 'SOLIDWORKS has unsaved edits; no manual save needed — approving G1 re-exports STL/STEP from the current model first.',
      sourceUnsavedApproved: 'SOLIDWORKS has unsaved edits while G1/slicing still use the old model; re-export and re-review G1.',
      undoButton: 'Undo last step',
      undoTitle: 'Changed your mind?',
      undoConfirm: 'Apply to "{job}": {action}?',
      undoG1: 'Undo G1 approval and return to model review',
      undoG2: 'Undo G2 approval and return to slice review',
      undoG3: 'Undo G3 authorization and return to ready-to-print',
      undoSlicing: 'Undo this slice and return to ready-to-slice',
      undoPrinting: 'Undo "printing" and return to authorized',
      undoDone: 'Undo "done" and return to printing',
      undoFailed: 'Undo "failed" and return to printing',
      undoCancel: 'Undo cancellation and restore the previous state',
      jobCopyPath: 'Copy path',
      jobCopied: 'Path copied',
      jobCopyFailed: 'Copy failed; copy the path manually',
      jobOpenRequested: 'Asked Bambu Studio to open the file',
      jobFolderOpened: 'Opened job folder',
      jobReopenModel: 'Reopen model review',
      jobReopenSlice: 'Re-slice (reopen G2)',
      jobReopenPrint: 'Reopen print gate',
      jobCancel: 'Cancel job',
      jobConfirmReopenModel: 'Reopen model review for "{job}"? Later slice and print approvals will be invalidated.',
      jobConfirmReopenSlice: 'Re-slice "{job}"? G2/G3 will be invalidated and slicing must run again.',
      jobConfirmReopenPrint: 'Reopen print authorization for "{job}"? G3 will be invalidated.',
      jobConfirmCancel: 'Cancel job "{job}"?',
      actionOk: 'Done',
      actionFailed: 'Action failed',
      actionFailedWith: 'Action failed: {message}',
      stateIntake: 'Intake',
      stateModeling: 'Modeling',
      stateModelReview: 'Model review',
      stateSliceReady: 'Ready to slice',
      stateSlicing: 'Slicing',
      stateSliceReview: 'Slice review',
      stateReadyToPrint: 'Ready to print',
      statePrintingAuthorized: 'Print authorized',
      statePrinting: 'Printing',
      stateDone: 'Done',
      stateFailed: 'Failed',
      stateCancelled: 'Cancelled',
      modeAi: 'AI appearance',
      modeSolidworks: 'SolidWorks functional',
      modeReplica: 'Replica',
      gateG1: 'G1 model',
      gateG2: 'G2 slice',
      gateG3: 'G3 print authorization',
      gatePending: 'Pending',
      gateApproved: 'Approved',
      gateApprovedAt: 'Approved {time}',
      reviewWaiting: 'Waiting for your review: {gate}',
      reviewNote: 'Review note',
      reviewNotePlaceholder: 'Choice, change request, or confirmation…',
      reviewDefaultG1: 'Model approved',
      reviewDefaultG2: 'Slice approved',
      reviewDefaultG3: 'Print authorized',
      reviewApproveG1: 'Approve model (G1)',
      reviewApproveG2: 'Approve slice (G2)',
      reviewApproveG3: 'Authorize print (G3)',
      reviewModeApprove: 'Approve',
      reviewModeChanges: 'Needs changes',
      reviewNoteOptional: 'Approval note (optional)',
      reviewNotePlaceholderOptional: 'Optional; approve directly without filling this in',
      reviewChangesLabel: 'Change request (required)',
      reviewChangesPlaceholder: 'Describe what to change; submitting does not approve this review',
      reviewChangesRequired: 'Enter a change request first',
      reviewChangesNotApproved: 'Submitting does not approve this review',
      reviewSubmitChanges: 'Submit change request (not approved)',
      reviewChangesConfirm: 'Submit a {gate} change request for "{job}" (not approved)?\n{note}',
      reviewChangesDone: 'Change request submitted; not approved. Ask me in chat to apply it, or revise and review again.',
      reviewChangesDoneG1: 'Change request submitted (not approved); ask me in chat to revise the model accordingly.',
      reviewChangesDoneG2: 'Change request submitted (not approved); returned to ready-to-slice. Re-slice after changes.',
      reviewChangesDoneG3: 'Change request submitted (not approved); a material change automatically reopens slicing, otherwise use Reopen model or Re-slice before authorizing again.',
      reviewLatestFeedback: 'Latest change request:',
      reviewConfirmG1: 'Approve the model for "{job}" and bind its hash? File: {file}; SHA-256: {sha}',
      reviewConfirmG1WithSource: 'Approve the model for "{job}" and bind its hash? File: {file}; current hash: {sha}. If you edited the model in SOLIDWORKS (even unsaved), it will be re-exported to STL/STEP before binding.',
      reviewConfirmG1Source: 'Re-export from the modified SolidWorks source and approve G1? Job: {job}; source: {file}; SHA-256: {sha}',
      reviewConfirmG2: 'Approve the slice for "{job}" and bind the package hash? File: {file}; SHA-256: {sha}',
      reviewConfirmG3: 'Record G3 print authorization for "{job}"? The actual send still happens in Bambu Studio. File: {file}; SHA-256: {sha}',
      reviewPreflight: 'Preflight',
      reviewPreflightBed: 'Bed is clear and the plate matches the slice',
      reviewPreflightMaterial: 'Filament / AMS mapping matches the slice',
      reviewPreflightNozzle: 'Nozzle, temperatures, and microSD are confirmed',
      reviewPreflightGates: 'G1/G2 are valid (hashes match)',
      reviewPreflightCheck: 'I have checked every preflight item above',
      reviewPreflightRequired: 'Complete the preflight check first',
      reviewG1Hint: 'G1 binds the model hash; model changes require a new review.',
      reviewG2Hint: 'Open the project 3MF in Bambu Studio for layer preview; G2 binds the package hash.',
      reviewG3Warning: 'The print gateway is not connected: G3 records authorization only and does not upload or start a print. Use Plan B in Bambu Studio afterward.',
      reviewSliceHint: 'The model passed G1 and is waiting for slicing; continue in chat or refresh later.',
      reviewImagesHint: 'Review images are generated from the model and refresh after edits; use SOLIDWORKS for full inspection.',
      reviewBoundFile: 'Bound file',
      reviewBoundSha: 'SHA-256',
      reviewBoundNoteG1: 'G1 binds the final STL hash; SolidWorks source edits are re-exported before binding.',
      reviewBoundNoteG1Source: 'The SolidWorks source was modified; G1 approval will re-export STL/STEP first, then bind the new STL hash.',
      reviewG1SourceHint: 'No need to save manually after editing in SOLIDWORKS; G1 approval re-exports the current model to STL/STEP (including unsaved edits).',
      reviewBoundNoteG2: 'G2 binds this print package hash; compare the report, preview, and warnings above.',
      reviewBoundNoteG3: 'G3 binds the package already approved in G2; Plan A uploads/starts automatically after G3, while Plan B sends manually.',
      evidenceUnavailable: 'The bound file or SHA-256 is unavailable; refresh and confirm the file exists before approving.',
      slicePackageChanged: 'The current print package differs from the slice report (or is missing); re-slice before approving.',
      reviewGoSlice: 'Review slice report and approve G2',
      reviewGoPrint: 'Review print status and authorize G3',
      reviewNextHintG2: 'The full slice report, preview, and G2 approval button are on the Slice report tab.',
      reviewNextHintG3: 'The G3 button, preflight, and auto-send/Plan B instructions are on the Printer status tab.',
      backToReview: 'Back to review',
      goSlice: 'Go to slice report',
      goReview: 'Go to review',
      hintIntake: 'Job created; waiting for routing and modeling.',
      hintModeling: 'Modeling/post-processing; refresh when ready.',
      hintSliceReady: 'Model passed G1; ready to slice.',
      hintSlicing: 'Slicing; refresh for the report.',
      hintPrintingAuthorized: 'G3 authorized; see the Printer status tab for sending/auto-start status.',
      hintPrinting: 'Printing; see live progress on the Printer status tab.',
      hintDone: 'Job complete.',
      hintFailed: 'Job failed.',
      hintCancelled: 'Job cancelled.',
      sliceEmpty: 'No slice report yet. After G1, run slicing here or in chat.',
      sliceTime: 'Print time',
      sliceFilament: 'Filament',
      sliceWarnings: 'Warnings',
      sliceNone: 'None',
      sliceMaterial: 'Material',
      sliceProcess: 'Process',
      sliceBed: 'Bed',
      slicePackageHash: 'Package SHA-256',
      slicePreview: 'Slice preview',
      sliceNoPreview: 'No slice preview yet',
      sliceGenerated: 'Generated {time}',
      sliceMaterialLabel: 'Material',
      sliceMaterialHint: 'Pick the material before slicing; later G2/G3 follow your choice, and changing it invalidates any existing slice/G2/G3.',
      sliceMaterialUpdated: 'Material changed to {material}; re-slice so later steps use it.',
      sliceMaterialUpdatedReopen: 'Material changed to {material}; the old slice and G2/G3 were invalidated; back to ready-to-slice.',
      sliceMaterialChangeConfirm: 'Change the material for "{job}" from {from} to {to}? The existing slice and G2/G3 will be invalidated and must be re-sliced.',
      slicePrepTitle: 'Prepare slice',
      slicePrepStale: 'The previous slice report is stale (state or material changed). Re-slice to enter G2; the new slice uses the current material.',
      slicePrepMaterialHint: 'Choose the material, then run slicing; G2/G3 will use it.',
      packageAdoptHint: 'print/job.gcode.3mf was modified and no longer matches the slice report. You can adopt your modified package; G2 still needs your approval.',
      packageAdoptAction: 'Adopt my modified print package',
      packageAdoptConfirm: 'Adopt the current print/job.gcode.3mf as the package for "{job}"? Its hash will be re-bound; time/filament stats stay from the original slice, and G2 remains pending.',
      packageAdoptDone: 'Adopted your modified print package; review G2',
      packageAdoptedNote: 'This print package is your modified version and has been adopted; time/filament stats are from the original slice and are informational only.',
      sliceOpenProject: 'Open project in Bambu Studio',
      sliceOpenPackage: 'Open print package in Bambu Studio',
      sliceGoPrint: 'View printer status',
      sliceWaitingG2: 'Waiting for G2 slice review; approve below.',
      sliceApproved: 'G2 approved; package hash is bound.',
      printTitle: 'Printer status',
      printPrinter: 'Printer',
      printModel: 'Model',
      printMode: 'Mode',
      printModeA: 'Plan A · LAN Only + Developer Mode',
      printModeB: 'Plan B · Send inside Bambu Studio',
      printModeUnset: 'Not chosen',
      printIp: 'IP',
      printSerial: 'Serial',
      printAccess: 'Access code',
      printReachable: 'Port reachability',
      printMqtt: 'MQTT 8883',
      printFtps: 'FTPS 990',
      printGateway: 'Print gateway',
      printGatewayPending: 'Not ready',
      printGatewayNote: 'Auto-send is not ready; after G3, send manually with Plan B in Bambu Studio.',
      printGatewayReadyNote: 'Plan A auto-send is ready: G3 approval uploads the package and starts the print automatically.',
      printGatewayModeBNote: 'Currently Plan B (manual send); select Plan A below and save to enable auto-send.',
      printPlanB: 'Plan B: manual send',
      printPlanBSteps: '1) Open print/job.gcode.3mf in Bambu Studio; 2) confirm printer, filament, and plate; 3) send and start; 4) mark Printing/Done here.',
      printTools: 'Tools & readiness',
      printBambu: 'Bambu Studio',
      printSolidworks: 'SolidWorks',
      printBlender: 'Blender',
      printCloud: 'Cloud modeling',
      printConsent: 'Image upload consent',
      printApiKey: 'API Key',
      printReady: 'Ready',
      printNotReady: 'Not ready',
      printSet: 'Configured',
      printUnset: 'Not configured',
      printRefresh: 'Refresh printer status',
      printSelectedJob: 'Selected job',
      printNoJob: 'Select a job on the left to see its print status',
      printJobState: 'Job state',
      printPackage: 'Print package',
      printNoPackage: 'No print package yet',
      printManual: 'Manual print tracking',
      printMarkPrinting: 'Mark as printing',
      printMarkDone: 'Mark done',
      printMarkFailed: 'Mark failed',
      printMarkCancelled: 'Cancel job',
      printConfirmPrinting: 'Confirm the print for "{job}" started on the printer?',
      printConfirmDone: 'Confirm the print for "{job}" finished?',
      printConfirmFailed: 'Confirm the print for "{job}" failed?',
      printConfirmCancel: 'Confirm cancelling job "{job}"?',
      printLastUpdated: 'Printer status updated {time}',
      printNotConfigured: 'Fill in IP, serial and access code in Printer setup above, then choose Plan A or B.',
      printNoGateway: 'Live progress and automatic start require printer setup and Plan A.',
      printNextStep: 'Complete the earlier review first, then authorize on this tab.',
      printNoJobSelected: 'No job selected',
      printPreflightForG3: 'G3 requires the print preflight check first.',
      printReachableYes: 'Reachable',
      printReachableNo: 'Unreachable',
      printerSetupTitle: 'Printer setup (Plan A auto-send)',
      printerSetupHint: 'Enable LAN Only + Developer Mode on the printer. IP/serial/access code are stored only in local .env and are never shown back; keep Bambu Studio/Handy closed while the gateway is connected.',
      printerSetupIp: 'Printer IP',
      printerSetupSerial: 'Serial (SN)',
      printerSetupAccess: 'Access code',
      printerSetupKeep: 'Configured; leave blank to keep',
      printerSetupMode: 'Send mode',
      printerSetupModeA: 'Plan A: auto upload/start after G3',
      printerSetupModeB: 'Plan B: manual send in Bambu Studio',
      printerSetupSave: 'Save printer settings',
      printerSetupTest: 'Test printer connection',
      printerImport: 'Import SN / access code from Bambu Studio',
      printerImportDone: 'Imported SN and access code from local Bambu Studio (not shown); enter the IP and save Plan A.',
      printerSetupSaved: 'Printer settings saved',
      printerTestOk: 'Connected: printer state {state}',
      printerTestFailed: 'Connection test failed: {message}',
      printLiveTitle: 'Live printer status',
      printLiveNoData: 'No live status yet; it refreshes during printing, or click Refresh status.',
      printLiveUpdated: 'Updated {time}',
      printLiveState: 'Printer state',
      printLiveProgress: 'Progress',
      printLiveLayer: 'Layer',
      printLiveRemaining: 'Remaining',
      printLiveTemps: 'Nozzle / bed',
      printLiveMatch: 'Matches this job',
      printLiveYes: 'Yes',
      printLiveNo: 'No',
      printRefreshStatus: 'Refresh status',
      printAutoSendNow: 'Auto upload and start print',
      printAutoSendConfirm: 'Upload the print package for "{job}" and start the print now?',
      printAutoSendDone: 'Uploaded and print started',
      printAutoSendFailed: 'Auto-send failed; G3 is still authorized — retry with Auto upload and start print, or use Plan B manually.',
      printPause: 'Pause',
      printResume: 'Resume',
      printStop: 'Stop print',
      printStopConfirm: 'Stop the print for "{job}"? The printer stops immediately and the job will be marked cancelled.',
      printStopDone: 'Stop sent; job cancelled',
      printPauseDone: 'Pause sent',
      printResumeDone: 'Resume sent',
      printClearError: 'Clear printer error',
      printClearErrorDone: 'Clear-error sent',
      printManualFallback: 'Manual tracking (fallback)',
      printAutoModeHint: 'Plan A: G3 approval uploads and starts the print automatically.',
      gcodeIdle: 'Idle',
      gcodePrepare: 'Preparing',
      gcodeRunning: 'Printing',
      gcodePause: 'Paused',
      gcodeFinish: 'Finished',
      gcodeFailed: 'Failed',
      gcodeSlicing: 'Processing',
      reviewG3WarningAuto: 'G3 will upload the print package and start the print automatically. Confirm the printer is online/idle, the bed is clear, filament is ready, and Bambu Studio/Handy is closed.',
      reviewConfirmG3Auto: 'Authorize G3 and auto upload/start the print? Job: {job}; file: {file}; SHA-256: {sha}. Confirming sends it to the printer immediately.',
      reviewPreflightPrinter: 'Printer online/idle with LAN Only + Developer Mode; Bambu Studio/Handy closed',
      hintPrintingAuthorizedAuto: 'G3 authorized; uploading/waiting for the printer to start. If sending failed, click Auto upload and start print below to retry.',
      artifactModel: 'Final model',
      artifactModelStep: 'STEP model (archive/print)',
      artifactModelSldprt: 'SolidWorks source (SLDPRT)',
      artifactProject: 'Project 3MF',
      artifactPackage: 'Print package .gcode.3mf',
      artifactGcode: 'G-code',
      artifactSettings: 'Slice settings JSON',
      artifactReport: 'Slice report JSON',
      artifactManifest: 'Manifest',
      artifactReviewReport: 'Health report',
      artifactUnknown: 'File',
      errorLoad: 'Load failed: {message}',
      errorAction: 'Action failed: {message}',
      copyFailed: 'Copy failed',
      close: 'Close',
      lightboxAlt: 'Image preview',
      badgeReady: 'Ready',
      noData: 'No data',
      selectJob: 'Select a job',
      jobFolder: 'Job folder',
      updatedAt: 'Updated {time}',
      briefSize: 'Size: {value}',
      briefMaterial: 'Material: {value}',
      briefColor: 'Color: {value}',
    }

    const CSS = `
.b3d-root { height: 100%; overflow-y: auto; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13.5px; line-height: 1.55; }
.b3d-shell { max-width: 1440px; margin: 0 auto; padding: 22px 26px 28px; box-sizing: border-box; }
.b3d-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.b3d-kicker { font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); font-weight: 700; }
.b3d-title { margin: 4px 0 2px; font-size: 22px; line-height: 1.25; font-weight: 750; letter-spacing: -.01em; }
.b3d-sub { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.b3d-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.b3d-tabs { display: flex; gap: 4px; margin: 12px 0 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.b3d-tab { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); padding: 8px 13px 9px; margin-bottom: -1px; font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; border-bottom: 2px solid transparent; border-radius: 7px 7px 0 0; }
.b3d-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.b3d-tab.is-active { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); }
.b3d-tab:focus-visible, .b3d-btn:focus-visible, .b3d-job:focus-visible, .b3d-img-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.b3d-layout { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 20px; align-items: start; }
.b3d-side { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; padding: 10px; position: sticky; top: 12px; max-height: calc(100vh - 150px); overflow-y: auto; box-sizing: border-box; }
.b3d-side-head { display: flex; justify-content: space-between; align-items: center; padding: 2px 4px 8px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
.b3d-count { font-weight: 600; letter-spacing: 0; text-transform: none; }
.b3d-jobs { display: flex; flex-direction: column; gap: 6px; }
.b3d-job { width: 100%; text-align: left; appearance: none; background: transparent; color: inherit; border: 1px solid transparent; border-radius: 10px; padding: 9px 10px; cursor: pointer; font: inherit; display: block; }
.b3d-job:hover { background: var(--dsw-alias-bg-layer-2); }
.b3d-job.is-active { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsw-alias-border-l1)); }
.b3d-job-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.b3d-job-title { font-size: 13px; font-weight: 650; line-height: 1.35; overflow-wrap: anywhere; }
.b3d-job-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--dsw-alias-label-secondary); font-size: 11.5px; margin-top: 4px; }
.b3d-job-gates { display: flex; gap: 5px; margin-top: 7px; }
.b3d-gate-dot { font-size: 10px; font-weight: 700; letter-spacing: .02em; color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 5px; padding: 1px 5px; background: var(--dsw-alias-bg-layer-2); }
.b3d-gate-dot.is-done { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.b3d-main { min-width: 0; }
.b3d-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; margin-bottom: 14px; overflow: hidden; }
.b3d-card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 15px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.b3d-card-title { margin: 0; font-size: 12.5px; font-weight: 700; letter-spacing: .015em; }
.b3d-card-extra { color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.b3d-card-body { padding: 13px 15px 15px; }
.b3d-job-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
.b3d-job-head-title { margin: 0; font-size: 18px; line-height: 1.35; font-weight: 700; overflow-wrap: anywhere; }
.b3d-job-head-meta { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.b3d-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 12px 0 0; }
.b3d-stat { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 9px 11px; min-width: 0; }
.b3d-stat-label { color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; }
.b3d-stat-value { margin-top: 3px; font-size: 15px; font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
.b3d-stat-sub { color: var(--dsw-alias-label-secondary); font-size: 11px; margin-top: 2px; overflow-wrap: anywhere; }
.b3d-stepper { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 12px 0 0; }
.b3d-step { display: flex; align-items: center; gap: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 8px 9px; min-width: 0; }
.b3d-step-dot { flex: 0 0 22px; width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: var(--dsw-alias-label-secondary); box-sizing: border-box; }
.b3d-step-dot.is-done { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.b3d-step-title { font-size: 11.5px; font-weight: 700; }
.b3d-step-sub { font-size: 10.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.b3d-approve { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsw-alias-border-l1)); }
.b3d-approve .b3d-card-head { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1)); }
.b3d-hint { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.b3d-hint-strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.b3d-textarea { width: 100%; min-height: 66px; resize: vertical; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); padding: 8px 10px; font: inherit; font-size: 13px; line-height: 1.5; }
.b3d-textarea::placeholder { color: var(--dsw-alias-label-secondary); }
.b3d-textarea:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.b3d-toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.b3d-toolbar-end { justify-content: flex-end; }
.b3d-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; appearance: none; font: inherit; font-size: 12.5px; font-weight: 650; line-height: 1.3; padding: 6px 11px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); cursor: pointer; }
.b3d-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.b3d-btn:disabled { opacity: .5; cursor: not-allowed; }
.b3d-btn-sm { font-size: 11.5px; padding: 4px 8px; border-radius: 7px; }
.b3d-btn-primary { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); }
.b3d-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }
.b3d-btn-success { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent); }
.b3d-btn-success:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent); }
.b3d-btn-warn { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.b3d-btn-warn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 18%, transparent); }
.b3d-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 50%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); }
.b3d-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent); }
.b3d-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.b3d-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.b3d-pill { display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; padding: 2px 8px; font-size: 10.5px; font-weight: 700; line-height: 1.5; white-space: nowrap; border: 1px solid transparent; }
.b3d-pill .b3d-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: 0 0 auto; }
.b3d-tone-idle { color: var(--dsw-alias-state-idle-primary); background: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 25%, transparent); }
.b3d-tone-info { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); }
.b3d-tone-success { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); }
.b3d-tone-warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent); }
.b3d-tone-error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent); }
.b3d-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; border-radius: 10px; padding: 9px 12px; margin: 10px 0 0; font-size: 12.5px; border: 1px solid transparent; }
.b3d-banner-success { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); }
.b3d-banner-error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent); }
.b3d-banner-warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); }
.b3d-note { border-left: 3px solid var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, var(--dsw-alias-bg-layer-2)); border-radius: 0 8px 8px 0; padding: 8px 10px; font-size: 12px; color: var(--dsw-alias-label-primary); }
.b3d-note-strong { font-weight: 700; margin-bottom: 2px; }
.b3d-check { display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; cursor: pointer; user-select: none; }
.b3d-check input { margin: 3px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.b3d-preflight-list { margin: 6px 0 10px; padding-left: 18px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.b3d-preflight-list li { margin: 2px 0; }
.b3d-empty { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; padding: 22px 16px; text-align: center; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); }
.b3d-empty-title { color: var(--dsw-alias-label-primary); font-weight: 700; font-size: 14px; margin-bottom: 4px; }
.b3d-empty-sm { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 9px; padding: 12px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; background: var(--dsw-alias-bg-layer-2); }
.b3d-code { display: inline-block; margin-top: 8px; font-family: "Cascadia Mono", Consolas, monospace; font-size: 11.5px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); border-radius: 7px; padding: 5px 8px; overflow-wrap: anywhere; }
.b3d-img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 10px; }
.b3d-figure { margin: 0; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; }
.b3d-img-btn { display: block; width: 100%; padding: 0; border: 0; background: transparent; cursor: zoom-in; }
.b3d-img { display: block; width: 100%; height: 155px; object-fit: contain; background: var(--dsw-alias-bg-layer-2); }
.b3d-figcap { padding: 5px 8px 6px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.b3d-img-placeholder, .b3d-img-fallback { height: 155px; display: flex; align-items: center; justify-content: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; background: var(--dsw-alias-bg-layer-2); }
.b3d-artifacts { display: flex; flex-direction: column; gap: 7px; }
.b3d-artifact { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; padding: 7px 9px; }
.b3d-artifact-main { min-width: 0; flex: 1 1 220px; }
.b3d-artifact-name { font-size: 12px; font-weight: 650; }
.b3d-artifact-path { font-family: "Cascadia Mono", Consolas, monospace; font-size: 10.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.b3d-artifact-actions { display: flex; gap: 5px; flex-wrap: wrap; }
.b3d-kv { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 6px 12px; margin: 0; font-size: 12.5px; }
.b3d-kv dt { color: var(--dsw-alias-label-secondary); }
.b3d-kv dd { margin: 0; overflow-wrap: anywhere; }
.b3d-mono { font-family: "Cascadia Mono", Consolas, monospace; font-size: 11.5px; overflow-wrap: anywhere; }
.b3d-evidence { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; padding: 8px 10px; margin-bottom: 10px; }
.b3d-evidence-row { display: flex; align-items: flex-start; gap: 10px; padding: 2px 0; font-size: 12px; }
.b3d-evidence-label { flex: 0 0 88px; color: var(--dsw-alias-label-secondary); }
.b3d-evidence-row .b3d-mono { flex: 1 1 auto; min-width: 0; }
.b3d-event-list { display: flex; flex-direction: column; gap: 5px; }
.b3d-event { display: flex; gap: 8px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.b3d-event-time { flex: 0 0 auto; font-family: "Cascadia Mono", Consolas, monospace; font-size: 10.5px; }
.b3d-event-text { overflow-wrap: anywhere; }
.b3d-print-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.b3d-print-box { background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 11px; min-width: 0; }
.b3d-print-box-title { font-weight: 700; font-size: 12px; margin-bottom: 6px; }
    .b3d-print-row { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; padding: 2px 0; }
    .b3d-print-row span:first-child { color: var(--dsw-alias-label-secondary); }
    .b3d-print-row span:last-child { text-align: right; overflow-wrap: anywhere; }
    .b3d-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; margin-top: 10px; }
    .b3d-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); min-width: 0; }
  .b3d-input { width: 100%; box-sizing: border-box; background: var(--dsw-alias-bg-layer-2); color: inherit; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 7px 9px; font-size: 12px; font-family: inherit; }
  .b3d-input:focus { outline: none; border-color: var(--dsw-alias-border-l2, #888); }
  .b3d-select { width: auto; min-width: 190px; cursor: pointer; }
    .b3d-progress { height: 6px; background: var(--dsw-alias-bg-layer-2); border-radius: 999px; overflow: hidden; margin-top: 6px; }
    .b3d-progress-bar { height: 100%; background: var(--dsw-alias-brand-primary, #4f8cff); border-radius: 999px; transition: width .3s ease; }
    @media (max-width: 760px) { .b3d-form-grid { grid-template-columns: 1fr; } }
.b3d-footer { margin-top: 16px; padding-top: 11px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.b3d-spinner { display: inline-block; width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); animation: b3d-spin .8s linear infinite; vertical-align: -2px; }
@keyframes b3d-spin { to { transform: rotate(360deg); } }
.b3d-lightbox { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 26px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 88%, transparent); backdrop-filter: blur(4px); box-sizing: border-box; }
.b3d-lightbox-img { max-width: 92vw; max-height: 86vh; object-fit: contain; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
.b3d-lightbox-close { position: fixed; top: 18px; right: 20px; z-index: 2001; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 6px 11px; font: inherit; font-size: 12px; font-weight: 650; cursor: pointer; }
.b3d-nojob { color: var(--dsw-alias-label-secondary); }
.b3d-spin-row { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-secondary); padding: 12px 4px; }
.b3d-inline { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.b3d-muted { color: var(--dsw-alias-label-secondary); }
.b3d-strong { font-weight: 700; }
.b3d-mt8 { margin-top: 8px; }
.b3d-mt10 { margin-top: 10px; }
.b3d-mt12 { margin-top: 12px; }
.b3d-mb0 { margin-bottom: 0; }
@media (max-width: 980px) {
  .b3d-shell { padding: 16px 14px 22px; }
  .b3d-layout { grid-template-columns: 1fr; }
  .b3d-side { position: static; max-height: none; }
  .b3d-stepper { grid-template-columns: 1fr; }
  .b3d-header { flex-direction: column; }
  .b3d-head-actions { justify-content: flex-start; }
}
`

    const ARTIFACT_KEYS = {
      model: 'artifactModel',
      model_step: 'artifactModelStep',
      model_sldprt: 'artifactModelSldprt',
      project_3mf: 'artifactProject',
      print_package: 'artifactPackage',
      gcode: 'artifactGcode',
      settings: 'artifactSettings',
      slice_report: 'artifactReport',
      manifest: 'artifactManifest',
      review_report: 'artifactReviewReport',
    }
    const STATE_KEYS = {
      intake: 'stateIntake',
      modeling: 'stateModeling',
      model_review: 'stateModelReview',
      slice_ready: 'stateSliceReady',
      slicing: 'stateSlicing',
      slice_review: 'stateSliceReview',
      ready_to_print: 'stateReadyToPrint',
      printing_authorized: 'statePrintingAuthorized',
      printing: 'statePrinting',
      done: 'stateDone',
      failed: 'stateFailed',
      cancelled: 'stateCancelled',
    }
    const STATE_TONE = {
      intake: 'idle', modeling: 'warn', model_review: 'warn', slice_ready: 'info',
      slicing: 'warn', slice_review: 'warn', ready_to_print: 'warn',
      printing_authorized: 'info', printing: 'info', done: 'success', failed: 'error', cancelled: 'idle',
    }
    const MODE_KEYS = { ai: 'modeAi', solidworks: 'modeSolidworks', replica: 'modeReplica' }
    const GATE_KEYS = { G1: 'gateG1', G2: 'gateG2', G3: 'gateG3' }
    const GATE_CONFIRM_KEYS = { G1: 'reviewConfirmG1', G2: 'reviewConfirmG2', G3: 'reviewConfirmG3' }
    const GATE_APPROVE_KEYS = { G1: 'reviewApproveG1', G2: 'reviewApproveG2', G3: 'reviewApproveG3' }
    const GATE_DEFAULT_KEYS = { G1: 'reviewDefaultG1', G2: 'reviewDefaultG2', G3: 'reviewDefaultG3' }
    const REOPEN_CONFIRM_KEYS = { model: 'jobConfirmReopenModel', slice: 'jobConfirmReopenSlice', print: 'jobConfirmReopenPrint' }

    function cx(...parts) {
      return parts.filter(Boolean).join(' ')
    }

    function stateKey(state) {
      return STATE_KEYS[state] || 'stateIntake'
    }

    function stateTone(state) {
      return STATE_TONE[state] || 'idle'
    }

    function nextGateFor(state) {
      if (state === 'model_review') return 'G1'
      if (state === 'slice_review') return 'G2'
      if (state === 'ready_to_print') return 'G3'
      return null
    }

    function jobLabelOf(detail) {
      const job = detail?.job
      return job?.title || job?.job_id || ''
    }

    /** The file and SHA-256 an approval would bind (or that a later gate already bound). */
    function boundInfo(detail, gate) {
      const job = detail?.job || {}
      const print = detail?.slice?.print || {}
      const artifacts = detail?.artifacts || []
      if (gate === 'G1') {
        const model = detail?.model || artifacts.find((artifact) => artifact.key === 'model') || null
        return { file: model?.path || job.selected_model || null, sha: model?.sha256 || null }
      }
      if (gate === 'G2') {
        const artifact = artifacts.find((item) => item.key === 'print_package') || null
        const current = detail?.package || null
        return {
          file: current?.path || print.package || artifact?.path || 'print/job.gcode.3mf',
          sha: current?.sha256 || null,
        }
      }
      if (gate === 'G3') {
        const g2 = job.gates?.G2 || {}
        return { file: g2.file || print.package || 'print/job.gcode.3mf', sha: g2.sha256 || print.package_sha256 || null }
      }
      return { file: null, sha: null }
    }

    function undoInfoFor(detail, t) {
      if (!detail?.job) return null
      const state = detail.job.state
      const key = {
        slice_review: 'undoSlicing',
        slice_ready: 'undoG1',
        ready_to_print: 'undoG2',
        printing_authorized: 'undoG3',
        printing: 'undoPrinting',
        done: 'undoDone',
        failed: 'undoFailed',
        cancelled: 'undoCancel',
      }[state]
      if (!key) return null
      const action = t(key)
      return { action, confirm: t('undoConfirm', { job: jobLabelOf(detail), action }) }
    }

    function sourceBadgeFor(detail, t, swDirty = false) {
      const source = detail?.model_source
      if (swDirty) {
        return {
          tone: detail?.job?.gates?.G1?.status === 'approved' ? 'error' : 'warn',
          label: t('sourceBadgeUnsaved'),
        }
      }
      if (!source || source.status === 'clean' || source.status === 'untracked') {
        return source?.g1_stale ? { tone: 'error', label: t('sourceBadgeStale') } : null
      }
      if (source.g1_stale) return { tone: 'error', label: t('sourceBadgeStale') }
      const map = {
        sldprt_modified: ['warn', 'sourceBadgeModified'],
        stl_modified: ['warn', 'sourceBadgeStl'],
        both_modified: ['error', 'sourceBadgeBoth'],
        step_modified: ['warn', 'sourceBadgeStep'],
        source_missing: ['error', 'sourceBadgeMissing'],
        stl_missing: ['error', 'sourceBadgeMissing'],
      }[source.status]
      return map ? { tone: map[0], label: t(map[1]) } : null
    }

    function sourceNotice(detail, t, swDirty = false) {
      const source = detail?.model_source
      if (!source) return null
      const g1Approved = detail?.job?.gates?.G1?.status === 'approved'
      if (source.status === 'both_modified') {
        return { tone: 'error', text: t('sourceBothModified'), action: 'sync', label: t('sourceSyncFromSource') }
      }
      if (source.status === 'sldprt_modified') {
        return {
          tone: g1Approved ? 'error' : 'warn',
          text: g1Approved ? t('sourceSldprtApproved') : t('sourceSldprtPending'),
          action: 'sync',
          label: g1Approved ? t('sourceSyncReReview') : t('sourceSyncNow'),
        }
      }
      if (swDirty) {
        return {
          tone: g1Approved ? 'error' : 'warn',
          text: g1Approved ? t('sourceUnsavedApproved') : t('sourceUnsavedPending'),
          action: 'sync',
          label: g1Approved ? t('sourceSyncReReview') : t('sourceSyncNow'),
        }
      }
      if (source.g1_stale) {
        return { tone: 'error', text: t('sourceG1Stale'), action: 'reopen', label: t('sourceReReview') }
      }
      if (source.status === 'stl_modified') {
        if (g1Approved && source.stl_matches_g1 === false) {
          return { tone: 'error', text: t('sourceStlApprovedInvalid'), action: 'reopen', label: t('sourceReReview') }
        }
        return {
          tone: 'warn',
          text: g1Approved ? t('sourceStlApproved') : t('sourceStlPending'),
          action: null,
        }
      }
      if (source.status === 'step_modified') return { tone: 'warn', text: t('sourceStepModified'), action: null }
      if (source.status === 'source_missing') return { tone: 'warn', text: t('sourceSourceMissing'), action: null }
      if (source.status === 'stl_missing') return { tone: 'error', text: t('sourceStlMissing'), action: 'sync', label: t('sourceSyncNow') }
      return null
    }

    function packageNotice(detail, t) {
      const pkg = detail?.package
      if (!pkg || !pkg.exists || pkg.matches_report !== false) return null
      if (detail?.job?.state !== 'slice_review' || !detail?.slice) return null
      return { tone: 'warn', text: t('packageAdoptHint'), action: 'adopt', label: t('packageAdoptAction') }
    }

    function gateButtonTone(gate) {
      return gate === 'G3' ? 'warn' : 'primary'
    }

    function formatTime(value) {
      if (!value) return '—'
      try {
        const date = new Date(value)
        if (Number.isNaN(date.getTime())) return String(value)
        return date.toLocaleString()
      } catch {
        return String(value)
      }
    }

    function formatBytes(bytes) {
      if (typeof bytes !== 'number' || Number.isNaN(bytes)) return ''
      if (bytes < 1024) return `${bytes} B`
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    }

    function canOpenInSolidWorks(path) {
      const lower = String(path || '').toLowerCase()
      return lower.endsWith('.sldprt') || lower.endsWith('.sldasm')
    }

    function gcodeStateLabel(state, t) {
      const key = {
        IDLE: 'gcodeIdle',
        PREPARE: 'gcodePrepare',
        RUNNING: 'gcodeRunning',
        PAUSE: 'gcodePause',
        FINISH: 'gcodeFinish',
        FAILED: 'gcodeFailed',
        SLICING: 'gcodeSlicing',
      }[String(state || '').toUpperCase()]
      return key ? t(key) : (state || '—')
    }

    function gatewayNoteFor(gateway, t) {
      if (gateway?.available) return t('printGatewayReadyNote')
      if (gateway?.reason === 'mode_not_a') return t('printGatewayModeBNote')
      if (gateway?.reason === 'printer_not_configured') return t('printNotConfigured')
      return gateway?.note || t('printGatewayNote')
    }

    async function getJson(path) {
      const response = await fetch(`${API}${path}`, { credentials: 'same-origin', headers: { accept: 'application/json' }, cache: 'no-store' })
      let data = null
      try {
        data = await response.json()
      } catch {
        // keep data null
      }
      if (!response.ok || !data || data.ok === false) {
        const message = data && (data.error || data.message) ? (data.error || data.message) : `HTTP ${response.status}`
        throw new Error(message)
      }
      return data
    }

    async function postAction(payload) {
      const response = await fetch(`${API}/action`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
      })
      let data = null
      try {
        data = await response.json()
      } catch {
        // keep data null
      }
      if (!data) return { ok: false, message: `HTTP ${response.status}` }
      return data
    }

    function imageUrl(jobId, path) {
      return `${API}/image?job=${encodeURIComponent(jobId)}&path=${encodeURIComponent(path)}`
    }

    function Spinner() {
      return h('span', { className: 'b3d-spinner', 'aria-hidden': 'true' })
    }

    function Pill({ tone = 'idle', dot = false, children }) {
      return h('span', { className: `b3d-pill b3d-tone-${tone}` }, dot ? h('span', { className: 'b3d-dot' }) : null, children)
    }

    function Button({ children, onClick, tone = 'default', size, disabled, title, type = 'button' }) {
      return h('button', {
        type,
        className: cx('b3d-btn', tone && tone !== 'default' ? `b3d-btn-${tone}` : '', size === 'sm' ? 'b3d-btn-sm' : ''),
        onClick,
        disabled: Boolean(disabled),
        title,
      }, children)
    }

    function Card({ title, extra, children, className }) {
      return h('section', { className: cx('b3d-card', className) },
        (title || extra) ? h('div', { className: 'b3d-card-head' },
          title ? h('h3', { className: 'b3d-card-title' }, title) : null,
          extra ? h('div', { className: 'b3d-card-extra' }, extra) : null,
        ) : null,
        h('div', { className: 'b3d-card-body' }, children),
      )
    }

    function GatePill({ status, t }) {
      const approved = status === 'approved'
      return h(Pill, { tone: approved ? 'success' : 'idle' }, approved ? t('gateApproved') : t('gatePending'))
    }

    function RemoteImage({ jobId, path, label, onZoom, t, version = '' }) {
      const [url, setUrl] = useState(null)
      const [failed, setFailed] = useState(false)
      useEffect(() => {
        let alive = true
        let objectUrl = null
        setUrl(null)
        setFailed(false)
        ;(async () => {
          try {
            const response = await fetch(imageUrl(jobId, path), { credentials: 'same-origin', cache: 'no-store' })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const blob = await response.blob()
            if (!alive) return
            objectUrl = URL.createObjectURL(blob)
            setUrl(objectUrl)
          } catch {
            if (alive) setFailed(true)
          }
        })()
        return () => {
          alive = false
          if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
      }, [jobId, path, version])
      if (failed) return h('div', { className: 'b3d-img-fallback' }, t('jobImageFailed'))
      if (!url) return h('div', { className: 'b3d-img-placeholder' }, h(Spinner), h('span', null, t('loadingShort')))
      return h('button', {
        type: 'button',
        className: 'b3d-img-btn',
        onClick: () => { if (onZoom) onZoom(url) },
        title: label || path,
        'aria-label': label || path,
      }, h('img', { src: url, alt: label || path, className: 'b3d-img' }))
    }

    function ImageGrid({ jobId, items, onZoom, t, version = '' }) {
      if (!items || items.length === 0) return h('div', { className: 'b3d-empty-sm' }, t('jobNoImages'))
      return h('div', { className: 'b3d-img-grid' },
        items.map((item, index) => h('figure', { key: `${item.path}-${index}`, className: 'b3d-figure' },
          h(RemoteImage, { jobId, path: item.path, label: item.label, onZoom, t, version }),
          h('figcaption', { className: 'b3d-figcap', title: item.path }, item.label || item.path),
        )),
      )
    }

    function GateStepper({ job, t }) {
      return h('div', { className: 'b3d-stepper' },
        ['G1', 'G2', 'G3'].map((gate, index) => {
          const status = job?.gates?.[gate]?.status || 'pending'
          const approved = status === 'approved'
          const info = job?.gates?.[gate] || {}
          return h('div', { key: gate, className: 'b3d-step' },
            h('div', { className: cx('b3d-step-dot', approved && 'is-done'), 'aria-hidden': 'true' }, approved ? '✓' : String(index + 1)),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'b3d-step-title' }, t(GATE_KEYS[gate])),
              h('div', { className: 'b3d-step-sub' }, approved ? t('gateApprovedAt', { time: formatTime(info.approved_at) }) : t('gatePending')),
            ),
          )
        }),
      )
    }

    function PreflightBox({ checked, setChecked, t, gatewayReady = false }) {
      return h('div', { className: 'b3d-mt10' },
        h('div', { className: 'b3d-note' },
          h('div', { className: 'b3d-note-strong' }, t('reviewPreflight')),
          h('ul', { className: 'b3d-preflight-list' },
            h('li', null, t('reviewPreflightBed')),
            h('li', null, t('reviewPreflightMaterial')),
            h('li', null, t('reviewPreflightNozzle')),
            h('li', null, t('reviewPreflightGates')),
            gatewayReady ? h('li', null, t('reviewPreflightPrinter')) : null,
          ),
          h('label', { className: 'b3d-check' },
            h('input', { type: 'checkbox', checked, onChange: (event) => setChecked(event.target.checked) }),
            h('span', null, t('reviewPreflightCheck')),
          ),
        ),
      )
    }

    function GateEvidence({ detail, gate, t, override = null }) {
      const info = override ? { file: override.file, sha: override.sha } : boundInfo(detail, gate)
      return h('div', { className: 'b3d-evidence' },
        h('div', { className: 'b3d-evidence-row' },
          h('span', { className: 'b3d-evidence-label' }, t('reviewBoundFile')),
          h('span', { className: 'b3d-mono' }, info.file || '—'),
        ),
        h('div', { className: 'b3d-evidence-row' },
          h('span', { className: 'b3d-evidence-label' }, t('reviewBoundSha')),
          h('span', { className: 'b3d-mono' }, info.sha || '—'),
        ),
        h('div', { className: 'b3d-muted', style: { fontSize: 11.5, marginTop: 4 } }, t(override?.noteKey || `reviewBoundNote${gate}`)),
      )
    }

    function ApprovedGates({ job, t }) {
      const rows = ['G1', 'G2', 'G3']
        .map((gate) => ({ gate, info: job?.gates?.[gate] || {} }))
        .filter(({ info }) => info.status === 'approved')
      if (rows.length === 0) return null
      return h('div', { className: 'b3d-evidence', style: { marginTop: 8 } },
        rows.map(({ gate, info }) => h('div', { key: gate, className: 'b3d-evidence-row' },
          h('span', { className: 'b3d-evidence-label' }, `${t(GATE_KEYS[gate])} · ${t('gateApproved')}`),
          h('span', { className: 'b3d-mono' }, `${info.file || '—'}${info.sha256 ? ' · ' + info.sha256 : ''}`),
        )),
      )
    }

    function NextStepCard({ detail, gate, t, onTab }) {
      const job = detail.job
      const info = boundInfo(detail, gate)
      const print = detail.slice?.print || {}
      const packageInfo = detail.package || null
      const reportedSha = print.package_sha256 || null
      const packageBlocked = gate === 'G2' && Boolean(!packageInfo?.exists || !packageInfo?.sha256 || (reportedSha && packageInfo.sha256 !== reportedSha))
      return h(Card, {
        title: t('reviewWaiting', { gate: t(GATE_KEYS[gate]) }),
        extra: h(GatePill, { status: 'pending', t }),
        className: 'b3d-approve',
      },
      h('p', { className: 'b3d-muted', style: { marginTop: 0 } }, t(gate === 'G2' ? 'reviewNextHintG2' : 'reviewNextHintG3')),
      packageBlocked ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 0 } }, t('slicePackageChanged')) : null,
      gate === 'G2' ? h('div', { className: 'b3d-summary', style: { marginTop: 0 } },
        h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceTime')), h('div', { className: 'b3d-stat-value' }, print.prediction_min != null ? `${print.prediction_min} min` : '—')),
        h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceFilament')), h('div', { className: 'b3d-stat-value' }, print.filament_g != null ? `${print.filament_g} g` : '—')),
        h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('reviewBoundSha')), h('div', { className: 'b3d-stat-sub', style: { marginTop: 0 } }, h('span', { className: 'b3d-mono' }, info.sha || '—'))),
      ) : h('div', { className: 'b3d-evidence' },
        h('div', { className: 'b3d-evidence-row' },
          h('span', { className: 'b3d-evidence-label' }, t('reviewBoundFile')),
          h('span', { className: 'b3d-mono' }, info.file || '—'),
        ),
        h('div', { className: 'b3d-evidence-row' },
          h('span', { className: 'b3d-evidence-label' }, t('reviewBoundSha')),
          h('span', { className: 'b3d-mono' }, info.sha || '—'),
        ),
      ),
      h('div', { className: 'b3d-toolbar b3d-mt10' },
        h(Button, { tone: 'primary', onClick: () => onTab(gate === 'G2' ? 'slice' : 'print') }, t(gate === 'G2' ? 'reviewGoSlice' : 'reviewGoPrint')),
      ),
      )
    }

    function JobIdentity({ job, t, extra }) {
      return h(Card, null,
        h('div', { className: 'b3d-job-head' },
          h('div', { style: { minWidth: 0 } },
            h('h2', { className: 'b3d-job-head-title' }, job.title || job.job_id),
            h('div', { className: 'b3d-job-head-meta' },
              h(Pill, { tone: stateTone(job.state), dot: true }, t(stateKey(job.state))),
              h(Pill, { tone: 'idle' }, t(MODE_KEYS[job.mode] || 'modeAi')),
              h('span', { className: 'b3d-mono', title: job.job_id }, job.job_id),
              h('span', null, t('jobUpdated', { time: formatTime(job.updated_at) })),
            ),
          ),
          extra ? h('div', { className: 'b3d-toolbar b3d-toolbar-end' }, extra) : null,
        ),
      )
    }

    function GateAction({ detail, gate, t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges = null, mode = 'approve', setMode = null, blocked = false, solidworksFile = null, onOpenSolidWorks = null, gatewayReady = false }) {
      const busyKey = `approve:${gate}`
      const changesBusyKey = `request-changes:${gate}`
      const latestFeedback = detail.job?.review_feedback
      const info = boundInfo(detail, gate)
      const source = gate === 'G1' ? detail.model_source : null
      const sourceModified = source?.status === 'sldprt_modified'
      const bothModified = source?.status === 'both_modified'
      const stlMissing = source?.status === 'stl_missing'
      const sourceMissing = source?.status === 'source_missing'
      const evidenceOverride = sourceModified
        ? { file: source.sldprt?.path, sha: source.sldprt?.sha256, noteKey: 'reviewBoundNoteG1Source' }
        : null
      const evidenceMissing = sourceModified ? !(source.sldprt?.exists && source.sldprt?.sha256) : (!info.file || !info.sha)
      const disabled = Boolean(busy) || Boolean(blocked) || evidenceMissing || bothModified || stlMissing
      return h(Card, {
        title: t('reviewWaiting', { gate: t(GATE_KEYS[gate]) }),
        extra: h(GatePill, { status: 'pending', t }),
        className: 'b3d-approve',
      },
      solidworksFile && onOpenSolidWorks ? h('div', { className: 'b3d-toolbar', style: { marginBottom: 10 } },
        h(Button, { tone: 'primary', onClick: () => onOpenSolidWorks(solidworksFile), disabled: Boolean(busy) }, t('jobOpenSolidWorks')),
        h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('jobOpenSolidWorksHint')),
      ) : null,
      h(GateEvidence, { detail, gate, t, override: evidenceOverride }),
      bothModified ? h('div', { className: 'b3d-banner b3d-banner-error', style: { marginTop: 0 } }, t('sourceBothModified')) : null,
      stlMissing ? h('div', { className: 'b3d-banner b3d-banner-error', style: { marginTop: 0 } }, t('sourceStlMissing')) : null,
      evidenceMissing ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 0 } }, t('evidenceUnavailable')) : null,
      gate === 'G3' ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 0 } }, t(gatewayReady ? 'reviewG3WarningAuto' : 'reviewG3Warning')) : null,
      gate === 'G1' ? h('p', { className: 'b3d-muted b3d-mb0' }, t('reviewG1Hint')) : null,
      gate === 'G1' && solidworksFile && !sourceMissing ? h('p', { className: 'b3d-muted b3d-mb0' }, t('reviewG1SourceHint')) : null,
      gate === 'G2' ? h('p', { className: 'b3d-muted b3d-mb0' }, t('reviewG2Hint')) : null,
      gate === 'G3' ? h(PreflightBox, { checked: preflightChecked, setChecked: setPreflightChecked, t, gatewayReady }) : null,
      latestFeedback && latestFeedback.gate === gate ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 10, marginBottom: 0 } },
        h('span', { className: 'b3d-strong' }, t('reviewLatestFeedback')),
        ' ',
        h('span', null, latestFeedback.note),
      ) : null,
      h('div', { className: 'b3d-toolbar', style: { marginTop: 12 } },
        h(Button, { size: 'sm', tone: mode === 'approve' ? 'primary' : 'default', onClick: () => setMode && setMode('approve'), disabled: Boolean(busy) }, t('reviewModeApprove')),
        h(Button, { size: 'sm', tone: mode === 'changes' ? 'warn' : 'default', onClick: () => setMode && setMode('changes'), disabled: Boolean(busy) }, t('reviewModeChanges')),
      ),
      h('label', { className: 'b3d-mt10', style: { display: 'block' } },
        h('div', { className: 'b3d-muted', style: { fontSize: 11.5, marginBottom: 4 } }, t(mode === 'changes' ? 'reviewChangesLabel' : 'reviewNoteOptional')),
        h('textarea', {
          className: 'b3d-textarea',
          value: note,
          onChange: (event) => setNote(event.target.value),
          placeholder: t(mode === 'changes' ? 'reviewChangesPlaceholder' : 'reviewNotePlaceholderOptional'),
          maxLength: 1000,
          rows: 3,
        }),
      ),
      mode === 'changes'
        ? h('div', { className: 'b3d-toolbar b3d-mt10' },
            h(Button, { tone: 'warn', onClick: () => onRequestChanges && onRequestChanges(gate), disabled: Boolean(busy) }, busy === changesBusyKey ? h(Spinner) : null, t('reviewSubmitChanges')),
            h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('reviewChangesNotApproved')),
          )
        : h('div', { className: 'b3d-toolbar b3d-mt10' },
            h(Button, { tone: gateButtonTone(gate), onClick: () => onApprove(gate), disabled }, busy === busyKey ? h(Spinner) : null, t(GATE_APPROVE_KEYS[gate])),
            h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('gatePending')),
          ),
      )
    }

    function MaterialPicker({ detail, t, busy, onSetMaterial, disabled = false }) {
      const options = detail?.material_options || []
      const current = detail?.material?.id || ''
      if (!options.length) return null
      return h('div', { className: 'b3d-toolbar', style: { marginTop: 8, marginBottom: 8, alignItems: 'center' } },
        h('span', { className: 'b3d-strong', style: { fontSize: 12.5 } }, t('sliceMaterialLabel')),
        h('select', {
          className: 'b3d-input b3d-select',
          value: current,
          disabled: Boolean(busy) || disabled,
          'aria-label': t('sliceMaterialLabel'),
          onChange: (event) => {
            const value = event.target.value
            if (value && value !== current && onSetMaterial) onSetMaterial(value)
          },
        }, options.map((option) => h('option', { key: option.id, value: option.id },
          option.preset && option.preset !== option.label ? `${option.label} · ${option.preset}` : option.label,
        ))),
        h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('sliceMaterialHint')),
      )
    }

    function ContextHint({ detail, job, t, busy, onOpenBambu, onSlice, onSetMaterial }) {
      const state = job.state
      const hintKey = {
        intake: 'hintIntake', modeling: 'hintModeling', slice_ready: 'hintSliceReady', slicing: 'hintSlicing',
        printing_authorized: 'hintPrintingAuthorized', printing: 'hintPrinting', done: 'hintDone',
        failed: 'hintFailed', cancelled: 'hintCancelled',
      }[state] || 'hintIntake'
      const showOpen = state === 'printing_authorized' || state === 'printing'
      const showSlice = state === 'slice_ready'
      return h(Card, { title: t('statusTitle'), className: 'b3d-approve' },
        h('div', { className: 'b3d-hint' },
          h('span', { className: 'b3d-hint-strong' }, t(hintKey)),
        ),
        showSlice ? h('div', { className: 'b3d-mt10' },
          h(MaterialPicker, { detail, t, busy, onSetMaterial }),
          h('div', { className: 'b3d-toolbar' },
            h(Button, { tone: 'primary', onClick: onSlice, disabled: Boolean(busy) }, busy === 'slice' ? h(Spinner) : null, busy === 'slice' ? t('sliceRunning') : t('sliceRun')),
            h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('slicePrepMaterialHint')),
          ),
        ) : null,
        showOpen ? h('div', { className: 'b3d-toolbar b3d-mt10' },
          h(Button, { tone: 'primary', onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')),
        ) : null,
      )
    }

    function MoreActions({ detail, t, busy, onReopen, onState }) {
      const job = detail.job
      const state = job.state
      const gates = job.gates || {}
      if (['done', 'failed', 'cancelled', 'slicing'].includes(state)) return null
      const buttons = []
      if (gates.G1?.status === 'approved' && ['slice_ready', 'slice_review', 'ready_to_print', 'printing_authorized'].includes(state)) {
        buttons.push({ key: 'reopen-model', label: t('jobReopenModel'), onClick: () => onReopen('model'), tone: 'default' })
      }
      const canReopenSlice = state === 'slice_review' || (gates.G2?.status === 'approved' && ['ready_to_print', 'printing_authorized'].includes(state))
      if (gates.G1?.status === 'approved' && canReopenSlice) {
        buttons.push({ key: 'reopen-slice', label: t('jobReopenSlice'), onClick: () => onReopen('slice'), tone: 'default' })
      }
      if (gates.G3?.status === 'approved' && state === 'printing_authorized') {
        buttons.push({ key: 'reopen-print', label: t('jobReopenPrint'), onClick: () => onReopen('print'), tone: 'default' })
      }
      if (!['done', 'failed', 'cancelled', 'slicing'].includes(state)) {
        buttons.push({ key: 'cancel', label: t('jobCancel'), onClick: () => onState('cancelled'), tone: 'danger' })
      }
      if (buttons.length === 0) return null
      return h(Card, { title: t('jobMore'), extra: null },
        h('div', { className: 'b3d-toolbar' },
          buttons.map((button) => h(Button, { key: button.key, tone: button.tone, onClick: button.onClick, disabled: Boolean(busy) }, button.label)),
        ),
      )
    }

    function ArtifactList({ detail, t, busy, onOpenBambu, onOpenSolidWorks, onCopy }) {
      const artifacts = detail.artifacts || []
      if (artifacts.length === 0) return h('div', { className: 'b3d-empty-sm' }, t('jobNoArtifacts'))
      return h('div', { className: 'b3d-artifacts' },
        artifacts.map((artifact) => h('div', { key: `${artifact.key}:${artifact.path}`, className: 'b3d-artifact' },
          h('div', { className: 'b3d-artifact-main' },
            h('div', { className: 'b3d-artifact-name' }, t(ARTIFACT_KEYS[artifact.key] || 'artifactUnknown'), artifact.bytes != null ? h('span', { className: 'b3d-muted', style: { fontWeight: 400, marginLeft: 6 } }, formatBytes(artifact.bytes)) : null),
            h('div', { className: 'b3d-artifact-path', title: artifact.absPath }, artifact.path),
          ),
          h('div', { className: 'b3d-artifact-actions' },
            canOpenInSolidWorks(artifact.path) && onOpenSolidWorks ? h(Button, { size: 'sm', tone: 'primary', onClick: () => onOpenSolidWorks(artifact.path), disabled: Boolean(busy) }, t('jobOpenSolidWorks')) : null,
            artifact.openable ? h(Button, { size: 'sm', tone: 'primary', onClick: () => onOpenBambu(artifact.path), disabled: Boolean(busy) }, t('jobOpenBambu')) : null,
            h(Button, { size: 'sm', tone: 'ghost', onClick: () => onCopy(artifact.absPath), disabled: false }, t('jobCopyPath')),
          ),
        )),
      )
    }

    function EventList({ job, t }) {
      const events = (job.events || []).slice(-4).reverse()
      if (events.length === 0) return null
      return h(Card, { title: t('jobEvents') },
        h('div', { className: 'b3d-event-list' },
          events.map((event, index) => h('div', { key: `${event.at}-${index}`, className: 'b3d-event' },
            h('span', { className: 'b3d-event-time' }, formatTime(event.at)),
            h('span', { className: 'b3d-event-text' }, `${event.type}: ${event.detail}`),
          )),
        ),
      )
    }

    function ReviewTab({ detail, nextGate, t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, reviewMode, setReviewMode, onReopen, onState, onSlice, onSetMaterial, onOpenBambu, onOpenSolidWorks, onOpenFolder, swDirty = false, onCopy, onZoom, onTab }) {
      const job = detail.job
      const brief = job.brief || {}
      const reviewImages = detail.images?.review || []
      const inputImages = detail.images?.inputs || []
      const packageArtifact = (detail.artifacts || []).find((artifact) => artifact.key === 'print_package')
      const sldprtArtifact = (detail.artifacts || []).find((artifact) => artifact.key === 'model_sldprt')
      const sourceBadge = sourceBadgeFor(detail, t, swDirty)
      const briefParts = []
      if (brief.notes) briefParts.push(brief.notes)
      if (brief.target_size) briefParts.push(t('briefSize', { value: brief.target_size }))
      if (brief.material) briefParts.push(t('briefMaterial', { value: brief.material }))
      if (brief.color) briefParts.push(t('briefColor', { value: brief.color }))
      return h('div', null,
        h(Card, null,
          h('div', { className: 'b3d-job-head' },
            h('div', { style: { minWidth: 0 } },
              h('h2', { className: 'b3d-job-head-title' }, job.title || job.job_id),
              h('div', { className: 'b3d-job-head-meta' },
                h(Pill, { tone: stateTone(job.state), dot: true }, t(stateKey(job.state))),
                h(Pill, { tone: 'idle' }, t(MODE_KEYS[job.mode] || 'modeAi')),
                sourceBadge ? h(Pill, { tone: sourceBadge.tone }, sourceBadge.label) : null,
                h('span', { className: 'b3d-mono', title: job.job_id }, job.job_id),
                h('span', null, t('jobUpdated', { time: formatTime(job.updated_at) })),
              ),
            ),
            h('div', { className: 'b3d-toolbar b3d-toolbar-end' },
              packageArtifact ? h(Button, { onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')) : null,
            ),
          ),
          h(GateStepper, { job, t }),
          h(ApprovedGates, { job, t }),
          h('div', { className: 'b3d-mt12' },
            h('div', { className: 'b3d-stat-label' }, t('jobBrief')),
            h('div', { style: { marginTop: 3, overflowWrap: 'anywhere' } }, briefParts.length ? briefParts.join(' · ') : t('jobNoBrief')),
          ),
        ),
        h(Card, {
          title: t('jobImages'),
          extra: h('div', { className: 'b3d-inline' },
            h('span', { className: 'b3d-muted', style: { fontSize: 11 } }, t('reviewImagesHint')),
            sldprtArtifact ? h(Button, { size: 'sm', tone: 'primary', onClick: () => onOpenSolidWorks(sldprtArtifact.path), disabled: Boolean(busy) }, t('jobOpenSolidWorks')) : null,
          ),
        },
          reviewImages.length > 0 ? h('div', null,
            h('div', { className: 'b3d-stat-label', style: { marginBottom: 6 } }, t('jobReviewImages')),
            h(ImageGrid, { jobId: job.job_id, items: reviewImages, onZoom, t, version: job.updated_at }),
          ) : null,
          inputImages.length > 0 ? h('div', { className: reviewImages.length > 0 ? 'b3d-mt12' : '' },
            h('div', { className: 'b3d-stat-label', style: { marginBottom: 6 } }, t('jobInputImages')),
            h(ImageGrid, { jobId: job.job_id, items: inputImages, onZoom, t, version: job.updated_at }),
          ) : null,
          reviewImages.length === 0 && inputImages.length === 0 ? h('div', { className: 'b3d-empty-sm' }, t('jobNoImages')) : null,
        ),
        nextGate === 'G1' ? h(GateAction, { detail, gate: 'G1', t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, mode: reviewMode, setMode: setReviewMode, solidworksFile: sldprtArtifact?.path || null, onOpenSolidWorks })
          : (nextGate === 'G2' || nextGate === 'G3') ? h(NextStepCard, { detail, gate: nextGate, t, onTab })
            : h(ContextHint, { detail, job, t, busy, onOpenBambu, onSlice, onSetMaterial }),
        h(Card, {
          title: t('jobArtifacts'),
          extra: onOpenFolder ? h(Button, { size: 'sm', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
        },
          h('div', { className: 'b3d-muted', style: { marginBottom: 8, fontSize: 11.5 } }, t('jobArtifactsHint')),
          h(ArtifactList, { detail, t, busy, onOpenBambu, onOpenSolidWorks, onCopy }),
        ),
        h(MoreActions, { detail, t, busy, onReopen, onState }),
        h(EventList, { job, t }),
      )
    }

    function SliceTab({ detail, nextGate, t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, reviewMode, setReviewMode, onSlice, onSetMaterial, onOpenBambu, onOpenSolidWorks, onOpenFolder, onCopy, onZoom, onTab }) {
      const job = detail.job
      const report = detail.slice
      const state = job.state
      if (state === 'slice_ready') {
        return h('div', null,
          h(JobIdentity, { job, t, extra: [
            h(Button, { key: 'back', tone: 'ghost', onClick: () => onTab('review') }, t('backToReview')),
            onOpenFolder ? h(Button, { key: 'folder', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
          ] }),
          report ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginBottom: 14 } }, t('slicePrepStale')) : null,
          h(Card, { title: t('slicePrepTitle') },
            h('div', { className: 'b3d-muted', style: { marginBottom: 4, fontSize: 12.5 } }, t('slicePrepMaterialHint')),
            h(MaterialPicker, { detail, t, busy, onSetMaterial }),
            h('div', { className: 'b3d-toolbar', style: { marginTop: 8 } },
              h(Button, { tone: 'primary', onClick: onSlice, disabled: Boolean(busy) }, busy === 'slice' ? h(Spinner) : null, busy === 'slice' ? t('sliceRunning') : t('sliceRun')),
              h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('hintSliceReady')),
            ),
          ),
          h(Card, {
            title: t('jobArtifacts'),
            extra: onOpenFolder ? h(Button, { size: 'sm', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
          },
            h('div', { className: 'b3d-muted', style: { marginBottom: 8, fontSize: 11.5 } }, t('jobArtifactsHint')),
            h(ArtifactList, { detail, t, busy, onOpenBambu, onOpenSolidWorks, onCopy }),
          ),
        )
      }
      if (!report || ['intake', 'modeling', 'model_review', 'slicing'].includes(state)) {
        const canSlice = job.state === 'slice_ready'
        const waitingModel = job.state === 'model_review' || job.state === 'intake' || job.state === 'modeling'
        return h('div', null,
          h(JobIdentity, { job, t, extra: [
            h(Button, { key: 'back', tone: 'ghost', onClick: () => onTab('review') }, t('backToReview')),
            onOpenFolder ? h(Button, { key: 'folder', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
          ] }),
          h(Card, { title: t('tabsSlice') },
            h('div', { className: 'b3d-empty' },
              h('div', { className: 'b3d-empty-title' }, t('sliceEmpty')),
              waitingModel ? h('div', { className: 'b3d-muted b3d-mt8' }, job.state === 'model_review' ? t('reviewWaiting', { gate: t('gateG1') }) : t('hintModeling')) : null,
              job.state === 'slicing' ? h('div', { className: 'b3d-muted b3d-mt8' }, t('hintSlicing')) : null,
              canSlice ? h('div', { className: 'b3d-toolbar', style: { justifyContent: 'center', marginTop: 10 } },
                h(Button, { tone: 'primary', onClick: onSlice, disabled: Boolean(busy) }, busy === 'slice' ? h(Spinner) : null, busy === 'slice' ? t('sliceRunning') : t('sliceRun')),
              ) : null,
            ),
          ),
        )
      }
      const print = report.print || {}
      const presets = report.presets || {}
      const preview = detail.images?.preview
      const packageArtifact = (detail.artifacts || []).find((artifact) => artifact.key === 'print_package')
      const sldprtArtifact = (detail.artifacts || []).find((artifact) => artifact.key === 'model_sldprt')
      const packageInfo = detail.package || null
      const currentPackageSha = packageInfo?.sha256 || print.package_sha256 || null
      const packageMismatch = Boolean(packageInfo && print.package_sha256 && packageInfo.sha256 && packageInfo.sha256 !== print.package_sha256)
      const packageBlocked = Boolean(!packageInfo?.exists || !currentPackageSha || packageMismatch)
      return h('div', null,
        h(JobIdentity, { job, t, extra: [
          h(Button, { key: 'back', tone: 'ghost', onClick: () => onTab('review') }, t('backToReview')),
          onOpenFolder ? h(Button, { key: 'folder', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
        ] }),
        packageBlocked ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginBottom: 14 } }, t('slicePackageChanged')) : null,
        h(Card, { title: t('sliceMaterialLabel') },
          h(MaterialPicker, { detail, t, busy, onSetMaterial, disabled: ['printing', 'done', 'failed', 'cancelled'].includes(state) }),
          report.adopted_package ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 8, marginBottom: 0 } }, t('packageAdoptedNote')) : null,
        ),
        h(Card, { title: t('tabsSlice'), extra: report.generated_at ? t('sliceGenerated', { time: formatTime(report.generated_at) }) : null },
          h('div', { className: 'b3d-summary' },
            h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceTime')), h('div', { className: 'b3d-stat-value' }, print.prediction_min != null ? `${print.prediction_min} min` : '—'), h('div', { className: 'b3d-stat-sub' }, print.prediction_s != null ? `${print.prediction_s} s` : '')),
            h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceFilament')), h('div', { className: 'b3d-stat-value' }, print.filament_g != null ? `${print.filament_g} g` : '—'), h('div', { className: 'b3d-stat-sub' }, (presets.filaments || []).join(', '))),
            h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceWarnings')), h('div', { className: 'b3d-stat-value', style: { fontSize: 13 } }, print.warnings ? print.warnings : t('sliceNone'))),
            h('div', { className: 'b3d-stat' }, h('div', { className: 'b3d-stat-label' }, t('sliceMaterial')), h('div', { className: 'b3d-stat-value', style: { fontSize: 13 } }, (presets.filaments || []).join(', ') || '—'), h('div', { className: 'b3d-stat-sub' }, presets.bed_type || '—')),
          ),
          h('div', { className: 'b3d-mt12' },
            h('div', { className: 'b3d-stat-label' }, t('sliceProcess')),
            h('div', { className: 'b3d-mt8' }, h('div', { className: 'b3d-mono' }, `${presets.process || '—'} · ${presets.machine || '—'} · ${presets.bed_type || '—'}`)),
            h('div', { className: 'b3d-stat-label', style: { marginTop: 10 } }, t('slicePackageHash')),
            h('div', { className: 'b3d-mono b3d-mt8' }, currentPackageSha || '—'),
          ),
        ),
        h(Card, { title: t('slicePreview') },
          preview ? h('div', { style: { maxWidth: 430 } }, h(RemoteImage, { jobId: job.job_id, path: preview.path, label: preview.label, onZoom, t, version: job.updated_at })) : h('div', { className: 'b3d-empty-sm' }, t('sliceNoPreview')),
        ),
        nextGate === 'G2' ? h(GateAction, { detail, gate: 'G2', t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, mode: reviewMode, setMode: setReviewMode, blocked: packageBlocked, solidworksFile: sldprtArtifact?.path || null, onOpenSolidWorks })
          : ['ready_to_print', 'printing_authorized'].includes(job.state)
            ? h('div', { className: 'b3d-banner b3d-banner-success', style: { marginBottom: 14 } }, t('sliceApproved'))
            : null,
        h(Card, {
          title: t('jobArtifacts'),
          extra: onOpenFolder ? h(Button, { size: 'sm', tone: 'ghost', onClick: onOpenFolder, disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
        },
          h('div', { className: 'b3d-muted', style: { marginBottom: 8, fontSize: 11.5 } }, t('jobArtifactsHint')),
          h(ArtifactList, { detail, t, busy, onOpenBambu, onOpenSolidWorks, onCopy }),
        ),
        h(Card, { title: t('tabsPrint') },
          h('div', { className: 'b3d-toolbar' },
            h(Button, { tone: 'primary', onClick: () => onTab('print') }, t('sliceGoPrint')),
            h(Button, { onClick: () => onOpenBambu('slice/project/project.3mf'), disabled: Boolean(busy) }, t('sliceOpenProject')),
            packageArtifact ? h(Button, { onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')) : null,
          ),
        ),
      )
    }

    function PrintRow({ label, value }) {
      return h('div', { className: 'b3d-print-row' }, h('span', null, label), h('span', null, value))
    }

    function PrintTab({ detail, nextGate, t, printer, printerError, onRefreshPrinter, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, reviewMode, setReviewMode, onState, onOpenBambu, onOpenFolder, onCopy, onTab, gatewayReady, printerTest, onSavePrinter, onTestPrinter, onImportPrinter, onSendPrint, onPrintControl, onPrintStatus }) {
      const job = detail?.job
      const p = printer?.printer
      const gw = printer?.gateway
      const tools = printer?.tools
      const cloud = printer?.cloud
      const ps = detail?.print_status || null
      const liveState = String(ps?.gcode_state || '').toUpperCase()
      const paused = liveState === 'PAUSE'
      const progress = Math.max(0, Math.min(100, Number(ps?.mc_percent) || 0))
      const [form, setForm] = useState({ ip: '', serial: '', access_code: '', mode: 'A' })
      useEffect(() => {
        setForm((prev) => ({
          ...prev,
          ip: prev.ip || p?.ip || '',
          mode: gw?.mode === 'B' ? 'B' : (gw?.mode === 'A' ? 'A' : prev.mode || 'A'),
        }))
      }, [p?.ip, gw?.mode])
      const gatewayNote = gatewayNoteFor(gw, t)
      const packageArtifact = (detail?.artifacts || []).find((artifact) => artifact.key === 'print_package')
      const earlier = job && ['intake', 'modeling', 'model_review', 'slice_ready', 'slicing', 'slice_review'].includes(job.state)
      const g2Info = job?.gates?.G2 || {}
      const g3Blocked = Boolean(
        g2Info.status === 'approved' &&
        (!detail?.package?.exists || !detail?.package?.sha256 || (g2Info.sha256 && detail.package.sha256 !== g2Info.sha256)),
      )
      const setField = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))
      const savePrinter = async () => {
        const ok = await onSavePrinter(form)
        if (ok) setForm((prev) => ({ ...prev, serial: '', access_code: '' }))
      }
      const liveCard = ps ? h(Card, {
        title: t('printLiveTitle'),
        extra: ps.updated_at ? t('printLiveUpdated', { time: formatTime(ps.updated_at) }) : null,
      },
        ps.error ? h('div', { className: 'b3d-banner b3d-banner-error', style: { marginTop: 0, marginBottom: 10 } }, ps.error) : null,
        ps.stage === 'send_failed' && !ps.error ? h('div', { className: 'b3d-banner b3d-banner-error', style: { marginTop: 0, marginBottom: 10 } }, t('printAutoSendFailed')) : null,
        h('div', { className: 'b3d-summary' },
          h('div', { className: 'b3d-stat' },
            h('div', { className: 'b3d-stat-label' }, t('printLiveState')),
            h('div', { className: 'b3d-stat-value', style: { fontSize: 15 } }, gcodeStateLabel(ps.gcode_state, t)),
          ),
          h('div', { className: 'b3d-stat' },
            h('div', { className: 'b3d-stat-label' }, t('printLiveProgress')),
            h('div', { className: 'b3d-stat-value' }, `${progress}%`),
            h('div', { className: 'b3d-progress' }, h('div', { className: 'b3d-progress-bar', style: { width: `${progress}%` } })),
          ),
          h('div', { className: 'b3d-stat' },
            h('div', { className: 'b3d-stat-label' }, t('printLiveLayer')),
            h('div', { className: 'b3d-stat-value', style: { fontSize: 13 } }, `${ps.layer_num ?? '—'} / ${ps.total_layer_num ?? '—'}`),
          ),
          h('div', { className: 'b3d-stat' },
            h('div', { className: 'b3d-stat-label' }, t('printLiveRemaining')),
            h('div', { className: 'b3d-stat-value', style: { fontSize: 13 } }, ps.mc_remaining_time != null ? `${ps.mc_remaining_time} min` : '—'),
          ),
        ),
        h('div', { className: 'b3d-mt10' },
          h(PrintRow, { label: t('printLiveTemps'), value: `${ps.nozzle_temper ?? '—'}°C → ${ps.nozzle_target_temper ?? '—'}°C / ${ps.bed_temper ?? '—'}°C → ${ps.bed_target_temper ?? '—'}°C` }),
          ps.matches_job != null ? h(PrintRow, { label: t('printLiveMatch'), value: ps.matches_job ? t('printLiveYes') : t('printLiveNo') }) : null,
          ps.filename ? h(PrintRow, { label: t('printPackage'), value: ps.filename }) : null,
        ),
        h('div', { className: 'b3d-toolbar b3d-mt10' },
          h(Button, { onClick: onPrintStatus, disabled: Boolean(busy) }, t('printRefreshStatus')),
        ),
      ) : null
      return h('div', null,
        h(Card, { title: t('printPrinter'), extra: printer?.updated_at ? t('printLastUpdated', { time: formatTime(printer.updated_at) }) : null },
          !printer && printerError ? h('div', { className: 'b3d-empty' },
            h('div', { className: 'b3d-empty-title' }, t('printPrinter')),
            h('div', null, t('errorLoad', { message: printerError })),
            h('div', { className: 'b3d-toolbar', style: { justifyContent: 'center', marginTop: 10 } },
              h(Button, { onClick: onRefreshPrinter, disabled: Boolean(busy) }, t('retry')),
            ),
          ) : !printer ? h('div', { className: 'b3d-spin-row' }, h(Spinner), h('span', null, t('loading'))) : h('div', null,
            printerError ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 0, marginBottom: 10 } }, t('errorLoad', { message: printerError })) : null,
            h('div', { className: 'b3d-print-grid' },
              h('div', { className: 'b3d-print-box' },
                h('div', { className: 'b3d-print-box-title' }, t('printPrinter')),
                h(PrintRow, { label: t('printModel'), value: p?.model || '—' }),
                h(PrintRow, { label: t('printMode'), value: p?.mode === 'A' ? t('printModeA') : p?.mode === 'B' ? t('printModeB') : t('printModeUnset') }),
                h(PrintRow, { label: t('printIp'), value: p?.ip || t('printUnset') }),
                h(PrintRow, { label: t('printSerial'), value: p?.serial_configured ? t('printSet') : t('printUnset') }),
                h(PrintRow, { label: t('printAccess'), value: p?.access_code_configured ? t('printSet') : t('printUnset') }),
              ),
              h('div', { className: 'b3d-print-box' },
                h('div', { className: 'b3d-print-box-title' }, t('printReachable')),
                p?.reachable ? h('div', null,
                  h(PrintRow, { label: t('printMqtt'), value: p.reachable.mqtt_8883 ? t('printReachableYes') : t('printReachableNo') }),
                  h(PrintRow, { label: t('printFtps'), value: p.reachable.ftps_990 ? t('printReachableYes') : t('printReachableNo') }),
                ) : h('div', { className: 'b3d-muted' }, t('printNotConfigured')),
              ),
              h('div', { className: 'b3d-print-box' },
                h('div', { className: 'b3d-print-box-title' }, t('printGateway')),
                h(PrintRow, { label: t('printGateway'), value: gw?.available ? t('printReady') : t('printGatewayPending') }),
                h('div', { className: 'b3d-muted', style: { fontSize: 11.5, marginTop: 4 } }, gatewayNote),
              ),
              h('div', { className: 'b3d-print-box' },
                h('div', { className: 'b3d-print-box-title' }, t('printTools')),
                h(PrintRow, { label: t('printBambu'), value: tools?.bambu_studio ? `${t('printReady')}${tools.bambu_version ? ' · ' + tools.bambu_version : ''}` : t('printNotReady') }),
                h(PrintRow, { label: t('printSolidworks'), value: tools?.solidworks ? t('printReady') : t('printNotReady') }),
                h(PrintRow, { label: t('printBlender'), value: tools?.blender ? t('printReady') : t('printNotReady') }),
                h(PrintRow, { label: t('printConsent'), value: cloud?.consent ? t('printSet') : t('printUnset') }),
                h(PrintRow, { label: t('printApiKey'), value: cloud?.tencent_tokenhub_key || cloud?.tripo_key ? t('printSet') : t('printUnset') }),
              ),
            ),
            h('div', { className: 'b3d-toolbar b3d-mt10' },
              h(Button, { onClick: onRefreshPrinter, disabled: Boolean(busy) }, t('printRefresh')),
            ),
          ),
        ),
        liveCard,
        !job ? h('div', { className: 'b3d-empty' }, t('printNoJob')) : h('div', null,
          h(Card, { title: t('printSelectedJob'), extra: h('span', { className: 'b3d-mono', style: { fontSize: 11 } }, job.job_id) },
            h('div', { className: 'b3d-job-head' },
              h('div', { style: { minWidth: 0 } },
                h('div', { style: { fontWeight: 700, fontSize: 15, overflowWrap: 'anywhere' } }, job.title || job.job_id),
                h('div', { className: 'b3d-job-head-meta' },
                  h(Pill, { tone: stateTone(job.state), dot: true }, t(stateKey(job.state))),
                  h(Pill, { tone: 'idle' }, t(MODE_KEYS[job.mode] || 'modeAi')),
                  h('span', null, t('jobUpdated', { time: formatTime(job.updated_at) })),
                ),
              ),
              h('div', { className: 'b3d-toolbar b3d-toolbar-end' },
                packageArtifact ? h(Button, { tone: 'primary', onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')) : null,
              ),
            ),
            h('div', { className: 'b3d-kv b3d-mt12' },
              h('dt', null, t('printJobState')),
              h('dd', null, t(stateKey(job.state))),
              h('dt', null, t('printPackage')),
              h('dd', null, packageArtifact ? packageArtifact.path : t('printNoPackage')),
              h('dt', null, t('jobFolder')),
              h('dd', null, h('span', { className: 'b3d-mono' }, detail.job_dir || '—')),
            ),
            earlier ? h('div', { className: 'b3d-note b3d-mt12' },
              t('printNextStep'),
              h('div', { className: 'b3d-toolbar b3d-mt8' },
                h(Button, { onClick: () => onTab(job.state === 'model_review' || job.state === 'modeling' || job.state === 'intake' ? 'review' : 'slice') }, job.state === 'model_review' || job.state === 'modeling' || job.state === 'intake' ? t('goReview') : t('goSlice')),
              ),
            ) : null,
            g3Blocked ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginTop: 12 } }, t('slicePackageChanged')) : null,
            nextGate === 'G3' ? h('div', { className: 'b3d-mt12' }, h(GateAction, { detail, gate: 'G3', t, note, setNote, preflightChecked, setPreflightChecked, busy, onApprove, onRequestChanges, mode: reviewMode, setMode: setReviewMode, blocked: g3Blocked, gatewayReady })) : null,
            job.state === 'printing_authorized' ? h('div', { className: 'b3d-mt12' },
              h('div', { className: 'b3d-note' },
                h('div', { className: 'b3d-note-strong' }, gatewayReady ? t('printGateway') : t('printManual')),
                h('div', null, gatewayReady ? t('hintPrintingAuthorizedAuto') : t('printPlanBSteps')),
              ),
              h('div', { className: 'b3d-toolbar b3d-mt10' },
                gatewayReady ? h(Button, { tone: 'primary', onClick: onSendPrint, disabled: Boolean(busy) }, t('printAutoSendNow')) : null,
                h(Button, { tone: gatewayReady ? 'ghost' : 'primary', onClick: () => onState('printing'), disabled: Boolean(busy) }, t('printMarkPrinting')),
                h(Button, { onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')),
                h(Button, { tone: 'danger', onClick: () => onState('cancelled'), disabled: Boolean(busy) }, t('printMarkCancelled')),
              ),
            ) : null,
            job.state === 'printing' ? h('div', { className: 'b3d-mt12' },
              h('div', { className: 'b3d-note' },
                h('div', { className: 'b3d-note-strong' }, gatewayReady ? t('printLiveTitle') : t('printManual')),
                h('div', null, t('hintPrinting')),
              ),
              h('div', { className: 'b3d-toolbar b3d-mt10' },
                h(Button, { onClick: onPrintStatus, disabled: Boolean(busy) }, t('printRefreshStatus')),
                gatewayReady ? h(Button, { tone: 'primary', onClick: () => onPrintControl(paused ? 'resume' : 'pause'), disabled: Boolean(busy) }, paused ? t('printResume') : t('printPause')) : null,
                gatewayReady ? h(Button, { tone: 'danger', onClick: () => onPrintControl('stop'), disabled: Boolean(busy) }, t('printStop')) : null,
                gatewayReady && (liveState === 'FAILED' || ps?.print_error) ? h(Button, { onClick: () => onPrintControl('clear-error'), disabled: Boolean(busy) }, t('printClearError')) : null,
              ),
              h('div', { className: 'b3d-toolbar b3d-mt10' },
                h('span', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('printManualFallback')),
                h(Button, { tone: 'success', onClick: () => onState('done'), disabled: Boolean(busy) }, t('printMarkDone')),
                h(Button, { tone: 'danger', onClick: () => onState('failed'), disabled: Boolean(busy) }, t('printMarkFailed')),
                h(Button, { tone: 'danger', onClick: () => onState('cancelled'), disabled: Boolean(busy) }, t('printMarkCancelled')),
              ),
            ) : null,
          ),
        ),
        h(Card, { title: t('printerSetupTitle'), extra: gw?.available ? h(Pill, { tone: 'success' }, t('printReady')) : h(Pill, { tone: 'warn' }, t('printGatewayPending')) },
          h('div', { className: 'b3d-muted', style: { fontSize: 11.5 } }, t('printerSetupHint')),
          h('div', { className: 'b3d-form-grid' },
            h('label', { className: 'b3d-field' },
              h('span', null, t('printerSetupIp')),
              h('input', { className: 'b3d-input', type: 'text', value: form.ip, onChange: setField('ip'), placeholder: '192.168.1.50', autoComplete: 'off', spellCheck: false }),
            ),
            h('label', { className: 'b3d-field' },
              h('span', null, t('printerSetupSerial')),
              h('input', { className: 'b3d-input', type: 'text', value: form.serial, onChange: setField('serial'), placeholder: p?.serial_configured ? t('printerSetupKeep') : 'SN', autoComplete: 'off', spellCheck: false }),
            ),
            h('label', { className: 'b3d-field' },
              h('span', null, t('printerSetupAccess')),
              h('input', { className: 'b3d-input', type: 'password', value: form.access_code, onChange: setField('access_code'), placeholder: p?.access_code_configured ? t('printerSetupKeep') : 'Access code', autoComplete: 'new-password', spellCheck: false }),
            ),
            h('label', { className: 'b3d-field' },
              h('span', null, t('printerSetupMode')),
              h('select', { className: 'b3d-input', value: form.mode, onChange: setField('mode') },
                h('option', { value: 'A' }, t('printerSetupModeA')),
                h('option', { value: 'B' }, t('printerSetupModeB')),
              ),
            ),
          ),
          printerTest ? h('div', { className: `b3d-banner b3d-banner-${printerTest.ok ? 'success' : 'error'}`, style: { marginTop: 10, marginBottom: 0 } },
            printerTest.ok ? t('printerTestOk', { state: gcodeStateLabel(printerTest.live?.gcode_state, t) }) : t('printerTestFailed', { message: printerTest.message || printerTest.error || 'error' }),
          ) : null,
          h('div', { className: 'b3d-toolbar b3d-mt10' },
            h(Button, { tone: 'primary', onClick: savePrinter, disabled: Boolean(busy) }, t('printerSetupSave')),
            h(Button, { onClick: onTestPrinter, disabled: Boolean(busy) }, t('printerSetupTest')),
            h(Button, { onClick: onImportPrinter, disabled: Boolean(busy) }, t('printerImport')),
          ),
        ),
        h(Card, { title: t('printPlanB') },
          h('div', { className: 'b3d-note' },
            h('div', { className: 'b3d-note-strong' }, t('printGateway')),
            h('div', null, gatewayNote),
          ),
          h('p', { className: 'b3d-mt10', style: { marginBottom: 6 } }, t('printPlanBSteps')),
          h('div', { className: 'b3d-toolbar' },
            packageArtifact ? h(Button, { tone: 'primary', onClick: () => onOpenBambu('print/job.gcode.3mf'), disabled: Boolean(busy) }, t('sliceOpenPackage')) : null,
            detail ? h(Button, { onClick: () => onOpenFolder(), disabled: Boolean(busy) }, t('jobOpenFolder')) : null,
          ),
        ),
      )
    }

    function JobList({ jobs, selected, onSelect, loading, error, t }) {
      return h('aside', { className: 'b3d-side', 'aria-label': t('sideJobs') },
        h('div', { className: 'b3d-side-head' },
          h('span', null, t('sideJobs')),
          h('span', { className: 'b3d-count' }, String(jobs.length)),
        ),
        loading && jobs.length === 0 ? h('div', { className: 'b3d-spin-row' }, h(Spinner), h('span', null, t('loading'))) : null,
        !loading && jobs.length === 0 && error ? h('div', { className: 'b3d-empty-sm' }, t('loadFailed')) : null,
        !loading && jobs.length === 0 && !error ? h('div', { className: 'b3d-empty', style: { padding: '16px 10px' } },
          h('div', { className: 'b3d-empty-title' }, t('emptyTitle')),
          h('div', { style: { fontSize: 11.5 } }, t('emptyBody')),
        ) : null,
        jobs.length > 0 ? h('div', { className: 'b3d-jobs' },
          jobs.map((job) => h('button', {
            key: job.id,
            type: 'button',
            className: cx('b3d-job', selected === job.id && 'is-active'),
            onClick: () => onSelect(job.id),
            'aria-current': selected === job.id ? 'true' : undefined,
          },
          h('div', { className: 'b3d-job-top' },
            h('span', { className: 'b3d-job-title' }, job.title || job.id),
            h(Pill, { tone: stateTone(job.state), dot: false }, t(stateKey(job.state))),
          ),
          h('div', { className: 'b3d-job-meta' },
            h('span', null, t(MODE_KEYS[job.mode] || 'modeAi')),
            h('span', null, '·'),
            h('span', null, job.slice ? `${job.slice.prediction_min} min / ${job.slice.filament_g} g` : t('jobNoSlice')),
          ),
          h('div', { className: 'b3d-job-gates' },
            ['G1', 'G2', 'G3'].map((gate) => h('span', { key: gate, className: cx('b3d-gate-dot', job.gates?.[gate] === 'approved' && 'is-done') }, gate)),
          ),
          h('div', { className: 'b3d-job-meta', style: { marginTop: 5 } },
            h('span', null, t('jobUpdated', { time: formatTime(job.updated_at) })),
          ),
          )),
        ) : null,
      )
    }

    function SidebarIcon({ size = 22, active = false }) {
      const stroke = 'currentColor'
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': 'true', style: { display: 'block', color: 'inherit', opacity: active ? 1 : 0.86 },
      },
      h('path', { d: 'M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z', stroke, strokeWidth: 1.7, strokeLinejoin: 'round' }),
      h('path', { d: 'M4.3 7.6 12 12l7.7-4.4M12 12v8.8', stroke, strokeWidth: 1.5, strokeLinejoin: 'round' }),
      h('path', { d: 'M12 2.8v4.9', stroke, strokeWidth: 1.7, strokeLinecap: 'round' }),
      h('circle', { cx: 12, cy: 8.4, r: 1.5, fill: 'currentColor' }),
      )
    }

    function Panel({ t }) {
      const [jobs, setJobs] = useState([])
      const [selected, setSelected] = useState(null)
      const [detail, setDetail] = useState(null)
      const [printer, setPrinter] = useState(null)
      const [printerError, setPrinterError] = useState('')
      const [tab, setTab] = useState('review')
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null)
      const [note, setNote] = useState('')
      const [reviewMode, setReviewMode] = useState('approve')
      const [preflightChecked, setPreflightChecked] = useState(false)
      const [lightbox, setLightbox] = useState(null)
      const [swStatus, setSwStatus] = useState(null)
      const [printerTest, setPrinterTest] = useState(null)
      const [nonce, setNonce] = useState(0)
      const selectedRef = useRef(null)
      const detailSeq = useRef(0)
      const lastFocusRef = useRef(null)
      const closeBtnRef = useRef(null)
      const tabRefs = useRef({})
      const printPollRef = useRef(false)
      useEffect(() => { selectedRef.current = selected }, [selected])

      const refresh = useCallback(() => setNonce((value) => value + 1), [])

      useEffect(() => {
        let stop = false
        ;(async () => {
          try {
            const data = await getJson('/jobs')
            if (stop) return
            const list = Array.isArray(data.jobs) ? data.jobs : []
            setJobs(list)
            setError('')
            const current = selectedRef.current
            if (!current || !list.some((job) => job.id === current)) {
              const first = list[0]?.id || null
              selectedRef.current = first
              setSelected(first)
            }
          } catch (err) {
            if (!stop) setError(err instanceof Error ? err.message : String(err))
          } finally {
            if (!stop) setLoading(false)
          }
        })()
        const timer = setInterval(async () => {
          try {
            const data = await getJson('/jobs')
            if (stop) return
            const list = Array.isArray(data.jobs) ? data.jobs : []
            setJobs(list)
            setError('')
            const current = selectedRef.current
            if (!current || !list.some((job) => job.id === current)) {
              const first = list[0]?.id || null
              selectedRef.current = first
              setSelected(first)
            }
          } catch (err) {
            if (!stop) setError(err instanceof Error ? err.message : String(err))
          }
        }, 4000)
        return () => { stop = true; clearInterval(timer) }
      }, [nonce])

      useEffect(() => { setDetail(null) }, [selected])

      useEffect(() => {
        if (!selected) { setDetail(null); return undefined }
        let stop = false
        const load = async () => {
          const seq = ++detailSeq.current
          try {
            const data = await getJson(`/job?id=${encodeURIComponent(selected)}`)
            if (!stop && seq === detailSeq.current && data.job?.job_id === selected) setDetail(data)
          } catch (err) {
            if (!stop) setError(err instanceof Error ? err.message : String(err))
          }
        }
        load()
        const timer = setInterval(load, 4000)
        return () => { stop = true; clearInterval(timer) }
      }, [selected, nonce])

      useEffect(() => {
        let stop = false
        const load = async () => {
          try {
            const data = await getJson('/printer')
            if (!stop) { setPrinter(data); setPrinterError('') }
          } catch (err) {
            if (!stop) setPrinterError(err instanceof Error ? err.message : String(err))
          }
        }
        load()
        const timer = setInterval(load, 8000)
        return () => { stop = true; clearInterval(timer) }
      }, [nonce, tab])

      const activeDetail = detail && selected && detail.job?.job_id === selected ? detail : null
      const activeJobId = activeDetail?.job?.job_id || null
      const nextGate = activeDetail ? nextGateFor(activeDetail.job.state) : null
      const undoInfo = activeDetail ? undoInfoFor(activeDetail, t) : null
      const sourceHasSldprt = Boolean(activeDetail?.model_source?.sldprt?.exists)
      const swDirty = Boolean(swStatus?.dirty && swStatus?.job_id === activeJobId)
      const sourceInfo = activeDetail ? sourceNotice(activeDetail, t, swDirty) : null
      const packageInfoNotice = activeDetail ? packageNotice(activeDetail, t) : null
      const gatewayReady = Boolean(printer?.gateway?.available)
      useEffect(() => {
        setNote('')
        setReviewMode('approve')
        setPreflightChecked(false)
      }, [selected, nextGate])

      useEffect(() => {
        if (!selected || !sourceHasSldprt) {
          setSwStatus(null)
          return undefined
        }
        let stop = false
        const load = async () => {
          try {
            const data = await getJson(`/sw-status?id=${encodeURIComponent(selected)}`)
            if (!stop) setSwStatus({ ...data, job_id: selected })
          } catch {
            // Status is advisory; a failed probe must not break the workbench.
          }
        }
        load()
        const timer = setInterval(load, 5000)
        return () => { stop = true; clearInterval(timer) }
      }, [selected, sourceHasSldprt, nonce])

      useEffect(() => {
        if (tab !== 'print' || !activeJobId || activeDetail?.job?.state !== 'printing' || !gatewayReady) {
          return undefined
        }
        let stop = false
        const tick = async () => {
          if (stop || busy || printPollRef.current) return
          printPollRef.current = true
          try {
            const result = await postAction({ jobId: activeJobId, action: 'print-status' })
            if (!stop && result?.ok) refresh()
          } catch {
            // Live status polling is advisory; the next tick retries.
          } finally {
            printPollRef.current = false
          }
        }
        tick()
        const timer = setInterval(tick, 8000)
        return () => { stop = true; clearInterval(timer) }
      }, [tab, activeJobId, activeDetail?.job?.state, gatewayReady, busy, refresh])

      useEffect(() => {
        if (!lightbox) return undefined
        const previous = lastFocusRef.current
        const onKey = (event) => {
          if (event.key === 'Escape') {
            setLightbox(null)
            return
          }
          if (event.key === 'Tab') {
            event.preventDefault()
            if (closeBtnRef.current) closeBtnRef.current.focus()
          }
        }
        window.addEventListener('keydown', onKey)
        return () => {
          window.removeEventListener('keydown', onKey)
          if (previous && typeof previous.focus === 'function') {
            try { previous.focus() } catch {
              // the original control may have unmounted
            }
          }
        }
      }, [lightbox])

      useEffect(() => { setLightbox(null) }, [selected, tab])

      const onSelect = useCallback((id) => {
        const changed = selectedRef.current !== id
        selectedRef.current = id
        setSelected(id)
        if (changed) setDetail(null)
        setNotice(null)
        setLightbox(null)
      }, [])

      const doAction = useCallback(async (jobId, payload, confirmText, successText) => {
        if (!jobId) return false
        if (confirmText && !window.confirm(confirmText)) return false
        const key = `${payload.action}:${payload.gate || payload.stage || payload.target || ''}`
        setBusy(key)
        setNotice(null)
        try {
          const result = await postAction({ jobId, ...payload })
          if (!result.ok) {
            const message = result.message || result.error || result.stderr || t('actionFailed')
            setNotice({ tone: 'error', text: t('actionFailedWith', { message }) })
            refresh()
            return false
          }
          setNotice({ tone: 'success', text: successText || t('actionOk') })
          setSwStatus(null)
          refresh()
          return true
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
          refresh()
          return false
        } finally {
          setBusy('')
        }
      }, [refresh, t])

      const onApprove = useCallback((gate) => {
        if (!activeDetail || nextGate !== gate) return
        if (gate === 'G3' && !preflightChecked) {
          setNotice({ tone: 'error', text: t('reviewPreflightRequired') })
          return
        }
        const info = boundInfo(activeDetail, gate)
        const text = (note || '').trim()
        const payload = { action: 'approve', gate, note: text }
        let confirmText = ''
        let successText = null
        if (gate === 'G1') {
          const source = activeDetail.model_source || null
          if (source?.status === 'both_modified') {
            setNotice({ tone: 'error', text: t('sourceBothModified') })
            return
          }
          if (source?.status === 'stl_missing') {
            setNotice({ tone: 'error', text: t('sourceStlMissing') })
            return
          }
          if (source?.status === 'sldprt_modified') {
            if (!source.sldprt?.exists || !source.sldprt?.sha256) {
              setNotice({ tone: 'error', text: t('sourceSourceMissing') })
              return
            }
            payload.file = source.sldprt.path
            payload.sha256 = source.sldprt.sha256
            payload.syncSource = true
            confirmText = t('reviewConfirmG1Source', {
              job: jobLabelOf(activeDetail),
              file: source.sldprt.path,
              sha: source.sldprt.sha256,
            })
            successText = t('sourceSyncDone')
          } else {
            if (!info.file || !info.sha) {
              setNotice({ tone: 'error', text: t('evidenceUnavailable') })
              return
            }
            payload.file = info.file
            payload.sha256 = info.sha
            const hasSource = Boolean(source?.sldprt?.exists)
            confirmText = hasSource
              ? t('reviewConfirmG1WithSource', {
                  job: jobLabelOf(activeDetail),
                  file: info.file,
                  sha: info.sha,
                })
              : t(GATE_CONFIRM_KEYS.G1, {
                  job: jobLabelOf(activeDetail),
                  file: info.file,
                  sha: info.sha,
                })
          }
        } else if (gate === 'G2') {
          const current = activeDetail.package?.sha256 || null
          const reported = activeDetail.slice?.print?.package_sha256 || null
          if (!activeDetail.package?.exists || !current || !reported || current !== reported) {
            setNotice({ tone: 'error', text: t('slicePackageChanged') })
            return
          }
          if (!info.file || !info.sha) {
            setNotice({ tone: 'error', text: t('evidenceUnavailable') })
            return
          }
          payload.file = info.file
          payload.sha256 = info.sha
          confirmText = t(GATE_CONFIRM_KEYS.G2, {
            job: jobLabelOf(activeDetail),
            file: info.file,
            sha: info.sha,
          })
        } else {
          const current = activeDetail.package?.sha256 || null
          const bound = activeDetail.job.gates?.G2?.sha256 || null
          if (!current || !bound || current !== bound) {
            setNotice({ tone: 'error', text: t('slicePackageChanged') })
            return
          }
          if (!info.file || !info.sha) {
            setNotice({ tone: 'error', text: t('evidenceUnavailable') })
            return
          }
          confirmText = gatewayReady
            ? t('reviewConfirmG3Auto', {
                job: jobLabelOf(activeDetail),
                file: info.file,
                sha: info.sha,
              })
            : t(GATE_CONFIRM_KEYS.G3, {
                job: jobLabelOf(activeDetail),
                file: info.file,
                sha: info.sha,
              })
          if (gatewayReady) successText = t('printAutoSendDone')
        }
        if (gate === 'G3') {
          payload.confirm = true
          payload.autoSend = gatewayReady
          payload.preflight = { bed: true, material: true, nozzle: true, gates: true, ...(gatewayReady ? { printer: true } : {}) }
        }
        doAction(activeJobId, payload, confirmText, successText)
      }, [activeDetail, activeJobId, nextGate, preflightChecked, note, doAction, t, gatewayReady])

      const onRequestChanges = useCallback(async (gate) => {
        if (!activeDetail || !activeJobId || gate !== nextGate) return false
        const content = (note || '').trim()
        if (!content) {
          setNotice({ tone: 'error', text: t('reviewChangesRequired') })
          return false
        }
        const doneKey = gate === 'G1' ? 'reviewChangesDoneG1' : gate === 'G2' ? 'reviewChangesDoneG2' : 'reviewChangesDoneG3'
        const ok = await doAction(
          activeJobId,
          { action: 'request-changes', gate, note: content },
          t('reviewChangesConfirm', { job: jobLabelOf(activeDetail), gate: t(GATE_KEYS[gate]), note: content }),
          t(doneKey),
        )
        if (ok) {
          setNote('')
          setReviewMode('approve')
        }
        return ok
      }, [activeDetail, activeJobId, nextGate, note, doAction, t])

      const onSetMaterial = useCallback((materialId) => {
        if (!activeDetail || !activeJobId || !materialId) return
        const current = activeDetail.material?.id || ''
        if (materialId === current) return
        const state = activeDetail.job.state
        const labelOf = (id) => (activeDetail.material_options || []).find((item) => item.id === id)?.label || id
        const invalidatesSlice = ['slice_review', 'ready_to_print', 'printing_authorized'].includes(state)
        const confirmText = invalidatesSlice
          ? t('sliceMaterialChangeConfirm', { job: jobLabelOf(activeDetail), from: current || '—', to: labelOf(materialId) })
          : ''
        const successText = invalidatesSlice
          ? t('sliceMaterialUpdatedReopen', { material: labelOf(materialId) })
          : t('sliceMaterialUpdated', { material: labelOf(materialId) })
        doAction(activeJobId, { action: 'set-material', material: materialId }, confirmText, successText)
      }, [activeDetail, activeJobId, doAction, t])

      const onAdoptPackage = useCallback(() => {
        if (!activeDetail || !activeJobId) return
        doAction(
          activeJobId,
          { action: 'adopt-package' },
          t('packageAdoptConfirm', { job: jobLabelOf(activeDetail) }),
          t('packageAdoptDone'),
        )
      }, [activeDetail, activeJobId, doAction, t])

      const onReopen = useCallback((stage) => {
        if (!activeDetail) return
        doAction(activeJobId, { action: 'reopen', stage }, t(REOPEN_CONFIRM_KEYS[stage], { job: jobLabelOf(activeDetail) }))
      }, [activeDetail, activeJobId, doAction, t])

      const onState = useCallback((target) => {
        if (!activeDetail) return
        const key = {
          printing: 'printConfirmPrinting',
          done: 'printConfirmDone',
          failed: 'printConfirmFailed',
          cancelled: 'jobConfirmCancel',
        }[target] || 'reviewConfirmG1'
        doAction(activeJobId, { action: 'state', target }, t(key, { job: jobLabelOf(activeDetail) }))
      }, [activeDetail, activeJobId, doAction, t])

      const onOpenBambu = useCallback(async (file) => {
        if (!file || !activeDetail) return
        setBusy(`open:${file}`)
        setNotice(null)
        try {
          const result = await postAction({ jobId: activeDetail.job.job_id, action: 'open-bambu', file })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.message || result.error || t('actionFailed') }) })
          } else {
            setNotice({ tone: 'success', text: t('jobOpenRequested') })
          }
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
        } finally {
          setBusy('')
        }
      }, [activeDetail, t])

      const onSlice = useCallback(async () => {
        if (!activeDetail) return
        setBusy('slice')
        setNotice(null)
        try {
          const result = await postAction({ jobId: activeDetail.job.job_id, action: 'slice' })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('sliceActionFailed', { message: result.message || result.error || 'error' }) })
          } else {
            setNotice({ tone: 'success', text: t('sliceActionDone') })
          }
          refresh()
        } catch (err) {
          setNotice({ tone: 'error', text: t('sliceActionFailed', { message: err instanceof Error ? err.message : String(err) }) })
        } finally {
          setBusy('')
        }
      }, [activeDetail, refresh, t])

      const onOpenSolidWorks = useCallback(async (file) => {
        if (!file || !activeDetail) return
        setBusy(`open-sw:${file}`)
        setNotice(null)
        try {
          const result = await postAction({ jobId: activeDetail.job.job_id, action: 'open-solidworks', file })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.message || result.error || t('actionFailed') }) })
          } else {
            setNotice({ tone: 'success', text: t('jobOpenSolidWorksRequested') })
          }
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
        } finally {
          setBusy('')
        }
      }, [activeDetail, t])

      const onUndo = useCallback(() => {
        if (!activeDetail || !activeJobId || !undoInfo) return
        doAction(activeJobId, { action: 'undo' }, undoInfo.confirm)
      }, [activeDetail, activeJobId, undoInfo, doAction])

      const onSyncModel = useCallback(() => {
        if (!activeDetail || !activeJobId) return
        const g1Approved = activeDetail.job.gates?.G1?.status === 'approved'
        const hint = g1Approved ? t('sourceSyncReopenHint') : t('sourceSyncPendingHint')
        doAction(
          activeJobId,
          { action: 'sync-model' },
          t('sourceSyncConfirm', { job: jobLabelOf(activeDetail), hint }),
          t('sourceSyncDone'),
        )
      }, [activeDetail, activeJobId, doAction, t])

      const onOpenFolder = useCallback(async () => {
        if (!activeDetail) return
        setBusy('open-folder')
        setNotice(null)
        try {
          const result = await postAction({ jobId: activeDetail.job.job_id, action: 'open-folder' })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.message || result.error || t('actionFailed') }) })
          } else {
            setNotice({ tone: 'success', text: t('jobFolderOpened') })
          }
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
        } finally {
          setBusy('')
        }
      }, [activeDetail, t])

      const onCopy = useCallback(async (text) => {
        if (!text) return
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text)
            setNotice({ tone: 'success', text: t('jobCopied') })
            return
          }
        } catch {
          // fall through
        }
        setNotice({ tone: 'error', text: t('jobCopyFailed') })
      }, [t])

      const onRefreshPrinter = useCallback(async () => {
        try {
          const data = await getJson('/printer')
          setPrinter(data)
          setPrinterError('')
        } catch (err) {
          setPrinterError(err instanceof Error ? err.message : String(err))
        }
      }, [])

      const onSavePrinter = useCallback(async (form) => {
        setBusy('printer-save')
        setNotice(null)
        setPrinterTest(null)
        try {
          const result = await postAction({
            action: 'save-printer',
            mode: form.mode,
            ip: form.ip || '',
            serial: form.serial || '',
            access_code: form.access_code || '',
          })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.error || result.message || t('actionFailed') }) })
            return false
          }
          setNotice({ tone: 'success', text: t('printerSetupSaved') })
          refresh()
          await onRefreshPrinter()
          return true
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
          return false
        } finally {
          setBusy('')
        }
      }, [onRefreshPrinter, refresh, t])

      const onTestPrinter = useCallback(async () => {
        setBusy('printer-test')
        setNotice(null)
        setPrinterTest(null)
        try {
          const result = await postAction({ action: 'test-printer' })
          if (!result.ok) {
            const message = result.message || result.error || t('actionFailed')
            setPrinterTest({ ok: false, message })
            setNotice({ tone: 'error', text: t('printerTestFailed', { message }) })
          } else {
            const state = gcodeStateLabel(result.live?.gcode_state, t)
            setPrinterTest({ ...result, ok: true })
            setNotice({ tone: 'success', text: t('printerTestOk', { state }) })
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          setPrinterTest({ ok: false, message })
          setNotice({ tone: 'error', text: t('printerTestFailed', { message }) })
        } finally {
          setBusy('')
        }
      }, [t])

      const onSendPrint = useCallback(() => {
        if (!activeDetail || !activeJobId) return false
        return doAction(
          activeJobId,
          { action: 'send-print' },
          t('printAutoSendConfirm', { job: jobLabelOf(activeDetail) }),
          t('printAutoSendDone'),
        )
      }, [activeDetail, activeJobId, doAction, t])

      const onImportPrinter = useCallback(async () => {
        setBusy('printer-import')
        setNotice(null)
        try {
          const result = await postAction({ action: 'import-printer' })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.error || result.message || t('actionFailed') }) })
            return false
          }
          setNotice({ tone: 'success', text: t('printerImportDone') })
          refresh()
          await onRefreshPrinter()
          return true
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
          return false
        } finally {
          setBusy('')
        }
      }, [onRefreshPrinter, refresh, t])

      const onPrintControl = useCallback((command) => {
        if (!activeDetail || !activeJobId) return
        if (command === 'stop') {
          doAction(
            activeJobId,
            { action: 'print-control', command, confirm: true },
            t('printStopConfirm', { job: jobLabelOf(activeDetail) }),
            t('printStopDone'),
          )
          return
        }
        const successKey = command === 'pause' ? 'printPauseDone' : command === 'resume' ? 'printResumeDone' : 'printClearErrorDone'
        doAction(activeJobId, { action: 'print-control', command }, null, t(successKey))
      }, [activeDetail, activeJobId, doAction, t])

      const onPrintStatus = useCallback(async () => {
        if (!activeDetail || !activeJobId) return
        setBusy('print-status')
        setNotice(null)
        try {
          const result = await postAction({ jobId: activeJobId, action: 'print-status' })
          if (!result.ok) {
            setNotice({ tone: 'error', text: t('actionFailedWith', { message: result.message || result.error || t('actionFailed') }) })
          } else {
            setNotice({ tone: 'success', text: t('actionOk') })
            refresh()
          }
        } catch (err) {
          setNotice({ tone: 'error', text: t('actionFailedWith', { message: err instanceof Error ? err.message : String(err) }) })
        } finally {
          setBusy('')
        }
      }, [activeDetail, activeJobId, refresh, t])

      const onZoom = useCallback((url) => {
        lastFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null
        setLightbox(url)
      }, [])
      const onTab = useCallback((next) => { setTab(next); setLightbox(null) }, [])
      const onTabKeyDown = useCallback((event, key) => {
        const order = ['review', 'slice', 'print']
        const index = order.indexOf(key)
        let next = null
        if (event.key === 'ArrowRight') next = order[(index + 1) % order.length]
        else if (event.key === 'ArrowLeft') next = order[(index - 1 + order.length) % order.length]
        else if (event.key === 'Home') next = order[0]
        else if (event.key === 'End') next = order[order.length - 1]
        if (!next) return
        event.preventDefault()
        onTab(next)
        const node = tabRefs.current[next]
        if (node && typeof node.focus === 'function') node.focus()
      }, [onTab])

      const retryButton = h(Button, { tone: 'primary', onClick: refresh }, t('retry'))
      let content = null
      if (!selected) {
        if (loading) {
          content = h('div', { className: 'b3d-spin-row', style: { justifyContent: 'center' } }, h(Spinner), h('span', null, t('loading')))
        } else if (error) {
          content = h('div', { className: 'b3d-empty' },
            h('div', { className: 'b3d-empty-title' }, t('disconnected')),
            h('div', null, t('errorLoad', { message: error })),
            h('div', { className: 'b3d-toolbar', style: { justifyContent: 'center', marginTop: 10 } }, retryButton),
          )
        } else if (jobs.length === 0) {
          content = h('div', { className: 'b3d-empty' },
            h('div', { className: 'b3d-empty-title' }, t('emptyTitle')),
            h('div', null, t('emptyBody')),
            h('div', { className: 'b3d-mt8' }, h('span', { className: 'b3d-code' }, t('emptyCode'))),
          )
        } else {
          content = h('div', { className: 'b3d-empty' },
            h('div', { className: 'b3d-empty-title' }, t('noSelection')),
            h('div', null, t('noSelectionHint')),
          )
        }
      } else if (!activeDetail) {
        content = error
          ? h('div', { className: 'b3d-empty' },
              h('div', { className: 'b3d-empty-title' }, t('loadFailed')),
              h('div', null, t('errorLoad', { message: error })),
              h('div', { className: 'b3d-toolbar', style: { justifyContent: 'center', marginTop: 10 } }, retryButton),
            )
          : h('div', { className: 'b3d-spin-row' }, h(Spinner), h('span', null, t('loading')))
      } else if (tab === 'review') {
        content = h(ReviewTab, {
          detail: activeDetail, nextGate, t, note, setNote, preflightChecked, setPreflightChecked, busy,
          onApprove, onRequestChanges, reviewMode, setReviewMode, onReopen, onState, onSlice, onSetMaterial, onOpenBambu, onOpenSolidWorks, onOpenFolder, swDirty, onCopy, onZoom, onTab,
        })
      } else if (tab === 'slice') {
        content = h(SliceTab, {
          detail: activeDetail, nextGate, t, note, setNote, preflightChecked, setPreflightChecked, busy,
          onApprove, onRequestChanges, reviewMode, setReviewMode, onSlice, onSetMaterial, onOpenBambu, onOpenSolidWorks, onOpenFolder, onCopy, onZoom, onTab,
        })
      } else {
        content = h(PrintTab, {
          detail: activeDetail, nextGate, t, printer, printerError, onRefreshPrinter, note, setNote, preflightChecked, setPreflightChecked,
          busy, onApprove, onRequestChanges, reviewMode, setReviewMode, onState, onOpenBambu, onOpenFolder, onCopy, onTab,
          gatewayReady, printerTest, onSavePrinter, onTestPrinter, onImportPrinter, onSendPrint, onPrintControl, onPrintStatus,
        })
      }

      return h('div', { className: 'b3d-root' },
        h('style', null, CSS),
        h('div', { className: 'b3d-shell' },
          h('header', { className: 'b3d-header' },
            h('div', null,
              h('div', { className: 'b3d-kicker' }, t('kicker')),
              h('h1', { className: 'b3d-title' }, t('title')),
              h('p', { className: 'b3d-sub' }, t('subtitle')),
            ),
            h('div', { className: 'b3d-head-actions' },
              h(Pill, { tone: error ? 'error' : 'success', dot: true }, error ? t('disconnected') : t('connected')),
              h(Pill, { tone: 'idle' }, t('jobsCount', { count: jobs.length })),
              h(Button, { onClick: refresh, disabled: false }, t('refresh')),
            ),
          ),
          error && (jobs.length > 0 || selected) ? h('div', { className: 'b3d-banner b3d-banner-error', role: 'alert' }, t('connectError', { message: error })) : null,
          notice ? h('div', { className: `b3d-banner b3d-banner-${notice.tone === 'error' ? 'error' : notice.tone === 'info' ? 'warn' : 'success'}`, role: 'status' }, notice.text) : null,
          h('div', { className: 'b3d-tabs', role: 'tablist', 'aria-label': t('title') },
            [['review', 'tabsReview'], ['slice', 'tabsSlice'], ['print', 'tabsPrint']].map(([key, label]) => h('button', {
              key,
              type: 'button',
              role: 'tab',
              id: `b3d-tab-${key}`,
              'aria-controls': 'b3d-tabpanel',
              'aria-selected': tab === key,
              tabIndex: tab === key ? 0 : -1,
              className: cx('b3d-tab', tab === key && 'is-active'),
              onClick: () => onTab(key),
              onKeyDown: (event) => onTabKeyDown(event, key),
              ref: (node) => { tabRefs.current[key] = node },
            }, t(label))),
          ),
          undoInfo ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginBottom: 12, alignItems: 'center' } },
            h('div', null,
              h('span', { className: 'b3d-strong' }, t('undoTitle')),
              ' ',
              h('span', null, undoInfo.action),
            ),
            h(Button, { tone: 'warn', onClick: onUndo, disabled: Boolean(busy) }, t('undoButton')),
          ) : null,
          sourceInfo ? h('div', { className: `b3d-banner b3d-banner-${sourceInfo.tone === 'error' ? 'error' : 'warn'}`, style: { marginBottom: 12, alignItems: 'center' } },
            h('div', null,
              h('span', { className: 'b3d-strong' }, t('sourceTitle')),
              ' ',
              h('span', null, sourceInfo.text),
            ),
            sourceInfo.action === 'sync' ? h(Button, { tone: 'primary', onClick: onSyncModel, disabled: Boolean(busy) }, sourceInfo.label)
              : sourceInfo.action === 'reopen' ? h(Button, { tone: 'warn', onClick: () => onReopen('model'), disabled: Boolean(busy) }, sourceInfo.label)
                : null,
          ) : null,
          packageInfoNotice ? h('div', { className: 'b3d-banner b3d-banner-warn', style: { marginBottom: 12, alignItems: 'center' } },
            h('div', null, h('span', null, packageInfoNotice.text)),
            packageInfoNotice.action === 'adopt' ? h(Button, { tone: 'warn', onClick: onAdoptPackage, disabled: Boolean(busy) }, packageInfoNotice.label) : null,
          ) : null,
          h('div', { className: 'b3d-layout' },
            h(JobList, { jobs, selected, onSelect, loading, error, t }),
            h('main', { className: 'b3d-main', id: 'b3d-tabpanel', role: 'tabpanel', 'aria-labelledby': `b3d-tab-${tab}` }, content),
          ),
          h('footer', { className: 'b3d-footer' },
            h('span', null, t('serviceNote')),
            h('span', { className: 'b3d-muted' }, 'workbench v1.4.2'),
          ),
          lightbox ? h('div', {
            className: 'b3d-lightbox',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('lightboxAlt'),
            onClick: () => setLightbox(null),
          },
          h('img', { src: lightbox, alt: t('lightboxAlt'), className: 'b3d-lightbox-img', onClick: (event) => event.stopPropagation() }),
          h('button', { type: 'button', ref: closeBtnRef, className: 'b3d-lightbox-close', onClick: () => setLightbox(null), autoFocus: true }, t('close')),
          ) : null,
        ),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'bambu-print: dictionaries')
      const t = ctx.locale.bind(NS)
      function Icon(props) {
        return h(SidebarIcon, props)
      }
      function MainPanel() {
        return h(Panel, { t })
      }
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'bambu-print',
        order: 20,
        label: () => ctx.locale.bind(NS)('title'),
      }, Icon))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'bambu-print',
      }, MainPanel))
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
