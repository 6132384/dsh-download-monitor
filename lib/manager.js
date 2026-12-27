/**
 * In-process, observable HTTP(S) downloads for the DSH Download monitor.
 *
 * The manager owns no transport of its own: it reads the live Map through
 * snapshot() and the viewer polls the Host route registered in index.js.
 * Nothing here is written to disk except the downloaded file itself.
 */
import { existsSync, promises as fs, statSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export const ACTIVE_STATUSES = new Set(['starting', 'downloading'])

class DownloadCancelledError extends Error {
  constructor(message = 'cancelled') {
    super(message)
    this.name = 'DownloadCancelledError'
  }
}

class DownloadIdleTimeoutError extends Error {
  constructor(ms) {
    super(`no data received for ${Math.round(ms / 1000)} seconds`)
    this.name = 'DownloadIdleTimeoutError'
  }
}

function redactedUrl(value) {
  const u = new URL(value)
  return u.origin + u.pathname
}

function filenameFromUrl(value) {
  const u = new URL(value)
  let last = ''
  try { last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '') } catch { last = u.pathname.split('/').filter(Boolean).pop() ?? '' }
  last = last.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().replace(/[. ]+$/g, '')
  if (!last || last === '.' || last === '..') last = 'download.bin'
  if (last.length > 180) {
    const ext = extname(last)
    last = last.slice(0, Math.max(1, 180 - ext.length)) + ext.slice(0, 32)
  }
  return last
}

function nonExistingPath(target, overwrite) {
  if (overwrite || !existsSync(target)) return target
  const ext = extname(target)
  const stem = ext ? target.slice(0, -ext.length) : target
  for (let i = 1; i < 10000; i++) {
    const candidate = `${stem} (${i})${ext}`
    if (!existsSync(candidate)) return candidate
  }
  throw new Error(`Could not choose a free file name next to ${target}`)
}

async function writeAll(file, buffer) {
  let offset = 0
  while (offset < buffer.length) {
    const { bytesWritten } = await file.write(buffer, offset, buffer.length - offset, null)
    if (!Number.isFinite(bytesWritten) || bytesWritten <= 0) throw new Error('Could not write downloaded bytes to disk')
    offset += bytesWritten
  }
}

/**
 * Owns active downloads, their measured progress, and a bounded recent history.
 * History is deliberately memory-only: URLs can carry one-time signatures.
 */
export class DownloadManager {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args))
    this.now = options.now ?? (() => Date.now())
    this.maxHistory = options.maxHistory ?? 50
    this.idleTimeoutMs = options.idleTimeoutMs ?? 120_000
    this.records = new Map()
    this.controllers = new Map()
    this.finished = new Map()
    this.disposed = false
  }

  /** Live state for polling. Only redacted URLs and local destination paths leave the Host. */
  snapshot() {
    const now = this.now()
    return {
      version: 1,
      updatedAt: now,
      downloads: [...this.records.values()].map(record => this.#publicRecord(record, now)),
    }
  }

  #publicRecord(record, now = this.now()) {
    const active = ACTIVE_STATUSES.has(record.status)
    const elapsedMs = active ? Math.max(0, now - record.startedAt) : (record.elapsedMs ?? 0)
    let percent = null
    if (record.status === 'completed') percent = 100
    else if (record.total !== null && record.total > 0 && active) percent = Math.min(100, Math.max(0, record.bytes / record.total * 100))
    // A speed is only current while bytes keep arriving. Once a stream goes quiet,
    // fade the last measurement to zero instead of presenting it as live forever.
    // The server computes this on every snapshot, so it also decays without new chunks.
    let reportedSpeed = record.speed
    let stalled = false
    if (record.status === 'downloading') {
      const lastActivity = record.lastProgressAt ?? record.responseAt ?? record.startedAt
      const quietMs = Math.max(0, now - lastActivity)
      if (record.lastProgressAt !== null && quietMs > 1000) {
        reportedSpeed = record.speed * Math.max(0, 1 - (quietMs - 1000) / 2000)
      }
      stalled = quietMs >= 1500
      if (stalled) reportedSpeed = 0
    }
    let etaSeconds = null
    if (active && !stalled && record.total !== null && record.total >= record.bytes && reportedSpeed > 0) {
      etaSeconds = (record.total - record.bytes) / reportedSpeed
    }
    return {
      id: record.id,
      url: record.displayUrl,
      host: record.host,
      name: record.name,
      path: record.targetPath,
      status: record.status,
      bytes: record.bytes,
      total: record.total,
      speed: record.status === 'completed' ? record.speed : active && reportedSpeed > 0 ? reportedSpeed : null,
      percent,
      etaSeconds,
      stalled,
      startedAt: record.startedAt,
      updatedAt: record.updatedAt,
      finishedAt: record.finishedAt,
      elapsedMs,
      error: record.error,
    }
  }

  /**
   * Validate the request, choose a destination, and start downloading immediately.
   * @returns an immutable public snapshot of the new record.
   */
  start(url, { baseDir, path, overwrite = false } = {}) {
    if (this.disposed) throw new Error('Download manager is no longer active')
    if (typeof url !== 'string' || url.trim() === '') throw new TypeError('url must be a non-empty string')
    let parsed
    try { parsed = new URL(url.trim()) } catch { throw new TypeError(`Invalid URL: ${String(url).slice(0, 200)}`) }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new TypeError('Only http:// and https:// URLs are supported')
    const suggested = filenameFromUrl(parsed.href)
    const workingDir = baseDir ? resolve(baseDir) : process.cwd()
    let target
    if (path === undefined || path === null || path === '') {
      target = resolve(workingDir, suggested)
    } else {
      if (typeof path !== 'string') throw new TypeError('path must be a string')
      const raw = path.trim()
      if (!raw) throw new TypeError('path must not be blank')
      const absolute = isAbsolute(raw) ? resolve(raw) : resolve(workingDir, raw)
      let directory = /[\\/]$/.test(raw)
      if (!directory && existsSync(absolute)) {
        try { directory = statSync(absolute).isDirectory() } catch { /* a stat race treats it as a file path */ }
      }
      target = directory ? resolve(absolute, suggested) : absolute
    }
    target = nonExistingPath(target, overwrite === true)
    const id = randomUUID()
    const startedAt = this.now()
    const record = {
      id,
      sourceUrl: parsed.href,
      displayUrl: redactedUrl(parsed.href),
      host: parsed.host,
      name: basename(target),
      targetPath: target,
      partPath: `${target}.${id.slice(0, 8)}.part`,
      status: 'starting',
      bytes: 0,
      total: null,
      speed: 0,
      startedAt,
      updatedAt: startedAt,
      finishedAt: null,
      elapsedMs: null,
      error: null,
      responseAt: null,
      lastProgressAt: null,
    }
    this.records.set(id, record)
    const controller = new AbortController()
    this.controllers.set(id, controller)
    const task = this.#run(record, controller, overwrite === true)
      .then(() => this.#publicRecord(record))
      .catch((error) => {
        // #run normally contains every failure. Keep an unexpected failure observable.
        const now = this.now()
        record.status = 'failed'
        record.error = error instanceof Error ? error.message : String(error)
        record.finishedAt = now
        record.updatedAt = now
        record.elapsedMs = Math.max(0, now - record.startedAt)
        record.speed = 0
        return this.#publicRecord(record)
      })
      .finally(() => {
        this.controllers.delete(id)
        this.#trimHistory()
      })
    this.finished.set(id, task)
    return this.#publicRecord(record)
  }

  /** Resolve a completed, failed, or cancelled download by id. Rejects for an unknown id. */
  wait(id, signal) {
    const task = this.finished.get(id)
    if (!task) return Promise.reject(new Error(`Unknown download id: ${String(id)}`))
    if (!signal) return task
    const abort = () => { this.cancel(id) }
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    return task.finally(() => signal.removeEventListener('abort', abort))
  }

  /** Ask an active download to stop and remove its partial file. Returns false for terminal or unknown ids. */
  cancel(id) {
    const record = this.records.get(id)
    if (!record || !ACTIVE_STATUSES.has(record.status)) return false
    const controller = this.controllers.get(id)
    if (!controller) return false
    controller.abort(new DownloadCancelledError('cancelled by user'))
    return true
  }

  /** Cancel all active downloads and wait for their partial files to be removed. */
  async dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const id of this.controllers.keys()) {
      this.controllers.get(id)?.abort(new DownloadCancelledError('plugin unloaded'))
    }
    await Promise.allSettled([...this.finished.values()])
    this.controllers.clear()
  }

  #trimHistory() {
    const terminal = [...this.records.values()].filter(record => !ACTIVE_STATUSES.has(record.status))
    if (terminal.length <= this.maxHistory) return
    terminal.sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))
    for (const record of terminal.slice(0, terminal.length - this.maxHistory)) {
      this.records.delete(record.id)
      this.finished.delete(record.id)
    }
  }

  async #run(record, controller, overwrite) {
    let file = null
    let idleTimer = null
    let touchIdle = () => {}
    const clearIdle = () => { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null } }
    try {
      touchIdle = () => {
        if (!(this.idleTimeoutMs > 0)) return
        clearIdle()
        idleTimer = setTimeout(() => controller.abort(new DownloadIdleTimeoutError(this.idleTimeoutMs)), this.idleTimeoutMs)
        idleTimer.unref?.()
      }
      touchIdle()
      let response
      try {
        response = await this.fetchImpl(record.sourceUrl, {
          method: 'GET',
          redirect: 'follow',
          headers: { accept: '*/*', 'accept-encoding': 'identity', 'user-agent': 'DSH-Download-Monitor/1.0' },
          signal: controller.signal,
        })
      } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason ?? error
        throw new Error(`Network error: ${error instanceof Error ? error.message : String(error)}`)
      }
      if (!response.ok) {
        let detail = ''
        try { detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 240) } catch { /* body is optional */ }
        const error = new Error(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}${detail ? `: ${detail}` : ''}`)
        error.code = `HTTP_${response.status}`
        throw error
      }
      touchIdle()
      record.status = 'downloading'
      record.responseAt = this.now()
      record.updatedAt = record.responseAt
      const lengthHeader = response.headers.get('content-length')
      const declared = lengthHeader === null ? NaN : Number(lengthHeader)
      if (Number.isFinite(declared) && declared > 0) record.total = declared
      const contentRange = response.headers.get('content-range')
      if (record.total === null && contentRange) {
        const match = /\/(\d+)$/.exec(contentRange)
        if (match) {
          const rangeTotal = Number(match[1])
          if (Number.isFinite(rangeTotal) && rangeTotal > 0) record.total = rangeTotal
        }
      }
      await fs.mkdir(dirname(record.targetPath), { recursive: true })
      file = await fs.open(record.partPath, 'wx')
      record.updatedAt = this.now()
      if (response.body) {
        let sampleAt = this.now()
        let sampleBytes = 0
        let smoothed = 0
        for await (const chunk of response.body) {
          if (controller.signal.aborted) throw controller.signal.reason ?? new DownloadCancelledError()
          const buffer = Buffer.from(chunk)
          await writeAll(file, buffer)
          const now = this.now()
          record.bytes += buffer.length
          record.updatedAt = now
          record.lastProgressAt = now
          touchIdle()
          const elapsed = now - sampleAt
          if (elapsed >= 200) {
            const instant = (record.bytes - sampleBytes) / (elapsed / 1000)
            smoothed = smoothed === 0 ? instant : smoothed * 0.65 + instant * 0.35
            record.speed = smoothed
            sampleAt = now
            sampleBytes = record.bytes
          }
        }
      }
      clearIdle()
      if (controller.signal.aborted) throw controller.signal.reason ?? new DownloadCancelledError()
      await file.close()
      file = null
      if (overwrite) {
        await fs.rm(record.targetPath, { force: true })
      } else {
        let present = true
        try { await fs.lstat(record.targetPath) } catch (error) { if (error?.code === 'ENOENT') present = false; else throw error }
        if (present) throw new Error(`Destination file already exists: ${record.targetPath}`)
      }
      await fs.rename(record.partPath, record.targetPath)
      const finishedAt = this.now()
      record.status = 'completed'
      record.finishedAt = finishedAt
      record.updatedAt = finishedAt
      record.elapsedMs = Math.max(1, finishedAt - record.startedAt)
      record.speed = record.bytes / (record.elapsedMs / 1000)
      record.error = null
    } catch (error) {
      clearIdle()
      if (file) { try { await file.close() } catch { /* best-effort cleanup */ } file = null }
      try { await fs.rm(record.partPath, { force: true }) } catch { /* best-effort cleanup */ }
      const finishedAt = this.now()
      const aborted = controller.signal.aborted
      const reason = aborted ? (controller.signal.reason ?? error) : error
      const isTimeout = reason instanceof DownloadIdleTimeoutError
      const isCancelled = reason instanceof DownloadCancelledError || (aborted && !isTimeout)
      record.status = isCancelled ? 'cancelled' : 'failed'
      record.error = isCancelled ? null : (reason instanceof Error ? reason.message : String(reason))
      record.finishedAt = finishedAt
      record.updatedAt = finishedAt
      record.elapsedMs = Math.max(1, finishedAt - record.startedAt)
      record.speed = 0
    } finally {
      clearIdle()
      if (file) { try { await file.close() } catch { /* best-effort cleanup */ } }
    }
  }
}
