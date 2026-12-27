import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { DownloadManager } from '../lib/manager.js'

async function listen(handler) {
  const server = createServer(handler)
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const base = `http://127.0.0.1:${server.address().port}`
  return { server, base, async close() { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)) } }
}

function streamPayload(handlerBody, { chunkSize = 16 * 1024, interval = 20 } = {}) {
  return (req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(handlerBody.length) })
    let offset = 0
    const timer = setInterval(() => {
      if (offset >= handlerBody.length) { clearInterval(timer); res.end(); return }
      const end = Math.min(offset + chunkSize, handlerBody.length)
      res.write(handlerBody.subarray(offset, end))
      offset = end
    }, interval)
    res.on('close', () => clearInterval(timer))
  }
}

async function until(predicate, message, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = predicate()
    if (value) return value
    await sleep(15)
  }
  throw new Error(`Timed out waiting for ${message}`)
}

test('reports live total, bytes, speed and ETA, then saves the exact payload and redacts query secrets', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-test-'))
  const payload = Buffer.alloc(320 * 1024)
  for (let i = 0; i < payload.length; i++) payload[i] = (i * 31 + 7) % 256
  const { base, close } = await listen(streamPayload(payload))
  const manager = new DownloadManager({ idleTimeoutMs: 5000 })
  t.after(async () => { await manager.dispose(); await close(); await rm(dir, { recursive: true, force: true }) })
  const target = join(dir, 'my report.bin')
  const started = manager.start(`${base}/files/my%20report.bin?token=secret-value#frag`, { baseDir: dir, path: target })
  assert.equal(started.name, 'my report.bin')
  assert.equal(started.total, null)
  let live
  await until(() => {
    const record = manager.snapshot().downloads.find(item => item.id === started.id)
    if (record.status === 'downloading' && record.bytes > 0 && record.speed > 0) { live = record; return true }
    return false
  }, 'live progress')
  assert.equal(live.total, payload.length)
  assert.ok(live.bytes > 0 && live.bytes < payload.length)
  assert.ok(live.percent > 0 && live.percent < 100)
  assert.ok(live.speed > 0)
  assert.ok(live.etaSeconds > 0)
  const exposed = JSON.stringify(manager.snapshot())
  assert.ok(!exposed.includes('secret-value'), 'query string must not leave the Host')
  assert.ok(exposed.includes('/files/my%20report.bin'))
  const final = await manager.wait(started.id)
  assert.equal(final.status, 'completed')
  assert.equal(final.bytes, payload.length)
  assert.equal(final.total, payload.length)
  assert.equal(final.percent, 100)
  assert.ok(final.speed > 0)
  assert.deepEqual(await readFile(target), payload)
  assert.ok((await readdir(dir)).every(name => !name.endsWith('.part')))
})

test('never overwrites by default, picks a numbered name, and overwrites only when asked', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-test-'))
  let body = Buffer.from('new bytes')
  const { base, close } = await listen((req, res) => { res.writeHead(200, { 'content-length': body.length }); res.end(body) })
  const manager = new DownloadManager()
  t.after(async () => { await manager.dispose(); await close(); await rm(dir, { recursive: true, force: true }) })
  await writeFile(join(dir, 'artifact.bin'), 'old bytes')
  const first = manager.start(`${base}/artifact.bin`, { baseDir: dir, path: 'artifact.bin' })
  assert.equal(first.path, join(dir, 'artifact (1).bin'))
  assert.equal((await manager.wait(first.id)).status, 'completed')
  assert.equal(await readFile(join(dir, 'artifact.bin'), 'utf8'), 'old bytes')
  assert.equal(await readFile(join(dir, 'artifact (1).bin'), 'utf8'), 'new bytes')
  const second = manager.start(`${base}/artifact.bin`, { baseDir: dir, path: 'artifact.bin', overwrite: true })
  assert.equal(second.path, join(dir, 'artifact.bin'))
  assert.equal((await manager.wait(second.id)).status, 'completed')
  assert.equal(await readFile(join(dir, 'artifact.bin'), 'utf8'), 'new bytes')
  const third = manager.start(`${base}/data.txt`, { baseDir: dir, path: 'nested/folder/' })
  assert.equal((await manager.wait(third.id)).status, 'completed')
  assert.equal(await readFile(join(dir, 'nested', 'folder', 'data.txt'), 'utf8'), 'new bytes')
  assert.throws(() => manager.start('ftp://example.test/file'), /Only http/)
  assert.throws(() => manager.start('not a url'), /Invalid URL/)
})

test('removes partial files on a broken response and reports HTTP errors', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-test-'))
  const { base, close } = await listen((req, res) => {
    if (req.url === '/missing') { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not here'); return }
    res.writeHead(200, { 'content-length': String(1024 * 1024) })
    res.write(Buffer.alloc(64 * 1024, 7))
    setTimeout(() => res.destroy(new Error('simulated reset')), 25)
  })
  const manager = new DownloadManager()
  t.after(async () => { await manager.dispose(); await close(); await rm(dir, { recursive: true, force: true }) })
  const broken = manager.start(`${base}/broken.bin`, { baseDir: dir })
  const failed = await manager.wait(broken.id)
  assert.equal(failed.status, 'failed')
  assert.ok(failed.error && failed.error.length > 0)
  assert.ok(!existsSync(join(dir, 'broken.bin')))
  assert.ok((await readdir(dir)).every(name => !name.endsWith('.part')))
  const missing = manager.start(`${base}/missing`, { baseDir: dir })
  const httpFailed = await manager.wait(missing.id)
  assert.equal(httpFailed.status, 'failed')
  assert.match(httpFailed.error, /HTTP 404/)
  assert.ok(!existsSync(join(dir, 'missing')))
})

test('live speed fades and ETA disappears when bytes stop arriving, then resumes on completion', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-test-'))
  const payload = Buffer.alloc(256 * 1024, 5)
  let release
  const gate = new Promise(resolve => { release = resolve })
  const { base, close } = await listen(async (req, res) => {
    res.writeHead(200, { 'content-length': String(payload.length) })
    for (let i = 0; i < 12; i++) {
      res.write(payload.subarray(i * 4096, (i + 1) * 4096))
      await sleep(25)
    }
    await gate
    res.end(payload.subarray(12 * 4096))
  })
  const manager = new DownloadManager({ idleTimeoutMs: 10000 })
  t.after(async () => { release(); await manager.dispose(); await close(); await rm(dir, { recursive: true, force: true }) })
  const started = manager.start(`${base}/stall.bin`, { baseDir: dir })
  await until(() => {
    const record = manager.snapshot().downloads.find(item => item.id === started.id)
    return record && record.status === 'downloading' && record.speed > 0
  }, 'measured live speed')
  await until(() => manager.snapshot().downloads.find(item => item.id === started.id)?.stalled === true, 'stalled state', 5000)
  const stalled = manager.snapshot().downloads.find(item => item.id === started.id)
  assert.equal(stalled.status, 'downloading')
  assert.equal(stalled.stalled, true)
  assert.equal(stalled.speed, null)
  assert.equal(stalled.etaSeconds, null)
  assert.ok(stalled.bytes > 0 && stalled.bytes < payload.length)
  release()
  const final = await manager.wait(started.id)
  assert.equal(final.status, 'completed')
  assert.equal(final.stalled, false)
  assert.equal(final.bytes, payload.length)
  assert.ok(final.speed > 0)
  assert.deepEqual(await readFile(join(dir, 'stall.bin')), payload)
})

test('cancels from the panel path and through the tool cancellation signal, deleting partial files', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-test-'))
  const { base, close } = await listen((req, res) => {
    res.writeHead(200, { 'content-length': String(50 * 1024 * 1024) })
    const timer = setInterval(() => { if (!res.write(Buffer.alloc(16 * 1024, 1))) { /* backpressure: keep slowly retrying */ } }, 15)
    res.on('close', () => clearInterval(timer))
  })
  const manager = new DownloadManager({ idleTimeoutMs: 5000 })
  t.after(async () => { await manager.dispose(); await close(); await rm(dir, { recursive: true, force: true }) })
  const first = manager.start(`${base}/slow.bin`, { baseDir: dir })
  await until(() => manager.snapshot().downloads[0].bytes > 0, 'first slow bytes')
  assert.equal(manager.cancel(first.id), true)
  const cancelled = await manager.wait(first.id)
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.error, null)
  assert.equal(manager.cancel(first.id), false)
  assert.ok(!existsSync(join(dir, 'slow.bin')))
  assert.ok((await readdir(dir)).every(name => !name.endsWith('.part')))

  const second = manager.start(`${base}/slow-again.bin`, { baseDir: dir })
  await until(() => manager.snapshot().downloads.find(item => item.id === second.id)?.bytes > 0, 'second slow bytes')
  const controller = new AbortController()
  const waiting = manager.wait(second.id, controller.signal)
  controller.abort()
  const cancelledBySignal = await waiting
  assert.equal(cancelledBySignal.status, 'cancelled')
  assert.ok(!existsSync(join(dir, 'slow-again.bin')))
})
