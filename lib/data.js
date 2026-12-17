/**
 * Data and action layer for the local Bambu print workbench plugin.
 *
 * All job state lives in D:\AI3D\jobs\<id>\manifest.json; approvals are delegated to
 * D:\AI3D\scripts\jobctl.py so the UI and the chat workflow enforce the same gates.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { createHash } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const AI3D_ROOT = path.resolve(process.env.AI3D_ROOT || 'D:/AI3D')
const JOBS_DIR = path.join(AI3D_ROOT, 'jobs')
const CONFIG_PATH = path.join(AI3D_ROOT, 'config', 'workflow.json')
const ENV_PATH = path.join(AI3D_ROOT, '.env')
const PYTHON = path.join(AI3D_ROOT, '.venv', 'Scripts', 'python.exe')
const JOBCTL = path.join(AI3D_ROOT, 'scripts', 'jobctl.py')
const SLICE_PACK = path.join(AI3D_ROOT, 'scripts', 'slice_pack.py')
const SW_OPEN = path.join(AI3D_ROOT, 'scripts', 'open_solidworks.py')
const SW_SYNC = path.join(AI3D_ROOT, 'scripts', 'solidworks_sync.py')
const SW_STATUS = path.join(AI3D_ROOT, 'scripts', 'solidworks_status.py')
const PRINT_GATEWAY = path.join(AI3D_ROOT, 'scripts', 'print_gateway.py')
const CONFIGURE_PRINTER = path.join(AI3D_ROOT, 'scripts', 'configure_printer.py')
const IMPORT_BAMBU = path.join(AI3D_ROOT, 'scripts', 'import_bambu_printer.py')
const BAMBU_CONF = path.join(process.env.APPDATA || '', 'BambuStudio', 'BambuStudio.conf')

const IMAGE_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
])
const FILE_EXTS = new Set([
  '.3mf', '.stl', '.step', '.stp', '.json', '.md', '.gcode', '.txt',
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
])
const OPENABLE_EXTS = new Set(['.3mf', '.stl', '.step', '.stp'])
const G1_FIXED_NAMES = [
  'final/model.stl',
  'final/model.3mf',
  'final/model.step',
  'final/model.stp',
  'final/model.sldprt',
  'final/model.sldasm',
]
const G2_PACKAGE_REL = 'print/job.gcode.3mf'
const MANAGED_STATES = new Set(['printing', 'done', 'failed', 'cancelled'])
const REOPEN_MODEL_STATES = new Set(['slice_ready', 'slice_review', 'ready_to_print', 'printing_authorized'])
const REOPEN_SLICE_STATES = new Set(['slice_review', 'ready_to_print', 'printing_authorized'])
const VISIBLE_ARTIFACT_KEYS = new Set(['model', 'model_step', 'model_sldprt', 'project_3mf', 'print_package'])
const SYNCABLE_STATES = new Set(['model_review', 'slice_ready', 'slice_review', 'ready_to_print', 'printing_authorized'])
const activeSlices = new Set()
const shaCache = new Map()

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function safeJobId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(value)
}

function assertJobId(value) {
  if (!safeJobId(value)) throw new HttpError(400, 'invalid job id')
  return value
}

function jobDirOf(id) {
  const safe = assertJobId(id)
  const dir = path.join(JOBS_DIR, safe)
  const resolved = path.resolve(dir)
  if (!resolved.startsWith(path.resolve(JOBS_DIR) + path.sep)) throw new HttpError(400, 'invalid job path')
  return resolved
}

function safeSubpath(jobDir, relative) {
  if (typeof relative !== 'string' || relative.length === 0 || relative.includes('\0')) {
    throw new HttpError(400, 'invalid path')
  }
  if (path.isAbsolute(relative)) throw new HttpError(400, 'absolute paths are not allowed')
  const resolved = path.resolve(jobDir, relative)
  if (resolved !== jobDir && !resolved.startsWith(jobDir + path.sep)) {
    throw new HttpError(400, 'path escapes the job directory')
  }
  return resolved
}

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

async function exists(file) {
  try {
    const stat = await fs.stat(file)
    return stat.isFile()
  } catch {
    return false
  }
}

async function fileSize(file) {
  try {
    return (await fs.stat(file)).size
  } catch {
    return null
  }
}

async function sha256File(file) {
  try {
    const stat = await fs.stat(file)
    const cached = shaCache.get(file)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.sha256
    const sha256 = createHash('sha256').update(await fs.readFile(file)).digest('hex')
    shaCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, sha256 })
    return sha256
  } catch {
    return null
  }
}

/**
 * Resolve an existing file and verify its real path (after symlinks) stays inside the job.
 * Returns the real absolute path and its extension for allowlist checks.
 */
async function realFileInside(jobDir, relative) {
  const abs = safeSubpath(jobDir, relative)
  let realDir
  let real
  try {
    realDir = await fs.realpath(jobDir)
    real = await fs.realpath(abs)
  } catch {
    throw new HttpError(404, 'file not found')
  }
  if (real !== realDir && !real.startsWith(realDir + path.sep)) {
    throw new HttpError(400, 'path escapes the job directory')
  }
  return { abs: real, ext: path.extname(real).toLowerCase() }
}

/**
 * Mirror jobctl.pick_g1_file() for a new G1 approval: fixed names first, then a single
 * file in final/. Manifest.selected_model is only authoritative once G1 is approved.
 */
async function resolveG1Candidate(jobDir) {
  for (const rel of G1_FIXED_NAMES) {
    try {
      if (await exists(safeSubpath(jobDir, rel))) return rel
    } catch {
      // ignore unsafe fixed path
    }
  }
  try {
    const finalDir = path.join(jobDir, 'final')
    const names = (await fs.readdir(finalDir)).sort()
    const files = []
    for (const name of names) {
      try {
        if ((await fs.stat(path.join(finalDir, name))).isFile()) files.push(name)
      } catch {
        // skip broken entries
      }
    }
    if (files.length === 1) return `final/${files[0]}`
  } catch {
    // final/ does not exist
  }
  return null
}

const MODEL_SOURCE_PATHS = {
  sldprt: 'final/model.sldprt',
  step: 'final/model.step',
  stl: 'final/model.stl',
}

/**
 * Compare the current CAD files with the manifest baselines written at build or
 * last sync. This is what tells the reviewer "your SolidWorks edits were noticed".
 * It only sees saved changes; unsaved SOLIDWORKS edits are captured by the
 * auto-sync step before G1 approval.
 */
async function modelSourceState(jobDir, manifest) {
  const files = manifest.files || {}
  const baselines = {
    sldprt: files.cad_sldprt?.sha256 || null,
    step: files.cad_step?.sha256 || null,
    stl: files.cad_stl?.sha256 || null,
  }
  const current = {}
  for (const [key, rel] of Object.entries(MODEL_SOURCE_PATHS)) {
    let present = false
    let sha256 = null
    try {
      const abs = safeSubpath(jobDir, rel)
      present = await exists(abs)
      if (present) sha256 = await sha256File(abs)
    } catch {
      present = false
    }
    const baseline = baselines[key]
    current[key] = {
      path: rel,
      exists: present,
      sha256,
      baseline_sha256: baseline,
      changed: Boolean(baseline && present && sha256 && sha256 !== baseline),
      missing: Boolean(baseline && !present),
    }
  }
  const tracked = Boolean(baselines.sldprt || baselines.step || baselines.stl)
  let status = 'untracked'
  if (tracked) {
    if (current.sldprt.missing) status = 'source_missing'
    else if (current.stl.missing) status = 'stl_missing'
    else if (current.sldprt.changed && current.stl.changed) status = 'both_modified'
    else if (current.sldprt.changed) status = 'sldprt_modified'
    else if (current.stl.changed) status = 'stl_modified'
    else if (current.step.changed) status = 'step_modified'
    else status = 'clean'
  }
  const g1 = manifest.gates?.G1
  const g1Approved = g1?.status === 'approved'
  const stlMatchesG1 = g1Approved
    ? Boolean(current.stl.exists && current.stl.sha256 && g1.sha256 && current.stl.sha256 === g1.sha256)
    : null
  return {
    tracked,
    status,
    sldprt: current.sldprt,
    step: current.step,
    stl: current.stl,
    g1_approved: g1Approved,
    g1_bound_sha256: g1Approved ? g1.sha256 || null : null,
    stl_matches_g1: stlMatchesG1,
    g1_stale: Boolean(g1Approved && stlMatchesG1 === false),
  }
}

async function loadConfig() {
  return (await readJson(CONFIG_PATH, {})) || {}
}

function materialOptions(cfg) {
  const raw = Array.isArray(cfg?.printer?.materials) ? cfg.printer.materials : []
  const out = []
  for (const item of raw) {
    const obj = typeof item === 'string' ? { id: item, label: item, preset: item } : item
    if (!obj || typeof obj !== 'object') continue
    const id = String(obj.id || obj.label || '').trim()
    const preset = String(obj.preset || '').trim()
    if (!id || !preset) continue
    out.push({
      id,
      label: String(obj.label || id),
      preset,
      filament_type: String(obj.filament_type || obj.label || id),
    })
  }
  if (out.length) return out
  const preset = String(cfg?.printer?.filament_preset || 'Generic PLA')
  const label = preset.split(/\s+/).pop() || 'PLA'
  return [{ id: label, label, preset, filament_type: label }]
}

function findMaterialOption(cfg, value) {
  const wanted = String(value || '').trim().toLowerCase()
  if (!wanted) return null
  return materialOptions(cfg).find((m) => [m.id, m.label, m.preset].some((x) => x.toLowerCase() === wanted)) || null
}

function currentMaterial(cfg, manifest) {
  const options = materialOptions(cfg)
  const choice = manifest?.material_choice
  if (choice?.id) {
    const match = options.find((m) => m.id.toLowerCase() === String(choice.id).toLowerCase())
    if (match) return { ...match, ...(choice.source ? { source: choice.source } : {}), ...(choice.updated_at ? { updated_at: choice.updated_at } : {}) }
  }
  const brief = String(manifest?.brief?.material || '').trim().toLowerCase()
  if (brief) {
    const match = options.find((m) => [m.id, m.label, m.preset].some((x) => x.toLowerCase() === brief))
    if (match) return match
  }
  const preset = String(cfg?.printer?.filament_preset || '')
  return options.find((m) => m.preset === preset) || options[0]
}

async function loadEnv() {
  const result = {}
  try {
    const text = await fs.readFile(ENV_PATH, 'utf8')
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#') || !line.includes('=')) continue
      const idx = line.indexOf('=')
      const key = line.slice(0, idx).trim()
      const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
      if (key) result[key] = value
    }
  } catch {
    // .env is optional
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && value !== '') result[key] = value
  }
  return result
}

function gateStatus(manifest, gate) {
  return manifest?.gates?.[gate]?.status || 'pending'
}

function relPath(jobDir, abs) {
  const rel = path.relative(jobDir, abs)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  return rel.split(path.sep).join('/')
}

function normalizeArtifact(jobDir, key, rel, options = {}) {
  if (!rel) return null
  let abs
  try {
    abs = safeSubpath(jobDir, rel)
  } catch {
    return null
  }
  return {
    key,
    path: rel,
    absPath: abs,
    exists: false,
    bytes: null,
    openable: options.openable === true,
    download: options.download !== false,
  }
}

async function fillArtifact(artifact) {
  if (!artifact) return null
  artifact.exists = await exists(artifact.absPath)
  if (artifact.exists) artifact.bytes = await fileSize(artifact.absPath)
  return artifact
}

async function scanImages(dir, depth = 0, acc = []) {
  if (depth > 2 || acc.length >= 24) return acc
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return acc
  }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (acc.length >= 24) break
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await scanImages(full, depth + 1, acc)
    } else if (entry.isFile() && IMAGE_TYPES.has(path.extname(entry.name).toLowerCase())) {
      acc.push(full)
    }
  }
  return acc
}

export async function getJobs() {
  let entries = []
  try {
    entries = await fs.readdir(JOBS_DIR, { withFileTypes: true })
  } catch {
    return []
  }
  const jobs = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !safeJobId(entry.name)) continue
    const jobDir = path.join(JOBS_DIR, entry.name)
    const manifest = await readJson(path.join(jobDir, 'manifest.json'))
    if (!manifest || typeof manifest !== 'object') continue
    const report = await readJson(path.join(jobDir, 'slice', 'report.json'))
    const previewPath = path.join(jobDir, 'slice', 'preview.png')
    const hasPreview = await exists(previewPath)
    jobs.push({
      id: manifest.job_id || entry.name,
      title: manifest.title || 'untitled',
      mode: manifest.mode || 'ai',
      state: manifest.state || 'intake',
      created_at: manifest.created_at || null,
      updated_at: manifest.updated_at || manifest.created_at || null,
      gates: {
        G1: gateStatus(manifest, 'G1'),
        G2: gateStatus(manifest, 'G2'),
        G3: gateStatus(manifest, 'G3'),
      },
      selected_model: manifest.selected_model || null,
      input_count: Array.isArray(manifest.inputs) ? manifest.inputs.length : 0,
      slice: report
        ? {
            prediction_min: report?.print?.prediction_min ?? null,
            filament_g: report?.print?.filament_g ?? null,
            warnings: report?.print?.warnings || '',
            package_sha256: report?.print?.package_sha256 || null,
          }
        : null,
      has_preview: hasPreview,
    })
  }
  jobs.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
  return jobs
}

export async function getJobDetail(id) {
  const jobDir = jobDirOf(id)
  const manifest = await readJson(path.join(jobDir, 'manifest.json'))
  if (!manifest) throw new HttpError(404, 'job not found')
  const cfg = await loadConfig()
  const report = await readJson(path.join(jobDir, 'slice', 'report.json'))
  const printStatus = await readJson(path.join(jobDir, 'print', 'status.json'))
  const preflight = await readJson(path.join(jobDir, 'print', 'preflight.json'))

  const inputs = []
  for (const input of manifest.inputs || []) {
    if (!input || input.kind !== 'image' || typeof input.file !== 'string') continue
    try {
      const full = safeSubpath(jobDir, input.file)
      if (await exists(full)) inputs.push({ path: input.file, label: input.name || path.basename(input.file) })
    } catch {
      // ignore unsafe or missing input entries
    }
  }
  const reviewPaths = await scanImages(path.join(jobDir, 'review'))
  const review = []
  for (const full of reviewPaths) {
    const rel = relPath(jobDir, full)
    if (rel) review.push({ path: rel, label: path.basename(full) })
  }
  const previewRel = 'slice/preview.png'
  const preview = (await exists(path.join(jobDir, previewRel))) ? { path: previewRel, label: 'slice preview' } : null

  const gate1 = manifest.gates?.G1 || {}
  let modelRel = null
  if (gate1.status === 'approved' && typeof gate1.file === 'string' && gate1.file) {
    modelRel = gate1.file
  } else {
    modelRel = await resolveG1Candidate(jobDir)
  }
  let modelExists = false
  if (modelRel) {
    try {
      modelExists = await exists(safeSubpath(jobDir, modelRel))
    } catch {
      modelExists = false
    }
  }

  const modelExt = modelRel ? path.extname(modelRel).toLowerCase() : ''
  const artifactSpecs = [
    ['model', modelExists ? modelRel : null, { openable: Boolean(modelRel && OPENABLE_EXTS.has(modelExt)) }],
    ...(modelRel && modelRel.toLowerCase() !== 'final/model.step' ? [['model_step', 'final/model.step', { openable: true }]] : []),
    ...(modelRel && modelRel.toLowerCase() !== 'final/model.sldprt' ? [['model_sldprt', 'final/model.sldprt', { openable: false }]] : []),
    ['project_3mf', 'slice/project/project.3mf', { openable: true }],
    ['print_package', G2_PACKAGE_REL, { openable: true }],
    ['gcode', 'slice/plate_1.gcode', {}],
    ['settings', 'slice/settings/settings.json', {}],
    ['slice_report', 'slice/report.json', {}],
    ['manifest', 'manifest.json', {}],
  ]
  const artifacts = []
  for (const [key, rel, options] of artifactSpecs) {
    if (!rel) continue
    const artifact = normalizeArtifact(jobDir, key, rel, options)
    if (artifact && (await exists(artifact.absPath))) artifacts.push(await fillArtifact(artifact))
  }
  for (const rel of ['review/report.md', 'review/health_report.json', 'review/health_report.md']) {
    if (await exists(safeSubpath(jobDir, rel))) {
      const artifact = normalizeArtifact(jobDir, 'review_report', rel, { download: true })
      if (artifact) artifacts.push(await fillArtifact(artifact))
    }
  }

  const modelArtifact = artifacts.find((artifact) => artifact.key === 'model') || null
  const model = modelArtifact
    ? {
        path: modelArtifact.path,
        absPath: modelArtifact.absPath,
        bytes: modelArtifact.bytes,
        sha256: await sha256File(modelArtifact.absPath),
      }
    : null
  const packageAbs = safeSubpath(jobDir, G2_PACKAGE_REL)
  const packageExists = await exists(packageAbs)
  const packageSha = packageExists ? await sha256File(packageAbs) : null
  const reportSha = report?.print?.package_sha256 || null
  const packageInfo = {
    path: G2_PACKAGE_REL,
    absPath: packageAbs,
    exists: packageExists,
    bytes: packageExists ? await fileSize(packageAbs) : null,
    sha256: packageSha,
    report_sha256: reportSha,
    matches_report: Boolean(packageSha && reportSha && packageSha === reportSha),
    adopted: report?.adopted_package || null,
    stats_note: report?.print?.stats_note || null,
  }
  const modelSource = await modelSourceState(jobDir, manifest)

  return {
    job: manifest,
    slice: report || null,
    material: currentMaterial(cfg, manifest),
    material_options: materialOptions(cfg),
    images: { inputs, review, preview },
    // The workbench file list is intentionally limited to CAD sources, 3MF and
    // STL. G-code/settings/reports/manifest still live in the job folder and can
    // be opened with "打开任务目录".
    artifacts: artifacts.filter((artifact) => VISIBLE_ARTIFACT_KEYS.has(artifact.key)),
    model,
    model_source: modelSource,
    package: packageInfo,
    print_status: printStatus || null,
    preflight: preflight || null,
    job_dir: jobDir,
  }
}

/**
 * Read-only SOLIDWORKS dirty-state probe for the selected job. It never starts
 * SOLIDWORKS and never modifies the model; it only lets the reviewer see
 * "unsaved edit" for a document they have open.
 */
export async function getSolidWorksDocStatus(jobId) {
  const id = assertJobId(jobId)
  const jobDir = jobDirOf(id)
  if (!(await exists(safeSubpath(jobDir, MODEL_SOURCE_PATHS.sldprt)))) {
    return { has_source: false, running: false, open: false, dirty: false }
  }
  try {
    const { stdout } = await execFileAsync(PYTHON, [SW_STATUS, '--job', id], {
      cwd: AI3D_ROOT,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      timeout: 15000,
      maxBuffer: 64 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    const last = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || '{}'
    const parsed = JSON.parse(last)
    return {
      has_source: true,
      running: Boolean(parsed.running),
      open: Boolean(parsed.open),
      dirty: Boolean(parsed.dirty),
      error: parsed.error || null,
    }
  } catch (error) {
    return {
      has_source: true,
      running: false,
      open: false,
      dirty: false,
      error: String(error?.stderr || error?.message || error),
    }
  }
}

function probePort(host, port, timeout = 700) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    const done = (value) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(timeout)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

async function readBambuVersion() {
  try {
    const text = await fs.readFile(BAMBU_CONF, 'utf8')
    const match = text.match(/"header"\s*:\s*"BambuStudio\s+([^"]+)"/)
    return match ? match[1] : null
  } catch {
    return null
  }
}

function parseGatewayJson(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(lines[index])
      if (parsed && typeof parsed === 'object') return parsed
    } catch {
      // keep looking for a JSON line
    }
  }
  return null
}

async function runPrintGateway(args, { timeout = 120000 } = {}) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, [PRINT_GATEWAY, ...args], {
      cwd: AI3D_ROOT,
      env,
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    const data = parseGatewayJson(stdout) || { ok: true, stdout: String(stdout || '').trim() }
    return {
      ...data,
      ok: data.ok !== false,
      stdout: String(stdout || '').trim(),
      stderr: String(stderr || '').trim(),
      message: data.error || data.message || '',
    }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    const data = parseGatewayJson(stdout) || {}
    return {
      ...data,
      ok: false,
      code: typeof error?.code === 'number' ? error.code : null,
      stdout,
      stderr,
      message: data.error || data.message || stderr || stdout || String(error?.message || error),
    }
  }
}

async function gatewayInfo() {
  const cfg = await loadConfig()
  const env = await loadEnv()
  const printer = cfg.printer || {}
  const ip = env[printer.ip_env || 'BAMBU_IP'] || printer.ip || null
  const serialConfigured = Boolean(env[printer.serial_env || 'BAMBU_SN'] || printer.serial)
  const accessConfigured = Boolean(env[printer.access_code_env || 'BAMBU_ACCESS_CODE'])
  const mode = printer.mode || null
  const scriptReady = await exists(PRINT_GATEWAY)
  const configReady = Boolean(ip && serialConfigured && accessConfigured)
  const available = Boolean(scriptReady && mode === 'A' && configReady)
  let reason = null
  if (!scriptReady) reason = 'gateway_script_missing'
  else if (!configReady) reason = 'printer_not_configured'
  else if (mode !== 'A') reason = 'mode_not_a'
  return {
    available,
    mode,
    ip,
    ip_configured: Boolean(ip),
    serial_configured: serialConfigured,
    access_code_configured: accessConfigured,
    script_ready: scriptReady,
    reason,
    note: available
      ? 'G3 放行后会自动上传打印包并开始打印；Bambu Studio/Handy 不要同时占用打印机本地连接。'
      : reason === 'printer_not_configured'
        ? '请先填写并保存打印机 IP / 序列号 / access code。'
        : reason === 'mode_not_a'
          ? '当前是方案 B（手动发送）；选择方案 A 后启用自动发送。'
          : '打印网关脚本缺失。',
  }
}

export async function getPrinterStatus() {
  const cfg = await loadConfig()
  const env = await loadEnv()
  const printer = cfg.printer || {}
  const ipEnv = printer.ip_env || 'BAMBU_IP'
  const serialEnv = printer.serial_env || 'BAMBU_SN'
  const codeEnv = printer.access_code_env || 'BAMBU_ACCESS_CODE'
  const ip = env[ipEnv] || printer.ip || null
  const mode = printer.mode || null
  const reachable = ip
    ? {
        mqtt_8883: await probePort(ip, 8883),
        ftps_990: await probePort(ip, 990),
      }
    : null
  const pathConfig = cfg.paths || {}
  const blender = pathConfig.blender && (await exists(pathConfig.blender))
  const bambuExe = pathConfig.bambu_studio || 'D:/拓竹/Bambu Studio/bambu-studio.exe'
  const solidworks = pathConfig.solidworks || 'C:/Program Files/SOLIDWORKS Corp/SOLIDWORKS/SLDWORKS.exe'
  const gateway = await gatewayInfo()
  return {
    printer: {
      model: printer.model || 'Bambu Lab P1S',
      mode,
      ip: ip || null,
      ip_configured: Boolean(ip),
      serial_configured: Boolean(env[serialEnv] || printer.serial),
      access_code_configured: Boolean(env[codeEnv]),
      reachable,
    },
    gateway,
    tools: {
      bambu_studio: await exists(bambuExe),
      bambu_version: await readBambuVersion(),
      solidworks: await exists(solidworks),
      blender: Boolean(blender),
    },
    cloud: {
      consent: cfg.modeling?.cloud_upload_consent === true,
      tencent_tokenhub_key: Boolean(env[cfg.modeling?.api_key_env?.tencent_tokenhub || 'TENCENT_TOKENHUB_API_KEY']),
      tripo_key: Boolean(env[cfg.modeling?.api_key_env?.tripo || 'TRIPO_API_KEY']),
    },
    updated_at: new Date().toISOString(),
  }
}

export async function getImage(id, relative) {
  const jobDir = jobDirOf(id)
  const { abs, ext } = await realFileInside(jobDir, relative)
  const type = IMAGE_TYPES.get(ext)
  if (!type) throw new HttpError(400, 'unsupported image type')
  try {
    const bytes = await fs.readFile(abs)
    return { bytes, contentType: type, name: path.basename(abs) }
  } catch {
    throw new HttpError(404, 'image not found')
  }
}

export async function getFile(id, relative) {
  const jobDir = jobDirOf(id)
  const { abs, ext } = await realFileInside(jobDir, relative)
  if (!FILE_EXTS.has(ext)) throw new HttpError(400, 'unsupported file type')
  try {
    const bytes = await fs.readFile(abs)
    return { bytes, contentType: 'application/octet-stream', name: path.basename(abs) }
  } catch {
    throw new HttpError(404, 'file not found')
  }
}

async function runJobctl(args) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, [JOBCTL, ...args], {
      cwd: AI3D_ROOT,
      env,
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    return {
      ok: false,
      code: typeof error?.code === 'number' ? error.code : null,
      stdout,
      stderr,
      message: stderr || stdout || String(error?.message || error),
    }
  }
}

async function runSlice(jobId, materialId = null) {
  const { id, manifest: initialManifest } = await loadJobForAction(jobId)
  let manifest = initialManifest
  const cfg = await loadConfig()
  if (activeSlices.has(id)) throw new HttpError(409, 'slicing is already running for this job')
  if (materialId) {
    const wanted = findMaterialOption(cfg, materialId)
    if (!wanted) {
      const available = materialOptions(cfg).map((m) => m.id).join(', ')
      throw new HttpError(400, `unknown material '${materialId}'; available: ${available}`)
    }
    const active = currentMaterial(cfg, manifest)
    if (wanted.id.toLowerCase() !== active.id.toLowerCase() || manifest.material_choice?.id !== wanted.id) {
      // Persist the user's selection first; jobctl reopens an existing slice if needed.
      const set = await runJobctl(['set-material', '--job', id, '--material', wanted.id, '--source', 'workbench'])
      if (!set.ok) throw new HttpError(409, set.message || 'failed to save the selected material')
      manifest = (await loadJobForAction(jobId)).manifest
    }
  }
  if (manifest.state !== 'slice_ready') {
    throw new HttpError(409, `job state '${manifest.state}' does not allow slicing`)
  }
  const material = currentMaterial(cfg, manifest)
  // Pick up edits made in SOLIDWORKS (including unsaved in-memory edits) before
  // slicing. If that changed the STL after G1, refuse and make the user re-review.
  const auto = await autoSyncSource(id)
  if (!auto.ok) {
    throw new HttpError(409, auto.message || 'failed to re-export the modified SolidWorks source')
  }
  const refreshed = await loadJobForAction(id)
  await assertSourceCurrent(id, refreshed.manifest)
  activeSlices.add(id)
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, [SLICE_PACK, '--job', id, '--filament', material.preset], {
      cwd: AI3D_ROOT,
      env,
      timeout: 360000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    return { ok: false, code: typeof error?.code === 'number' ? error.code : null, stdout, stderr, message: stderr || stdout || String(error?.message || error) }
  } finally {
    activeSlices.delete(id)
  }
}

async function runOpenSolidWorks(filePath) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, [SW_OPEN, filePath], {
      cwd: AI3D_ROOT,
      env,
      timeout: 240000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    return {
      ok: false,
      code: typeof error?.code === 'number' ? error.code : null,
      stdout,
      stderr,
      message: stderr || stdout || String(error?.message || error),
    }
  }
}

async function runSolidWorksSync(jobId, { auto = false } = {}) {
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  const args = [SW_SYNC, '--job', jobId]
  if (auto) args.push('--auto')
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, args, {
      cwd: AI3D_ROOT,
      env,
      timeout: 240000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    return {
      ok: false,
      code: typeof error?.code === 'number' ? error.code : null,
      stdout,
      stderr,
      message: stderr || stdout || String(error?.message || error),
    }
  }
}

async function autoSyncSource(jobId) {
  const jobDir = jobDirOf(jobId)
  if (!(await exists(safeSubpath(jobDir, MODEL_SOURCE_PATHS.sldprt)))) {
    return { ok: true, synced: false, stdout: '', stderr: '' }
  }
  const result = await runSolidWorksSync(jobId, { auto: true })
  return { ...result, synced: Boolean(result.ok && /^SYNCED\b/m.test(result.stdout || '')) }
}

async function assertSourceCurrent(jobId, manifest) {
  const source = await modelSourceState(jobDirOf(jobId), manifest)
  if (manifest.gates?.G1?.status === 'approved') {
    if (source.g1_stale) {
      throw new HttpError(409, 'model changed after G1 approval; reopen G1 and review the modified model')
    }
    if (['sldprt_modified', 'both_modified', 'stl_missing'].includes(source.status)) {
      throw new HttpError(409, 'SolidWorks source/model changed after G1 approval; reopen G1 and review the modified model')
    }
  }
  return source
}

async function loadJobForAction(jobId) {
  const id = assertJobId(jobId)
  const jobDir = jobDirOf(id)
  const manifest = await readJson(path.join(jobDir, 'manifest.json'))
  if (!manifest) throw new HttpError(404, 'job not found')
  return { id, jobDir, manifest }
}

/**
 * Resolve the exact file/hash the next G1 or G2 approval would bind.
 * G1 mirrors jobctl.pick_g1_file(); G2 mirrors jobctl's default print package and
 * additionally requires it to match the slice report that the reviewer saw.
 */
async function resolveApprovalEvidence(jobId, gate) {
  const { jobDir } = await loadJobForAction(jobId)
  if (gate === 'G1') {
    const file = await resolveG1Candidate(jobDir)
    if (!file) {
      throw new HttpError(409, 'no model file found for G1 (final/model.stl|.3mf|.step|.stp|.sldprt|.sldasm, or a single file in final/)')
    }
    const sha256 = await sha256File(safeSubpath(jobDir, file))
    if (!sha256) throw new HttpError(409, 'model file is unreadable')
    return { file, sha256 }
  }
  if (gate === 'G2') {
    const file = G2_PACKAGE_REL
    const abs = safeSubpath(jobDir, file)
    if (!(await exists(abs))) throw new HttpError(409, 'print package missing: print/job.gcode.3mf')
    const sha256 = await sha256File(abs)
    if (!sha256) throw new HttpError(409, 'print package is unreadable')
    const report = await readJson(path.join(jobDir, 'slice', 'report.json'))
    if (!report) throw new HttpError(409, 'slice report is missing; re-slice before G2 approval')
    const reportSha = report?.print?.package_sha256
    if (!reportSha || reportSha !== sha256) {
      throw new HttpError(409, 'print package differs from the slice report; re-slice before G2 approval')
    }
    return { file, sha256 }
  }
  return null
}

async function openInBambu(jobId, relative) {
  const { id, jobDir, manifest } = await loadJobForAction(jobId)
  if (activeSlices.has(id) || manifest.state === 'slicing') {
    throw new HttpError(409, 'slicing is in progress; wait for it to finish before opening Bambu Studio')
  }
  const { abs, ext } = await realFileInside(jobDir, relative)
  if (!OPENABLE_EXTS.has(ext)) throw new HttpError(400, 'file cannot be opened in Bambu Studio')
  const cfg = await loadConfig()
  const exe = cfg.paths?.bambu_studio || 'D:/拓竹/Bambu Studio/bambu-studio.exe'
  if (!(await exists(exe))) throw new HttpError(503, 'Bambu Studio executable not found')
  const child = spawn(exe, [abs], { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', () => {})
  child.unref()
  return { ok: true, message: `已请求在 Bambu Studio 打开：${relative}`, job: id, file: relative }
}

async function openInSolidWorks(jobId, relative) {
  const { id, jobDir, manifest } = await loadJobForAction(jobId)
  if (activeSlices.has(id) || manifest.state === 'slicing') {
    throw new HttpError(409, 'slicing is in progress; wait for it to finish before opening SolidWorks')
  }
  const { abs, ext } = await realFileInside(jobDir, relative)
  if (!['.sldprt', '.sldasm', '.step', '.stp'].includes(ext)) {
    throw new HttpError(400, 'file cannot be opened in SolidWorks')
  }
  if (!(await exists(SW_OPEN))) throw new HttpError(503, 'SolidWorks opener script not found')
  const result = await runOpenSolidWorks(abs)
  return { ...result, action: 'open-solidworks', jobId: id, file: relative }
}

async function openFolder(jobId) {
  const { id, jobDir } = await loadJobForAction(jobId)
  if (process.platform !== 'win32') throw new HttpError(501, 'open-folder is only implemented on Windows')
  const child = spawn('explorer.exe', [jobDir], { detached: true, stdio: 'ignore' })
  child.on('error', () => {})
  child.unref()
  return { ok: true, message: `已打开任务目录：${jobDir}`, job: id }
}

async function savePrinterConfig(input) {
  const mode = input.mode === 'B' ? 'B' : input.mode === 'A' ? 'A' : ''
  if (!mode) throw new HttpError(400, 'mode must be A or B')
  const ip = typeof input.ip === 'string' ? input.ip.trim() : ''
  const serial = typeof input.serial === 'string' ? input.serial.trim() : ''
  const accessCode = typeof input.access_code === 'string' ? input.access_code.trim() : ''
  if (!(await exists(CONFIGURE_PRINTER))) throw new HttpError(503, 'printer configuration helper not found')
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  if (accessCode) env.AI3D_PRINTER_ACCESS_CODE = accessCode
  else delete env.AI3D_PRINTER_ACCESS_CODE
  try {
    const { stdout, stderr } = await execFileAsync(
      PYTHON,
      [CONFIGURE_PRINTER, '--mode', mode, '--ip', ip, '--serial', serial],
      { cwd: AI3D_ROOT, env, timeout: 30000, maxBuffer: 128 * 1024, windowsHide: true, encoding: 'utf8' },
    )
    const data = parseGatewayJson(stdout) || { ok: true }
    return { ...data, ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    const data = parseGatewayJson(stdout) || {}
    const message = String(data.error || stderr || stdout || error?.message || error).replace(/^ERROR:\s*/i, '')
    throw new HttpError(400, message)
  }
}

async function testPrinter() {
  const result = await runPrintGateway(['probe'], { timeout: 30000 })
  return { ...result, action: 'test-printer' }
}

async function importPrinterFromBambu() {
  if (!(await exists(IMPORT_BAMBU))) throw new HttpError(503, 'Bambu Studio import helper not found')
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON, [IMPORT_BAMBU], {
      cwd: AI3D_ROOT,
      env,
      timeout: 30000,
      maxBuffer: 128 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    })
    const data = parseGatewayJson(stdout) || { ok: true }
    return { ...data, ok: true, action: 'import-printer', stderr: String(stderr || '').trim() }
  } catch (error) {
    const stdout = String(error?.stdout || '').trim()
    const stderr = String(error?.stderr || '').trim()
    const data = parseGatewayJson(stdout) || {}
    const message = String(data.error || stderr || stdout || error?.message || error).replace(/^ERROR:\s*/i, '')
    throw new HttpError(400, message)
  }
}

/**
 * Upload the G3-approved print package and start it. G3 must already be
 * approved; this function never approves any gate. On success the job moves to
 * `printing`; on failure it stays `printing_authorized` so the user can retry.
 */
async function executePrintSend(jobId) {
  const { id, manifest } = await loadJobForAction(jobId)
  if (activeSlices.has(id) || manifest.state === 'slicing') {
    throw new HttpError(409, 'slicing is in progress; wait before sending to the printer')
  }
  if (manifest.state !== 'printing_authorized') {
    throw new HttpError(409, `auto-send requires state 'printing_authorized'; current state is '${manifest.state}'`)
  }
  if (manifest.gates?.G3?.status !== 'approved') {
    throw new HttpError(409, 'G3 is not approved; refusing to send')
  }
  const gateway = await gatewayInfo()
  if (!gateway.available) {
    throw new HttpError(409, `auto-send is not ready: ${gateway.note || gateway.reason || 'printer not configured'}`)
  }
  const verify = await runJobctl(['verify', '--job', id])
  if (!verify.ok) {
    return { ...verify, ok: false, action: 'send-print', jobId: id, message: verify.message || 'G1/G2/G3 verification failed' }
  }
  const result = await runPrintGateway(['send', '--job', id], { timeout: 240000 })
  if (!result.ok) return { ...result, action: 'send-print', jobId: id }
  const stateResult = await runJobctl(['state', '--job', id, '--to', 'printing'])
  if (!stateResult.ok) {
    return {
      ...result,
      ok: false,
      action: 'send-print',
      jobId: id,
      message: `打印已发送，但任务状态更新失败：${stateResult.message || 'state update failed'}`,
    }
  }
  return { ...result, action: 'send-print', jobId: id, state: 'printing' }
}

export async function runAction(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'invalid request body')
  const action = typeof input.action === 'string' ? input.action : ''
  if (!action) throw new HttpError(400, 'action is required')
  if (action === 'save-printer') return await savePrinterConfig(input)
  if (action === 'test-printer') return await testPrinter()
  if (action === 'import-printer') return await importPrinterFromBambu()
  if (!input.jobId) throw new HttpError(400, 'jobId is required')
  const jobId = assertJobId(input.jobId)
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 1000) : ''

  const loadMutable = async () => {
    const { manifest } = await loadJobForAction(jobId)
    if (activeSlices.has(jobId) || manifest.state === 'slicing') {
      throw new HttpError(409, 'slicing is in progress; wait for it to finish')
    }
    return manifest
  }

  if (action === 'approve') {
    const gate = typeof input.gate === 'string' ? input.gate : ''
    if (!['G1', 'G2', 'G3'].includes(gate)) throw new HttpError(400, 'gate must be G1, G2 or G3')
    if (gate === 'G3') {
      if (input.confirm !== true) throw new HttpError(400, 'G3 requires explicit confirmation')
      const preflight = input.preflight
      const required = ['bed', 'material', 'nozzle', 'gates']
      if (input.autoSend === true) required.push('printer')
      if (!preflight || typeof preflight !== 'object' || required.some((key) => preflight[key] !== true)) {
        throw new HttpError(400, 'G3 requires a completed preflight attestation')
      }
    }
    let manifest = await loadMutable()
    const expectedState = { G1: 'model_review', G2: 'slice_review', G3: 'ready_to_print' }[gate]
    if (manifest.state !== expectedState) {
      throw new HttpError(409, `gate ${gate} requires state '${expectedState}'; current state is '${manifest.state}'`)
    }
    let evidence = null
    let autoSynced = false
    if (gate === 'G1') {
      const before = await modelSourceState(jobDirOf(jobId), manifest)
      if (before.status === 'both_modified') {
        throw new HttpError(409, 'both the SolidWorks source and the STL changed; use "以 SolidWorks 源文件为准重新导出" or resolve the files before approving G1')
      }
      if (before.status === 'stl_missing') {
        throw new HttpError(409, 'STL is missing; cannot approve G1')
      }
      if (before.status === 'sldprt_modified' && input.syncSource !== true) {
        throw new HttpError(409, 'SolidWorks source changed; refresh the page and confirm approving the modified source')
      }
      if (input.syncSource === true) {
        const inputFile = typeof input.file === 'string' ? input.file : ''
        const inputSha = typeof input.sha256 === 'string' ? input.sha256.toLowerCase() : ''
        if (
          !before.sldprt.exists
          || inputFile.toLowerCase() !== before.sldprt.path.toLowerCase()
          || inputSha !== String(before.sldprt.sha256 || '').toLowerCase()
        ) {
          throw new HttpError(409, 'reviewed SolidWorks source is stale; refresh and confirm again')
        }
      }
      // Capture saved OR unsaved SolidWorks edits before binding G1. If no
      // SLDPRT exists this is a no-op.
      const auto = await autoSyncSource(jobId)
      if (!auto.ok) {
        throw new HttpError(409, auto.message || 'failed to re-export the modified SolidWorks source')
      }
      autoSynced = auto.synced
      const refreshed = await loadJobForAction(jobId)
      manifest = refreshed.manifest
      const after = await modelSourceState(refreshed.jobDir, manifest)
      if (['both_modified', 'sldprt_modified', 'stl_missing'].includes(after.status)) {
        throw new HttpError(409, `cannot approve G1 while the model source is '${after.status}'`)
      }
      evidence = await resolveApprovalEvidence(jobId, 'G1')
      // Normal approval must match the reviewed STL hash. When auto-sync just
      // re-exported the modified source (or the reviewer explicitly approved the
      // modified source), bind the freshly exported STL instead of the old stamp.
      if (!autoSynced && input.syncSource !== true) {
        const inputFile = typeof input.file === 'string' ? input.file : ''
        const inputSha = typeof input.sha256 === 'string' ? input.sha256.toLowerCase() : ''
        if (inputFile !== evidence.file || inputSha !== evidence.sha256) {
          throw new HttpError(409, 'reviewed evidence for G1 is stale (file changed or selection moved); refresh and review again')
        }
      }
    } else {
      // Before G2/G3, pick up any later SolidWorks edits and block stale G1.
      const auto = await autoSyncSource(jobId)
      if (!auto.ok) {
        throw new HttpError(409, auto.message || 'failed to re-export the modified SolidWorks source')
      }
      const refreshed = await loadJobForAction(jobId)
      manifest = refreshed.manifest
      await assertSourceCurrent(jobId, manifest)
      if (gate === 'G2') {
        if (typeof input.file !== 'string' || typeof input.sha256 !== 'string') {
          throw new HttpError(400, 'G2 requires the displayed file and sha256 evidence')
        }
        evidence = await resolveApprovalEvidence(jobId, 'G2')
        if (input.file !== evidence.file || input.sha256.toLowerCase() !== evidence.sha256) {
          throw new HttpError(409, 'reviewed evidence for G2 is stale (file changed or selection moved); refresh and review again')
        }
      }
    }
    let effectiveNote = note
    if (gate === 'G3') {
      const attestation = `preflight[bed,material,nozzle,gates]=confirmed@${new Date().toISOString()} source=workbench`
      effectiveNote = [note, attestation].filter(Boolean).join(' | ')
    }
    const args = ['approve', '--job', jobId, '--gate', gate, '--note', effectiveNote]
    if (evidence) args.push('--file', evidence.file)
    const result = await runJobctl(args)
    if (result.ok && evidence) {
      const { manifest: updated } = await loadJobForAction(jobId)
      const bound = updated.gates?.[gate]
      const samePath = typeof bound?.file === 'string' && bound.file.toLowerCase() === evidence.file.toLowerCase()
      if (!samePath || bound?.sha256 !== evidence.sha256) {
        return {
          ...result,
          ok: false,
          message: `gate ${gate} bound a different file or hash than reviewed; refresh and verify before continuing`,
          action,
          jobId,
          gate,
        }
      }
    }
    if (result.ok && gate === 'G3' && input.autoSend === true) {
      try {
        const sent = await executePrintSend(jobId)
        if (sent.ok) {
          return { ...result, action, jobId, gate, auto_sent: true, print: sent }
        }
        return {
          ...result,
          ok: false,
          gate_approved: true,
          auto_sent: false,
          message: `G3 已放行，但自动发送失败：${sent.message || 'unknown error'}`,
          action,
          jobId,
          gate,
          print: sent,
        }
      } catch (error) {
        return {
          ...result,
          ok: false,
          gate_approved: true,
          auto_sent: false,
          message: `G3 已放行，但自动发送失败：${error instanceof Error ? error.message : String(error)}`,
          action,
          jobId,
          gate,
        }
      }
    }
    return { ...result, action, jobId, gate }
  }

  if (action === 'request-changes') {
    const gate = typeof input.gate === 'string' ? input.gate : ''
    if (!['G1', 'G2', 'G3'].includes(gate)) throw new HttpError(400, 'gate must be G1, G2 or G3')
    const changeNote = typeof input.note === 'string' ? input.note.trim().slice(0, 1000) : ''
    if (!changeNote) throw new HttpError(400, '修改意见不能为空')
    const manifest = await loadMutable()
    const expected = { G1: 'model_review', G2: 'slice_review', G3: 'ready_to_print' }[gate]
    if (manifest.state !== expected) {
      throw new HttpError(409, `gate ${gate} change request requires state '${expected}'; current state is '${manifest.state}'`)
    }
    if (manifest.gates?.[gate]?.status === 'approved') {
      throw new HttpError(409, `${gate} is already approved; reopen it before requesting changes`)
    }
    const feedback = await runJobctl(['feedback', '--job', jobId, '--gate', gate, '--note', changeNote])
    if (!feedback.ok) return { ...feedback, action, jobId, gate }
    let after = (await loadJobForAction(jobId)).manifest
    let reopened = false
    if (gate === 'G2' && after.state === 'slice_review') {
      const reopenResult = await runJobctl(['reopen', '--job', jobId, '--stage', 'slice'])
      if (!reopenResult.ok) {
        return {
          ...feedback,
          ok: false,
          message: `修改意见已记录，但退回切片失败：${reopenResult.message || 'reopen failed'}`,
          action,
          jobId,
          gate,
        }
      }
      after = (await loadJobForAction(jobId)).manifest
      reopened = true
    }
    // A concise material change (e.g. "换成PLA材料") is applied inside
    // jobctl feedback, which may already have reopened the stale slice.
    if (after.state === 'slice_ready') reopened = true
    return {
      ...feedback,
      action,
      jobId,
      gate,
      reopened,
      state: after.state,
      material: after.material_choice || currentMaterial(await loadConfig(), after),
    }
  }

  if (action === 'reopen') {
    const stage = typeof input.stage === 'string' ? input.stage : ''
    if (!['model', 'slice', 'print'].includes(stage)) throw new HttpError(400, 'stage must be model, slice or print')
    const manifest = await loadMutable()
    if (manifest.state === 'printing') throw new HttpError(409, 'a print is being tracked; finish or cancel it before reopening')
    const allowed = {
      model: { states: REOPEN_MODEL_STATES, gate: 'G1' },
      slice: { states: REOPEN_SLICE_STATES, gate: 'G2' },
      print: { states: new Set(['printing_authorized']), gate: 'G3' },
    }[stage]
    if (!allowed.states.has(manifest.state)) {
      throw new HttpError(409, `reopen ${stage} is not allowed in state '${manifest.state}'`)
    }
    if (stage === 'slice' && manifest.state === 'slice_review') {
      // A G2 rework keeps G1 valid; jobctl still verifies G1 before resetting G2/G3.
      if (manifest.gates?.G1?.status !== 'approved') throw new HttpError(409, 'G1 is not approved')
    } else if (manifest.gates?.[allowed.gate]?.status !== 'approved') {
      throw new HttpError(409, `${allowed.gate} is not approved`)
    }
    const result = await runJobctl(['reopen', '--job', jobId, '--stage', stage])
    return { ...result, action, jobId, stage }
  }

  if (action === 'state') {
    const target = typeof input.target === 'string' ? input.target : ''
    if (!MANAGED_STATES.has(target)) throw new HttpError(400, 'target state is not allowed from the workbench')
    const manifest = await loadMutable()
    if (target === 'printing' && manifest.state !== 'printing_authorized') {
      throw new HttpError(409, `marking printing requires state 'printing_authorized'; current state is '${manifest.state}'`)
    }
    if ((target === 'done' || target === 'failed') && manifest.state !== 'printing') {
      throw new HttpError(409, `target '${target}' requires state 'printing'; current state is '${manifest.state}'`)
    }
    if (target === 'cancelled' && ['slicing', 'done', 'failed', 'cancelled'].includes(manifest.state)) {
      throw new HttpError(409, `cannot cancel in state '${manifest.state}'`)
    }
    if (target === 'printing') {
      const auto = await autoSyncSource(jobId)
      if (!auto.ok) {
        throw new HttpError(409, auto.message || 'failed to re-export the modified SolidWorks source')
      }
      const refreshed = await loadJobForAction(jobId)
      await assertSourceCurrent(jobId, refreshed.manifest)
    }
    const result = await runJobctl(['state', '--job', jobId, '--to', target])
    return { ...result, action, jobId, target }
  }

  if (action === 'undo') {
    await loadMutable()
    const result = await runJobctl(['undo', '--job', jobId])
    return { ...result, action, jobId }
  }

  if (action === 'sync-model') {
    const manifest = await loadMutable()
    if (!SYNCABLE_STATES.has(manifest.state)) {
      throw new HttpError(409, `cannot re-export the SolidWorks source in state '${manifest.state}'`)
    }
    if (!(await exists(safeSubpath(jobDirOf(jobId), MODEL_SOURCE_PATHS.sldprt)))) {
      throw new HttpError(409, 'SolidWorks source missing: final/model.sldprt')
    }
    const g1Approved = manifest.gates?.G1?.status === 'approved'
    const result = await runSolidWorksSync(jobId, { auto: false })
    if (!result.ok) return { ...result, action, jobId }
    if (g1Approved) {
      const reopen = await runJobctl(['reopen', '--job', jobId, '--stage', 'model'])
      if (!reopen.ok) {
        return { ...result, ok: false, message: reopen.message || 'source re-exported, but reopening G1 failed', action, jobId }
      }
      return { ...result, action, jobId, reopened: true }
    }
    return { ...result, action, jobId }
  }

  if (action === 'slice') {
    await loadJobForAction(jobId)
    const materialId = typeof input.material === 'string' && input.material.trim() ? input.material.trim() : null
    const result = await runSlice(jobId, materialId)
    return { ...result, action, jobId }
  }

  if (action === 'set-material') {
    await loadMutable()
    const materialValue = typeof input.material === 'string' ? input.material.trim() : ''
    if (!materialValue) throw new HttpError(400, 'material is required')
    const cfg = await loadConfig()
    if (!findMaterialOption(cfg, materialValue)) {
      const available = materialOptions(cfg).map((m) => m.id).join(', ')
      throw new HttpError(400, `unknown material '${materialValue}'; available: ${available}`)
    }
    const result = await runJobctl([
      'set-material', '--job', jobId, '--material', materialValue,
      '--source', typeof input.source === 'string' ? input.source : 'workbench',
    ])
    return { ...result, action, jobId }
  }

  if (action === 'adopt-package') {
    const manifest = await loadMutable()
    if (manifest.state !== 'slice_review') {
      throw new HttpError(409, `adopting a modified print package requires state 'slice_review'; current state is '${manifest.state}'`)
    }
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 500) : ''
    const result = await runJobctl(['adopt-package', '--job', jobId, ...(note ? ['--note', note] : [])])
    return { ...result, action, jobId }
  }

  if (action === 'send-print') {
    return await executePrintSend(jobId)
  }

  if (action === 'print-status') {
    const manifest = await loadMutable()
    if (!['printing', 'printing_authorized'].includes(manifest.state)) {
      return { ok: true, skipped: true, action, jobId, state: manifest.state }
    }
    const gateway = await gatewayInfo()
    if (!gateway.available) {
      throw new HttpError(409, `print status requires auto-send readiness: ${gateway.note || gateway.reason || 'printer not configured'}`)
    }
    const result = await runPrintGateway(['status', '--job', jobId], { timeout: 60000 })
    if (!result.ok) return { ...result, action, jobId }
    const live = result.live || null
    let transitioned = null
    if (live && result.matches_job) {
      const gs = String(live.gcode_state || '').toUpperCase()
      if (manifest.state === 'printing_authorized' && ['PREPARE', 'RUNNING', 'PAUSE', 'SLICING'].includes(gs)) {
        const stateResult = await runJobctl(['state', '--job', jobId, '--to', 'printing'])
        if (stateResult.ok) transitioned = 'printing'
      } else if (manifest.state === 'printing') {
        if (gs === 'FINISH') {
          const stateResult = await runJobctl(['state', '--job', jobId, '--to', 'done'])
          if (stateResult.ok) transitioned = 'done'
        } else if (gs === 'FAILED') {
          const stateResult = await runJobctl(['state', '--job', jobId, '--to', 'failed'])
          if (stateResult.ok) transitioned = 'failed'
        }
      }
    }
    return { ...result, action, jobId, transitioned, state: transitioned || manifest.state }
  }

  if (action === 'print-control') {
    const command = typeof input.command === 'string' ? input.command : ''
    if (!['pause', 'resume', 'stop', 'clear-error'].includes(command)) {
      throw new HttpError(400, 'command must be pause, resume, stop or clear-error')
    }
    const manifest = await loadMutable()
    if (['pause', 'resume', 'stop'].includes(command) && manifest.state !== 'printing') {
      throw new HttpError(409, `printer control '${command}' requires state 'printing'; current state is '${manifest.state}'`)
    }
    if (command === 'clear-error' && !['printing', 'printing_authorized', 'failed'].includes(manifest.state)) {
      throw new HttpError(409, `clear-error is not available in state '${manifest.state}'`)
    }
    if (command === 'stop' && input.confirm !== true) {
      throw new HttpError(400, 'stop requires explicit confirmation')
    }
    const gateway = await gatewayInfo()
    if (!gateway.available) {
      throw new HttpError(409, `printer control requires auto-send readiness: ${gateway.note || gateway.reason || 'printer not configured'}`)
    }
    const args = ['control', '--job', jobId, '--command', command]
    if (command === 'stop') args.push('--confirm', 'stop')
    const result = await runPrintGateway(args, { timeout: 120000 })
    if (!result.ok) return { ...result, action, jobId, command }
    if (command === 'stop') {
      const stateResult = await runJobctl(['state', '--job', jobId, '--to', 'cancelled'])
      if (!stateResult.ok) {
        return {
          ...result,
          ok: false,
          action,
          jobId,
          command,
          message: `停止指令已发送，但任务状态更新失败：${stateResult.message || 'state update failed'}`,
        }
      }
      return { ...result, action, jobId, command, state: 'cancelled' }
    }
    return { ...result, action, jobId, command }
  }

  if (action === 'open-bambu') {
    const file = typeof input.file === 'string' ? input.file : ''
    if (!file) throw new HttpError(400, 'file is required')
    return await openInBambu(jobId, file)
  }

  if (action === 'open-solidworks') {
    const file = typeof input.file === 'string' ? input.file : ''
    if (!file) throw new HttpError(400, 'file is required')
    return await openInSolidWorks(jobId, file)
  }

  if (action === 'open-folder') {
    return await openFolder(jobId)
  }

  throw new HttpError(400, 'unknown action')
}
