/** Host half of Download monitor: observable HTTP(S) downloads plus a short-lived live snapshot route. */
import { DownloadManager } from './lib/manager.js'

export const name = 'download-monitor'
export const inject = ['tools', 'connection', 'workingDirectory']

const STATE_PATH = '/api/download-monitor.state'
const CANCEL_PATH = '/api/download-monitor.cancel'

function json(value, init = {}) {
  return Response.json(value, { ...init, headers: { 'cache-control': 'no-store', ...(init.headers ?? {}) } })
}

function baseDirectory(ctx, exec) {
  try {
    const session = exec?.agent?.session
    if (session !== undefined) {
      const dir = ctx.workingDirectory.get(session)
      if (typeof dir === 'string' && dir) return dir
    }
  } catch { /* fall through to the configured default */ }
  try {
    const fallback = ctx.workingDirectory.defaultDirectory
    if (typeof fallback === 'string' && fallback) return fallback
  } catch { /* fall through to the Host process directory */ }
  return process.cwd()
}

function bytesLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown size'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[unit]}`
}

function describe(record) {
  if (record.status === 'completed') {
    const elapsed = Math.max(0.001, record.elapsedMs / 1000)
    const average = record.bytes / elapsed
    return `Download complete: ${record.path}\nSize: ${record.bytes} bytes (${bytesLabel(record.bytes)}) in ${elapsed.toFixed(elapsed < 10 ? 2 : 1)} s, average ${bytesLabel(average)}/s.\nThe user could follow it live in Download monitor. Download id: ${record.id}`
  }
  if (record.status === 'cancelled') {
    return `Download cancelled: ${record.name} (${record.id}). The partial file was removed and no destination file was kept.`
  }
  return `Download failed: ${record.name} (${record.id}).\n${record.error ?? 'Unknown error.'}\nAny partial file was removed.`
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx, _config) {
  const manager = new DownloadManager()

  ctx.effect(() => () => manager.dispose(), 'download-monitor.lifetime')

  ctx.effect(() => {
    const disposeState = ctx.connection.fetch.register({
      path: STATE_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => json(manager.snapshot()),
    })
    const disposeCancel = ctx.connection.fetch.register({
      path: CANCEL_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let id
        try {
          const payload = await request.json()
          id = payload && typeof payload === 'object' ? payload.id : undefined
        } catch {
          return json({ ok: false, error: 'Invalid JSON body' }, { status: 400 })
        }
        if (typeof id !== 'string' || id.trim() === '') return json({ ok: false, error: 'A download id is required' }, { status: 400 })
        const cancelled = manager.cancel(id)
        return json({ ok: true, cancelled, id })
      },
    })
    return async () => {
      await Promise.allSettled([Promise.resolve().then(() => disposeState()), Promise.resolve().then(() => disposeCancel())])
    }
  }, 'download-monitor.routes')

  const tool = {
    name: 'download_file',
    description: [
      'Download an HTTP(S) URL to a local file while showing the user live progress in the DSH Download monitor: a right-sidebar tab plus a compact bar under the composer that appears automatically while a download is active.',
      'Use this tool instead of curl, wget, Invoke-WebRequest, or Start-BitsTransfer when saving a file. The user can watch the file name, bytes received and total size, percentage, current speed, and ETA, and can press Cancel in the panel.',
      'The call stays pending until the transfer finishes, fails, or is cancelled, then returns a plain-text summary. It follows redirects, creates missing parent directories, deletes partial files on failure or cancellation, and will not overwrite an existing file unless overwrite is true (otherwise it chooses a numbered file name). It measures only bytes written by this download, not other network traffic. It does not cover git clone or package-manager installs.',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Direct http:// or https:// URL of the file to download.' },
        path: { type: 'string', description: 'Optional destination file or directory. An existing directory or a path ending with / or \\ stores the file there under its URL-derived name. Relative paths resolve against this session\u2019s working directory. Omit to save into that directory.' },
        overwrite: { type: 'boolean', description: 'Replace a file that already exists at the destination. Defaults to false, which picks a free "name (1).ext"-style name instead.' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    guidance: {
      section: 'tool:download_file',
      order: 'TOOL_PTY_PANEL',
      text: 'When the user needs an HTTP(S) file downloaded or a large artifact fetched for them, prefer download_file over curl, wget, Invoke-WebRequest, or Start-BitsTransfer. It shows what is downloading, received and total size, percentage, live speed and ETA in the user-visible Download monitor, and the user can cancel from there. The tool waits for the transfer to settle and reports the saved path. It is not a package manager: repository clones and dependency installs still use their own tools and are not shown in Download monitor.',
    },
    async execute(args, exec) {
      const baseDir = baseDirectory(ctx, exec)
      let started
      try {
        started = manager.start(args.url, { baseDir, path: args.path, overwrite: args.overwrite === true })
      } catch (error) {
        throw new Error(`Could not start download: ${error instanceof Error ? error.message : String(error)}`)
      }
      const final = await manager.wait(started.id, exec?.signal)
      return describe(final)
    },
  }

  ctx.effect(() => ctx.tools.register(tool), 'download-monitor.tool')
}
