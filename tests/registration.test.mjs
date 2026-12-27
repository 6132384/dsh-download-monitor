import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import vm from 'node:vm'
import { apply } from '../index.js'

async function until(predicate, message, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = await predicate()
    if (value) return value
    await sleep(15)
  }
  throw new Error(`Timed out waiting for ${message}`)
}

test('host plugin registers its Remote-free fetch routes and a download_file tool that shares the manager', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-download-monitor-reg-'))
  const payload = Buffer.alloc(80 * 1024, 9)
  const server = createServer((req, res) => {
    if (req.url === '/slow') {
      res.writeHead(200, { 'content-length': String(50 * 1024 * 1024) })
      const timer = setInterval(() => res.write(Buffer.alloc(16 * 1024, 2)), 15)
      res.on('close', () => clearInterval(timer))
      return
    }
    res.writeHead(200, { 'content-length': payload.length }); res.end(payload)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const cleanups = []
  const tools = []
  const routes = []
  const ctx = {
    effect(fn) { const disposer = fn(); if (typeof disposer === 'function') cleanups.push(disposer) },
    connection: { fetch: { register(route) { routes.push(route); return async () => {} } } },
    workingDirectory: { get: () => dir, defaultDirectory: dir },
    tools: { register(tool) { tools.push(tool); return () => {} } },
  }
  apply(ctx, {})
  t.after(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup()
    server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve))
    await rm(dir, { recursive: true, force: true })
  })
  assert.equal(tools.length, 1)
  assert.equal(tools[0].name, 'download_file')
  assert.equal(tools[0].parameters.properties.url.type, 'string')
  assert.deepEqual(tools[0].parameters.required, ['url'])
  assert.equal(tools[0].output.schema.type, 'string')
  assert.equal(typeof tools[0].execute, 'function')
  assert.equal(routes.length, 2)
  const stateRoute = routes.find(route => route.path === '/api/download-monitor.state')
  const cancelRoute = routes.find(route => route.path === '/api/download-monitor.cancel')
  assert.deepEqual(stateRoute.methods, ['GET'])
  assert.deepEqual(cancelRoute.methods, ['POST'])

  const text = await tools[0].execute({ url: `${base}/instant?token=do-not-expose`, path: 'via-tool.bin' }, { agent: { session: {} }, signal: new AbortController().signal })
  assert.match(text, /Download complete:/)
  assert.ok(text.includes(join(dir, 'via-tool.bin')))
  assert.deepEqual(await readFile(join(dir, 'via-tool.bin')), payload)

  let snapshot
  const stateResponse = await stateRoute.fetch(new Request('http://127.0.0.1/api/download-monitor.state'))
  assert.equal(stateResponse.status, 200)
  assert.equal(stateResponse.headers.get('cache-control'), 'no-store')
  snapshot = await stateResponse.json()
  assert.equal(snapshot.downloads.length, 1)
  assert.equal(snapshot.downloads[0].status, 'completed')
  assert.equal(snapshot.downloads[0].bytes, payload.length)
  assert.ok(!JSON.stringify(snapshot).includes('do-not-expose'))

  const pending = tools[0].execute({ url: `${base}/slow`, path: 'cancel-via-ui.bin' }, { agent: { session: {} }, signal: new AbortController().signal })
  let live
  await until(async () => {
    const response = await stateRoute.fetch(new Request('http://127.0.0.1/api/download-monitor.state'))
    const data = await response.json()
    live = data.downloads.find(item => item.name === 'cancel-via-ui.bin')
    return live && live.bytes > 0 && live.speed > 0
  }, 'tool download progress to be visible on the state route')
  assert.equal(live.status, 'downloading')
  assert.ok(live.total > live.bytes)
  assert.ok(live.speed > 0)
  const cancelResponse = await cancelRoute.fetch(new Request('http://127.0.0.1/api/download-monitor.cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: live.id }) }))
  assert.equal(cancelResponse.status, 200)
  assert.deepEqual(await cancelResponse.json(), { ok: true, cancelled: true, id: live.id })
  assert.match(await pending, /Download cancelled:/)
  assert.ok(!existsSync(join(dir, 'cancel-via-ui.bin')))
  assert.ok((await readdir(dir)).every(name => !name.endsWith('.part')))
  const bad = await cancelRoute.fetch(new Request('http://127.0.0.1/api/download-monitor.cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
  assert.equal(bad.status, 400)
})

test('the dynamic browser module wires the right-sidebar tab, composer entry, composer dock, and one-time open', () => {
  let definition
  const sandbox = { window: { __ModuleLoader__: { load(value) { definition = value } } }, console }
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox)
  assert.equal(definition.id, '@local/dsh-download-monitor')
  const React = { createElement: () => null, useState: () => [], useEffect: () => {}, Fragment: 'fragment' }
  const plugin = definition.factory(name => { assert.equal(name, 'react'); return React })
  assert.deepEqual([...plugin.inject], ['slots', 'sidebarRight', 'sidebarRightTabs', 'locale'])
  const types = []
  const registrations = []
  const namespaceRegistrations = []
  const opened = []
  const cleanups = []
  const ctx = {
    effect(fn) { const disposer = fn(); if (typeof disposer === 'function') cleanups.push(disposer) },
    locale: {
      register(namespace, dictionaries) { namespaceRegistrations.push({ namespace, dictionaries }); return () => {} },
      bind: () => key => key,
    },
    sidebarRight: { openTab(kind) { opened.push(kind) } },
    sidebarRightTabs: { register(type) { types.push(type); return () => {} } },
    slots: {
      inject(name, callback) { return callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  assert.equal(namespaceRegistrations.length, 1)
  assert.ok(namespaceRegistrations[0].dictionaries.zh.title)
  assert.ok(namespaceRegistrations[0].dictionaries.en.title)
  assert.equal(types.length, 1)
  assert.equal(types[0].id, '@local/dsh-download-monitor')
  assert.equal(types[0].kind, 'download-monitor')
  assert.equal(types[0].title(), 'title')
  assert.equal(types[0].guide.length, 1)
  assert.equal(types[0].guide[0].id, 'open')
  assert.deepEqual(registrations.map(item => item.options.name), ['sidebar.right.pane.tab', 'conversation.composer.dock', 'conversation.input.left'])
  assert.equal(registrations[0].options.key, '@local/dsh-download-monitor')
  assert.equal(typeof registrations[0].component, 'function')
  assert.equal(typeof registrations[1].component, 'function')
  assert.equal(typeof registrations[2].component, 'function')
  for (const cleanup of cleanups) assert.equal(typeof cleanup, 'function')
})
