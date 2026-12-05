import { cloneElement, createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { call } from '../client/api.js'
import { NODE_TYPES } from './workflow-model.js'

const button = (label, onClick, className = '', props = {}) => h('button', { type: 'button', className: `wf-btn ${className}`, onClick, ...props }, label)
const field = (label, control, hint) => h('label', { className: 'wf-field' }, h('span', null, label), cloneElement(control, { 'aria-label': label }), hint ? h('small', null, hint) : null)

export function Canvas({ flow, selected, setSelected, employees, zoom, setZoom, linkFrom, setLinkFrom, connect, updateNode }) {
  const drag = useRef(null)
  const wrapper = useRef(null)
  const width = Math.max(1050, ...flow.nodes.map(node => node.position.x + 320))
  const height = Math.max(650, ...flow.nodes.map(node => node.position.y + 230))
  const fit = () => {
    if (wrapper.current) setZoom(Math.max(.3, Math.min(1, (wrapper.current.clientWidth - 35) / width, (wrapper.current.clientHeight - 30) / height)))
  }
  useEffect(() => { fit() }, [flow.id, flow.nodes.length])
  const pointerDown = (event, node) => {
    if (event.target.closest('button') || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: node.id, x: event.clientX, y: event.clientY, start: node.position }
    setSelected(node.id)
  }
  const pointerMove = event => {
    if (!drag.current) return
    const origin = drag.current
    updateNode(origin.id, { position: {
      x: Math.max(0, Math.min(6000, Math.round(origin.start.x + (event.clientX - origin.x) / zoom))),
      y: Math.max(0, Math.min(6000, Math.round(origin.start.y + (event.clientY - origin.y) / zoom))),
    } })
  }
  return h('div', { className: 'wf-canvas-wrap', ref: wrapper },
    h('div', { className: 'wf-canvas-scroll', onClick: event => { if (event.target.classList.contains('wf-canvas')) setSelected(null) } },
      h('div', { style: { width: width * zoom, height: height * zoom } },
        h('div', { className: 'wf-canvas', style: { width, height, transform: `scale(${zoom})` } },
          h('svg', { className: 'wf-edges', width, height, 'aria-hidden': true },
            h('defs', null, h('marker', { id: 'wf-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' }, h('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'currentColor' }))),
            flow.nodes.flatMap(node => node.depends.map(dependency => {
              const source = flow.nodes.find(item => item.id === dependency)
              if (!source) return null
              const startX = source.position.x + 244, startY = source.position.y + 74
              const endX = node.position.x, endY = node.position.y + 74
              const offset = Math.max(65, Math.abs(endX - startX) / 2)
              return h('path', { key: `${dependency}-${node.id}`, d: `M${startX},${startY} C${startX + offset},${startY} ${endX - offset},${endY} ${endX},${endY}`, className: selected === node.id || selected === dependency ? 'is-active' : '', markerEnd: 'url(#wf-arrow)' })
            }))),
          flow.nodes.map((node, index) => {
            const kind = NODE_TYPES[node.kind]
            const person = employees.find(item => item.id === node.assignee)
            return h('article', { key: node.id, className: `wf-node ${selected === node.id ? 'is-selected' : ''} ${linkFrom === node.id ? 'is-linking' : ''}`, style: { left: node.position.x, top: node.position.y },
              onPointerDown: event => pointerDown(event, node), onPointerMove: pointerMove,
              onPointerUp: () => { drag.current = null }, onPointerCancel: () => { drag.current = null },
              onClick: () => setSelected(node.id) },
              h('button', { className: `wf-port wf-port-in ${linkFrom ? 'is-ready' : ''}`, title: `连接到${node.name}`, 'aria-label': `连接到${node.name}`, onClick: event => { event.stopPropagation(); connect(node.id) } }),
              h('div', { className: 'wf-node-top' }, h('span', { className: `wf-node-icon ${kind.color}` }, kind.icon), h('span', null, kind.label), h('small', null, String(index + 1).padStart(2, '0'))),
              h('button', { className: 'wf-node-title', onClick: () => setSelected(node.id) }, node.name),
              h('p', null, node.instruction || '点击配置任务与验收标准'),
              h('div', { className: 'wf-node-bottom' }, h('span', { className: `wf-avatar ${node.assignee ? '' : 'is-empty'}` }, (person?.name || node.assignee || '?').slice(0, 1)),
                h('span', null, person?.name || node.assignee || (node.kind === 'agent' ? '待分配员工' : '人工确认')), h('small', null, node.depends.length ? `${node.depends.length} 项依赖` : '起始步骤')),
              h('button', { className: 'wf-port wf-port-out', title: `从${node.name}连接`, 'aria-label': `从${node.name}连接`, onClick: event => { event.stopPropagation(); setLinkFrom(linkFrom === node.id ? '' : node.id) } }))
          })))),
    h('div', { className: 'wf-canvas-controls' }, button('−', () => setZoom(value => Math.max(.45, value - .1)), '', { 'aria-label': '缩小画布' }),
      h('span', null, `${Math.round(zoom * 100)}%`), button('＋', () => setZoom(value => Math.min(1.3, value + .1)), '', { 'aria-label': '放大画布' }), button('适应', fit)))
}

export function MailConfiguration({ onRefresh, onClose }) {
  const [config, setConfig] = useState(null)
  const [providers, setProviders] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    call('workflow-studio-mail').then(result => {
      if (alive) { setConfig({ ...result.status, password: '' }); setProviders(result.providers) }
    }).catch(error => { if (alive) { setMessage(error.message); setFailed(true) } })
    return () => { alive = false }
  }, [])
  const update = (key, value) => setConfig(previous => ({ ...previous, [key]: value }))
  const save = async test => {
    setBusy(true); setMessage(''); setFailed(false)
    try {
      const saved = await call('workflow-studio-mail-save', config)
      setConfig({ ...saved.status, password: '' })
      if (test) {
        const result = await call('workflow-studio-mail-test')
        const summary = result.result
        setFailed(!result.ok)
        setMessage(result.ok ? '连接测试通过，未发送邮件。' : (typeof summary === 'string' ? summary : summary?.detail || summary?.note || summary?.error || [summary?.imap, summary?.smtp].filter(Boolean).join('；') || '连接测试未通过，请检查授权码和邮箱服务设置。'))
      } else setMessage('邮箱配置已保存。可以测试连接后再用于交付。')
      await onRefresh()
    } catch (error) { setMessage(error.message); setFailed(true) } finally { setBusy(false) }
  }
  return h('section', { className: 'wf-mail-config', 'aria-label': '邮箱连接配置' },
    h('div', { className: 'wf-inspector-title' }, h('strong', null, '邮箱连接配置'), button('收起', onClose)),
    config ? h(Fragment, null,
      h('div', { className: 'wf-mail-grid' },
        field('邮箱服务商', h('select', { value: config.provider, onChange: event => update('provider', event.target.value) }, providers.map(item => h('option', { key: item.id, value: item.id }, item.label)))),
        field('邮箱账号', h('input', { value: config.user, autoComplete: 'username', onChange: event => update('user', event.target.value), placeholder: 'name@example.com' })),
        field('邮箱授权码', h('input', { type: 'password', value: config.password, autoComplete: 'new-password', onChange: event => update('password', event.target.value), placeholder: config.has_password ? '留空保留已保存的授权码' : '填写邮箱授权码' }), 'QQ / 163 等邮箱请使用授权码，不是登录密码。'),
        config.provider === 'custom' ? h(Fragment, null,
          field('IMAP 主机', h('input', { value: config.imap_host, onChange: event => update('imap_host', event.target.value) })),
          field('IMAP 端口', h('input', { type: 'number', value: config.imap_port, onChange: event => update('imap_port', event.target.value) })),
          field('SMTP 主机', h('input', { value: config.smtp_host, onChange: event => update('smtp_host', event.target.value) })),
          field('SMTP 端口', h('input', { type: 'number', value: config.smtp_port, onChange: event => update('smtp_port', event.target.value) }))) : null),
      h('div', { className: 'wf-row' }, button('保存配置', () => save(false), '', { disabled: busy }), button(busy ? '处理中…' : '保存并测试连接', () => save(true), 'wf-primary', { disabled: busy }))) : h('p', { className: 'wf-hint' }, '正在加载邮箱设置…'),
    message ? h('p', { className: failed ? 'wf-error-text' : 'wf-hint', role: failed ? 'alert' : 'status' }, message) : null)
}
