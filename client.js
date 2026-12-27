window.__ModuleLoader__.load({
  id: '@local/dsh-download-monitor',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'downloadMonitor'
    const TAB_ID = '@local/dsh-download-monitor'
    const TAB_KIND = 'download-monitor'
    const OPEN_ONCE_KEY = 'dsh.download-monitor.opened-once.v1'
    const ACTIVE = new Set(['starting', 'downloading'])

    const zh = {
      title: '下载监视器',
      buttonLabel: '下载',
      guideDescription: '实时查看下载文件、大小、速度、进度和剩余时间',
      openMonitor: '打开下载监视器',
      live: '实时',
      idleSummary: '当前没有进行中的下载',
      disconnected: '实时数据已断开',
      activePrefix: '进行中',
      totalSpeed: '总速度',
      activeBadge: '个进行中',
      emptyTitle: '还没有下载记录',
      emptyBody: '以后需要下载文件时，助手会使用受监视的下载工具。这里会实时显示下载文件名、来源、已下载大小与总大小、百分比、速度和剩余时间。',
      connecting: '正在连接…',
      starting: '连接中…',
      downloading: '下载中',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消',
      eta: '剩余',
      waitingForData: '等待数据…',
      unknownTotal: '未知总大小',
      average: '均速',
      took: '用时',
      destination: '保存到',
      cancel: '取消',
      cancelling: '正在取消…',
      retryCancel: '重试取消',
      cancelFailed: '无法取消，请重试',
      viewAll: '查看面板',
      completedNotice: '下载完成',
      failedNotice: '下载失败',
      cancelledNotice: '已取消下载',
      connectionError: '无法读取下载状态，正在重试…',
      moreActive: '个其他下载',
      cancelledBody: '已取消，未保留未完成的文件。',
      failedBody: '下载失败，未保留未完成的文件。',
      speedUnit: '/s',
    }

    const en = {
      title: 'Download monitor',
      buttonLabel: 'Downloads',
      guideDescription: 'Watch downloaded files, size, speed, progress and time remaining',
      openMonitor: 'Open Download monitor',
      live: 'Live',
      idleSummary: 'No downloads in progress',
      disconnected: 'Live data disconnected',
      activePrefix: 'Active',
      totalSpeed: 'total speed',
      activeBadge: 'active',
      emptyTitle: 'No downloads yet',
      emptyBody: 'When a file needs downloading, the assistant uses the monitored download tool. This panel shows the file name, source, received and total size, percentage, speed and time remaining in real time.',
      connecting: 'Connecting…',
      starting: 'Connecting…',
      downloading: 'Downloading',
      completed: 'Completed',
      failed: 'Failed',
      cancelled: 'Cancelled',
      eta: 'left',
      waitingForData: 'Waiting for data…',
      unknownTotal: 'unknown total',
      average: 'avg',
      took: 'took',
      destination: 'Saved to',
      cancel: 'Cancel',
      cancelling: 'Cancelling…',
      retryCancel: 'Retry cancel',
      cancelFailed: 'Could not cancel. Try again.',
      viewAll: 'View panel',
      completedNotice: 'Download complete',
      failedNotice: 'Download failed',
      cancelledNotice: 'Download cancelled',
      connectionError: 'Could not read download status. Retrying…',
      moreActive: 'more active',
      cancelledBody: 'Cancelled. The unfinished file was removed.',
      failedBody: 'Failed. The unfinished file was removed.',
      speedUnit: '/s',
    }

    function isActive(record) {
      return Boolean(record) && ACTIVE.has(record.status)
    }

    function formatBytes(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—'
      if (value < 1024) return Math.round(value) + ' B'
      const units = ['KiB', 'MiB', 'GiB', 'TiB']
      let amount = value / 1024
      let unit = 0
      while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++ }
      return amount.toFixed(amount >= 100 ? 0 : amount >= 10 ? 1 : 2) + ' ' + units[unit]
    }

    function formatSpeed(bytesPerSecond) {
      if (typeof bytesPerSecond !== 'number' || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '—'
      return formatBytes(bytesPerSecond) + '/s'
    }

    function formatDuration(seconds) {
      if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '—'
      if (seconds < 1) return '<1s'
      if (seconds < 60) return Math.ceil(seconds) + 's'
      const minutes = Math.floor(seconds / 60)
      const rest = Math.round(seconds % 60)
      if (minutes < 60) return minutes + 'm ' + rest + 's'
      const hours = Math.floor(minutes / 60)
      return hours + 'h ' + (minutes % 60) + 'm'
    }

    function percentOf(record) {
      if (!record) return null
      if (record.status === 'completed') return 100
      if (typeof record.total === 'number' && record.total > 0) return Math.min(100, Math.max(0, record.bytes / record.total * 100))
      return null
    }

    function toneOf(status) {
      if (status === 'completed') return 'success'
      if (status === 'failed') return 'error'
      if (status === 'cancelled') return 'idle'
      return 'brand'
    }

    function DownloadIcon(props) {
      const size = props && props.size ? props.size : 18
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { flex: '0 0 auto', display: 'block' } },
        h('path', { d: 'M12 3v11', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }),
        h('path', { d: 'm7.5 10 4.5 4.5 4.5-4.5', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M5 16.5v2A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-2', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }),
        h('path', { d: 'M4 15h16', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: 0.45 })
      )
    }

    const CSS = [
      '.dsh-dm-scope{color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:1.45;box-sizing:border-box}',
      '.dsh-dm-scope *{box-sizing:border-box}',
      '.dsh-dm-panel{width:100%;min-width:0;padding:10px 12px 20px;display:flex;flex-direction:column;gap:12px}',
      '.dsh-dm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:2px 2px 0}',
      '.dsh-dm-title{font-size:15px;font-weight:600;letter-spacing:.01em}',
      '.dsh-dm-sub{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:2px}',
      '.dsh-dm-live{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-brand-primary);font-size:11px;font-weight:600;white-space:nowrap;padding-top:2px}',
      '.dsh-dm-live-dot{width:6px;height:6px;border-radius:50%;background:currentColor;animation:dsh-dm-pulse 1.2s ease-in-out infinite}',
      '.dsh-dm-list{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.dsh-dm-row{display:flex;flex-direction:column;gap:8px;min-width:0;padding:11px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}',
      '.dsh-dm-row-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;min-width:0}',
      '.dsh-dm-name-wrap{display:flex;align-items:flex-start;gap:7px;min-width:0;flex:1 1 auto;color:var(--dsw-alias-label-secondary)}',
      '.dsh-dm-name{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:1.35;overflow-wrap:anywhere;min-width:0}',
      '.dsh-dm-source{color:var(--dsw-alias-label-secondary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;padding-left:25px}',
      '.dsh-dm-chip{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:1px 8px;font-size:11px;font-weight:500;white-space:nowrap;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}',
      '.dsh-dm-chip-brand{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.dsh-dm-chip-warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}',
      '.dsh-dm-chip-success{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}',
      '.dsh-dm-chip-error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}',
      '.dsh-dm-chip-idle{color:var(--dsw-alias-state-idle-primary)}',
      '.dsh-dm-chip-dot{width:5px;height:5px;border-radius:50%;background:currentColor}',
      '.dsh-dm-bar{position:relative;overflow:hidden;width:100%;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}',
      '.dsh-dm-bar-fill{height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary);transition:width .22s linear}',
      '.dsh-dm-bar-success{background:var(--dsw-alias-state-success-primary)}',
      '.dsh-dm-bar-error{background:var(--dsw-alias-state-error-primary)}',
      '.dsh-dm-bar-idle{background:var(--dsw-alias-state-idle-primary)}',
      '.dsh-dm-bar-unknown{width:34%!important;opacity:.72;animation:dsh-dm-slide 1.35s ease-in-out infinite}',
      '.dsh-dm-row-waiting .dsh-dm-bar-fill{opacity:.55}',
      '.dsh-dm-row-waiting .dsh-dm-bar-unknown{animation:none;width:100%!important;opacity:.38}',
      '.dsh-dm-metrics{display:flex;align-items:baseline;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;font-size:12px;font-variant-numeric:tabular-nums}',
      '.dsh-dm-primary{color:var(--dsw-alias-label-primary);font-weight:500}',
      '.dsh-dm-secondary{color:var(--dsw-alias-label-secondary)}',
      '.dsh-dm-dest{color:var(--dsw-alias-label-secondary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
      '.dsh-dm-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}',
      '.dsh-dm-error{color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}',
      '.dsh-dm-button{appearance:none;flex:0 0 auto;height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer}',
      '.dsh-dm-button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsh-dm-button:disabled{opacity:.55;cursor:default}',
      '.dsh-dm-cancel-group{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;min-width:0}',
      '.dsh-dm-cancel-error{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:1.3}',
      '.dsh-dm-empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:7px;padding:30px 18px 34px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-dm-empty-icon{display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);margin-bottom:2px}',
      '.dsh-dm-empty-title{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600}',
      '.dsh-dm-empty-body{font-size:12px;max-width:310px;line-height:1.55}',
      '.dsh-dm-alert{border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;padding:8px 10px;color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}',
      '.dsh-dm-dock{width:100%;min-width:0;margin-top:6px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);font-size:12px}',
      '.dsh-dm-dock-main{display:flex;align-items:flex-start;gap:8px;min-width:0}',
      '.dsh-dm-dock-icon{color:var(--dsw-alias-brand-primary);padding-top:1px}',
      '.dsh-dm-dock-success .dsh-dm-dock-icon{color:var(--dsw-alias-state-success-primary)}',
      '.dsh-dm-dock-error .dsh-dm-dock-icon{color:var(--dsw-alias-state-error-primary)}',
      '.dsh-dm-dock-cancelled .dsh-dm-dock-icon{color:var(--dsw-alias-state-idle-primary)}',
      '.dsh-dm-dock-body{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1 1 auto}',
      '.dsh-dm-dock-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;min-width:0}',
      '.dsh-dm-dock-name{color:var(--dsw-alias-label-primary);font-weight:600;overflow-wrap:anywhere;min-width:0}',
      '.dsh-dm-dock-meta{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.dsh-dm-dock-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto}',
      '.dsh-dm-link{appearance:none;border:0;background:transparent;padding:2px 5px;margin:0;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;cursor:pointer;border-radius:6px;white-space:nowrap}',
      '.dsh-dm-link:hover{background:var(--dsw-alias-bg-layer-2);text-decoration:underline}',
      '.dsh-dm-entry{appearance:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;margin:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:500;line-height:1;white-space:nowrap;cursor:pointer}',
      '.dsh-dm-entry:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsh-dm-entry-active{color:var(--dsw-alias-brand-primary)}',
      '.dsh-dm-badge{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1}',
      '@keyframes dsh-dm-slide{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}',
      '@keyframes dsh-dm-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
      '@media (prefers-reduced-motion: reduce){.dsh-dm-bar-unknown{animation:none;width:100%!important;opacity:.45}.dsh-dm-live-dot{animation:none}}',
    ].join('\n')

    function Style() {
      return h('style', { 'data-dsh-download-monitor': '' }, CSS)
    }

    function createMonitorStore() {
      let state = { snapshot: null, error: null }
      const listeners = new Set()
      let timer = null
      let disposed = false
      let inFlight = false

      function notify() {
        for (const listener of [...listeners]) {
          try { listener(state) } catch (error) { console.error('[download-monitor] listener failed', error) }
        }
      }

      function nextDelay() {
        const list = state.snapshot && state.snapshot.downloads
        return Array.isArray(list) && list.some(isActive) ? 300 : 800
      }

      async function poll() {
        if (disposed || inFlight) return
        inFlight = true
        try {
          const response = await fetch('api/download-monitor.state', { cache: 'no-store', headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error('HTTP ' + response.status)
          const data = await response.json()
          if (!data || !Array.isArray(data.downloads)) throw new Error('Malformed snapshot')
          state = { snapshot: data, error: null }
        } catch (error) {
          state = { snapshot: state.snapshot, error: error instanceof Error ? error.message : String(error) }
        } finally {
          inFlight = false
          notify()
          if (!disposed && listeners.size > 0) {
            clearTimeout(timer)
            timer = setTimeout(poll, nextDelay())
          }
        }
      }

      return {
        getState: () => state,
        subscribe(listener) {
          listeners.add(listener)
          if (listeners.size === 1) { clearTimeout(timer); timer = null; poll() }
          try { listener(state) } catch (error) { console.error('[download-monitor] listener failed', error) }
          return () => {
            listeners.delete(listener)
            if (listeners.size === 0) { clearTimeout(timer); timer = null }
          }
        },
        dispose() { disposed = true; clearTimeout(timer); timer = null; listeners.clear() },
      }
    }

    return {
      inject: ['slots', 'sidebarRight', 'sidebarRightTabs', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'download-monitor.copy')
        const t = ctx.locale.bind(NS)
        const store = createMonitorStore()
        ctx.effect(() => () => store.dispose(), 'download-monitor.store')

        function useMonitor() {
          const [state, setState] = React.useState(store.getState())
          React.useEffect(() => store.subscribe(setState), [])
          return state
        }

        function openMonitor() {
          try { ctx.sidebarRight.openTab(TAB_KIND); return true } catch (error) { console.warn('[download-monitor] could not open its tab', error); return false }
        }

        function tryFirstOpen() {
          try { if (window.localStorage.getItem(OPEN_ONCE_KEY) === '1') return true } catch { /* storage unavailable: keep trying on later renders */ }
          if (!openMonitor()) return false
          try { window.localStorage.setItem(OPEN_ONCE_KEY, '1') } catch { /* opening succeeded; only the one-time marker is lost */ }
          return true
        }

        function ProgressBar({ value, tone, active, label }) {
          const known = typeof value === 'number' && Number.isFinite(value)
          const width = known ? Math.max(0, Math.min(100, value)) : 100
          return h('div', { className: 'dsh-dm-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, ...(known ? { 'aria-valuenow': Math.round(width) } : {}) },
            h('div', { className: 'dsh-dm-bar-fill dsh-dm-bar-' + tone + (active && !known ? ' dsh-dm-bar-unknown' : ''), style: { width: width + '%' } })
          )
        }

        function CancelButton({ id }) {
          const [pending, setPending] = React.useState(false)
          const [failed, setFailed] = React.useState(false)
          const cancel = async () => {
            if (pending) return
            setPending(true); setFailed(false)
            try {
              const response = await fetch('api/download-monitor.cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
              const data = await response.json()
              if (!response.ok || !data.ok) throw new Error('cancel rejected')
            } catch (error) {
              setPending(false); setFailed(true)
            }
          }
          return h('span', { className: 'dsh-dm-cancel-group' },
            failed ? h('span', { className: 'dsh-dm-cancel-error', role: 'alert' }, t('cancelFailed')) : null,
            h('button', { type: 'button', className: 'dsh-dm-button', disabled: pending, onClick: cancel },
              pending ? t('cancelling') : failed ? t('retryCancel') : t('cancel'))
          )
        }

        function DownloadRow({ record, disconnected = false }) {
          const active = isActive(record)
          const tone = toneOf(record.status)
          const waiting = active && (disconnected || record.status === 'starting' || record.stalled || !(typeof record.speed === 'number' && record.speed > 0))
          const displayTone = waiting ? 'warn' : tone
          const percent = percentOf(record)
          return h('article', { className: 'dsh-dm-row dsh-dm-row-' + record.status + (waiting ? ' dsh-dm-row-waiting' : ''), 'aria-label': record.name },
            h('div', { className: 'dsh-dm-row-top' },
              h('div', { className: 'dsh-dm-name-wrap' },
                h(DownloadIcon, { size: 18 }),
                h('div', { style: { minWidth: 0 } },
                  h('div', { className: 'dsh-dm-name', title: record.path }, record.name),
                  h('div', { className: 'dsh-dm-source', title: record.url }, record.host + ' · ' + record.url)
                )
              ),
              h('span', { className: 'dsh-dm-chip dsh-dm-chip-' + displayTone },
                active ? h('span', { className: 'dsh-dm-chip-dot' }) : null,
                t(record.status)
              )
            ),
            (active || record.status === 'completed') ? h(ProgressBar, { value: percent, tone, active, label: record.name }) : null,
            active ? h('div', { className: 'dsh-dm-metrics' },
              h('span', { className: 'dsh-dm-primary' }, formatBytes(record.bytes) + ' / ' + (record.total !== null ? formatBytes(record.total) : t('unknownTotal')) + ' · ' + (percent === null ? '—' : Math.floor(percent) + '%')),
              h('span', { className: 'dsh-dm-secondary' }, waiting
                ? (disconnected ? t('disconnected') : record.status === 'starting' ? t('connecting') : t('waitingForData'))
                : formatSpeed(record.speed) + (record.etaSeconds !== null ? ' · ' + t('eta') + ' ' + formatDuration(record.etaSeconds) : ''))
            ) : null,
            record.status === 'completed' ? h('div', { className: 'dsh-dm-metrics' },
              h('span', { className: 'dsh-dm-primary' }, formatBytes(record.bytes)),
              h('span', { className: 'dsh-dm-secondary' }, t('took') + ' ' + formatDuration(record.elapsedMs / 1000) + ' · ' + t('average') + ' ' + formatSpeed(record.speed))
            ) : null,
            record.status === 'failed' ? h('div', { className: 'dsh-dm-error' }, record.error || t('failedBody')) : null,
            record.status === 'cancelled' ? h('div', { className: 'dsh-dm-secondary', style: { fontSize: '12px' } }, t('cancelledBody')) : null,
            h('div', { className: 'dsh-dm-footer' },
              h('span', { className: 'dsh-dm-dest', title: record.path }, t('destination') + ': ' + record.path),
              active ? h(CancelButton, { id: record.id }) : null
            )
          )
        }

        function MonitorPanel() {
          const state = useMonitor()
          const snapshot = state.snapshot
          const downloads = snapshot && Array.isArray(snapshot.downloads) ? snapshot.downloads.slice().reverse() : []
          const active = downloads.filter(isActive)
          const totalSpeed = active.reduce((sum, item) => sum + (typeof item.speed === 'number' ? item.speed : 0), 0)
          return h('div', { className: 'dsh-dm-scope dsh-dm-panel' },
            h(Style),
            h('div', { className: 'dsh-dm-head' },
              h('div', null,
                h('div', { className: 'dsh-dm-title' }, t('title')),
                h('div', { className: 'dsh-dm-sub' }, state.error ? t('disconnected') : active.length > 0 ? t('activePrefix') + ' ' + active.length + ' · ' + t('totalSpeed') + ' ' + formatSpeed(totalSpeed) : t('idleSummary'))
              ),
              active.length > 0 && !state.error ? h('span', { className: 'dsh-dm-live' }, h('span', { className: 'dsh-dm-live-dot' }), t('live')) : null
            ),
            state.error ? h('div', { className: 'dsh-dm-alert', role: 'status' }, t('connectionError')) : null,
            snapshot === null && !state.error ? h('div', { className: 'dsh-dm-secondary' }, t('connecting')) : null,
            downloads.length === 0 ? h('div', { className: 'dsh-dm-empty' },
              h('span', { className: 'dsh-dm-empty-icon' }, h(DownloadIcon, { size: 22 })),
              h('span', { className: 'dsh-dm-empty-title' }, t('emptyTitle')),
              h('span', { className: 'dsh-dm-empty-body' }, t('emptyBody'))
            ) : h('div', { className: 'dsh-dm-list' }, downloads.map(record => h(DownloadRow, { key: record.id, record, disconnected: Boolean(state.error) })))
          )
        }

        function MonitorDock() {
          const state = useMonitor()
          const snapshot = state.snapshot
          React.useEffect(() => { if (snapshot !== null) tryFirstOpen() }, [snapshot !== null])
          if (!snapshot || !Array.isArray(snapshot.downloads) || snapshot.downloads.length === 0) return null
          const downloads = snapshot.downloads.slice().sort((a, b) => b.startedAt - a.startedAt)
          const active = downloads.filter(isActive)
          if (state.error && active.length > 0) {
            return h('div', { className: 'dsh-dm-scope' },
              h(Style),
              h('div', { className: 'dsh-dm-dock dsh-dm-dock-error', role: 'status' },
                h('div', { className: 'dsh-dm-dock-main' },
                  h('span', { className: 'dsh-dm-dock-icon' }, h(DownloadIcon, { size: 18 })),
                  h('div', { className: 'dsh-dm-dock-body' },
                    h('div', { className: 'dsh-dm-dock-line' },
                      h('span', { className: 'dsh-dm-dock-name' }, t('connectionError')),
                      h('span', { className: 'dsh-dm-dock-meta' }, active[0].name)
                    )
                  ),
                  h('div', { className: 'dsh-dm-dock-actions' }, h('button', { type: 'button', className: 'dsh-dm-link', onClick: openMonitor }, t('viewAll')))
                )
              )
            )
          }
          if (active.length > 0) {
            const lead = active[0]
            const percent = percentOf(lead)
            const waiting = lead.status === 'starting' || lead.stalled || !(typeof lead.speed === 'number' && lead.speed > 0)
            const liveMeta = waiting
              ? (lead.status === 'starting' ? t('connecting') : t('waitingForData'))
              : formatSpeed(lead.speed) + (lead.etaSeconds !== null ? ' · ' + t('eta') + ' ' + formatDuration(lead.etaSeconds) : '')
            return h('div', { className: 'dsh-dm-scope' },
              h(Style),
              h('div', { className: 'dsh-dm-dock dsh-dm-dock-active', role: 'group', 'aria-label': t('title') },
                h('div', { className: 'dsh-dm-dock-main' },
                  h('span', { className: 'dsh-dm-dock-icon' }, h(DownloadIcon, { size: 18 })),
                  h('div', { className: 'dsh-dm-dock-body' },
                    h('div', { className: 'dsh-dm-dock-line' },
                      h('span', { className: 'dsh-dm-dock-name', title: lead.path }, lead.name),
                      h('span', { className: 'dsh-dm-dock-meta' },
                        formatBytes(lead.bytes) + (lead.total !== null ? ' / ' + formatBytes(lead.total) + ' · ' + Math.floor(percent) + '%' : ' / ' + t('unknownTotal'))
                        + ' · ' + liveMeta
                      ),
                      active.length > 1 ? h('span', { className: 'dsh-dm-secondary' }, '+ ' + (active.length - 1) + ' ' + t('moreActive')) : null
                    ),
                    h(ProgressBar, { value: percent, tone: 'brand', active: true, label: lead.name })
                  ),
                  h('div', { className: 'dsh-dm-dock-actions' }, h('button', { type: 'button', className: 'dsh-dm-link', onClick: openMonitor }, t('viewAll')))
                )
              )
            )
          }
          // The newest *finished* event wins, not the newest started download:
          // a long download that started first must still announce its completion.
          const latest = downloads.filter(item => typeof item.finishedAt === 'number').sort((a, b) => b.finishedAt - a.finishedAt)[0]
          if (!latest) return null
          const age = Math.max(0, Date.now() - latest.finishedAt)
          const linger = latest.status === 'failed' ? 20000 : latest.status === 'completed' ? 12000 : 9000
          if (age > linger) return null
          const notice = latest.status === 'completed' ? t('completedNotice') : latest.status === 'cancelled' ? t('cancelledNotice') : t('failedNotice')
          const detail = latest.status === 'completed'
            ? formatBytes(latest.bytes) + ' · ' + t('took') + ' ' + formatDuration(latest.elapsedMs / 1000) + ' · ' + t('average') + ' ' + formatSpeed(latest.speed)
            : latest.status === 'failed' ? (latest.error || t('failedBody')) : t('cancelledBody')
          return h('div', { className: 'dsh-dm-scope' },
            h(Style),
            h('div', { className: 'dsh-dm-dock dsh-dm-dock-' + latest.status, role: 'status', 'aria-live': 'polite' },
              h('div', { className: 'dsh-dm-dock-main' },
                h('span', { className: 'dsh-dm-dock-icon' }, h(DownloadIcon, { size: 18 })),
                h('div', { className: 'dsh-dm-dock-body' },
                  h('div', { className: 'dsh-dm-dock-line' },
                    h('span', { className: 'dsh-dm-dock-name' }, notice + ' · ' + latest.name),
                    h('span', { className: 'dsh-dm-dock-meta' }, detail)
                  )
                ),
                h('div', { className: 'dsh-dm-dock-actions' }, h('button', { type: 'button', className: 'dsh-dm-link', onClick: openMonitor }, t('viewAll')))
              )
            )
          )
        }

        function MonitorButton() {
          const state = useMonitor()
          const active = state.snapshot && Array.isArray(state.snapshot.downloads) ? state.snapshot.downloads.filter(isActive).length : 0
          return h(React.Fragment, null,
            h(Style),
            h('button', { type: 'button', className: 'dsh-dm-entry dsh-dm-scope' + (active > 0 ? ' dsh-dm-entry-active' : ''), onClick: openMonitor, title: t('openMonitor'), 'aria-label': active > 0 ? t('openMonitor') + ', ' + active + ' ' + t('activeBadge') : t('openMonitor') },
              h(DownloadIcon, { size: 15 }),
              h('span', null, t('buttonLabel')),
              active > 0 ? h('span', { className: 'dsh-dm-badge' }, String(active)) : null
            )
          )
        }

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: () => t('title'),
          guide: [{ id: 'open', order: 60, title: () => t('title'), description: () => t('guideDescription'), icon: DownloadIcon }],
        }), 'download-monitor.tab-type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS,
        }, MonitorPanel)), 'download-monitor.panel')

        ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock', id: 'download-monitor', order: 40, locale: NS,
        }, MonitorDock)), 'download-monitor.dock')

        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'download-monitor', order: 30, locale: NS,
        }, MonitorButton)), 'download-monitor.entry')
      },
    }
  },
})
