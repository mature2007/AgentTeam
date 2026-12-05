import { cloneElement, createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { call } from '../client/api.js'
import { RoomAvatar } from '../client/mark.js'
import { NODE_TYPES, STATUS, TEMPLATES, graphError, layout, newNode, template } from './workflow-model.js'
import { Canvas, MailConfiguration } from './group-plan-parts.js'
import './workflow-studio.css'
import './group-conversation.css'

const activeRun = run => ['running', 'waiting', 'paused'].includes(run?.status)
const dateLabel = value => value ? new Date(value * 1000).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '尚未开始'
const button = (label, onClick, className = '', props = {}) => h('button', { type: 'button', className: `wf-btn ${className}`, onClick, ...props }, label)
const field = (label, control, hint) => h('label', { className: 'wf-field' }, h('span', null, label), cloneElement(control, { 'aria-label': label }), hint ? h('small', null, hint) : null)
const draftKey = roomId => `agentteam.group.draft.${roomId}`
const blankPlan = room => ({ name: `${room.name}的分工`, description: '', room_id: room.id, nodes: [] })

export function GroupConversation({ room, roster, actions, children }) {
  const [tab, setTab] = useState('chat')
  const [data, setData] = useState({ workflows: [], employees: [], connections: {} })
  const [flow, setFlow] = useState(() => blankPlan(room))
  const [selected, setSelected] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [runs, setRuns] = useState([])
  const [runId, setRunId] = useState('')
  const [brief, setBrief] = useState('')
  const [review, setReview] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [zoom, setZoom] = useState(.85)
  const [linkFrom, setLinkFrom] = useState('')
  const flowRef = useRef(flow)
  flowRef.current = flow
  const plans = data.workflows.filter(item => item.room_id === room.id)
  const unattached = data.workflows.filter(item => !item.room_id)
  const run = runs.find(item => item.id === runId) || runs[0]
  const shownFlow = tab === 'results' && run ? run.definition : flow
  const node = shownFlow.nodes.find(item => item.id === selected)
  const employees = data.employees.filter(item => room.members.includes(item.id))
  const isActive = runs.some(activeRun)

  const refresh = async () => {
    const result = await call('workflow-studio-list')
    setData(result)
    return result
  }
  useEffect(() => {
    let alive = true
    call('workflow-studio-list').then(result => {
      if (!alive) return
      setData(result)
      let draft
      try { draft = JSON.parse(sessionStorage.getItem(draftKey(room.id)) || 'null') } catch {}
      const saved = result.workflows.find(item => item.room_id === room.id)
      if (draft?.flow?.room_id === room.id && Array.isArray(draft.flow.nodes)) {
        setFlow(draft.flow); setBrief(draft.brief || ''); setDirty(true)
        setNotice('已恢复未保存的分工')
      } else if (saved) setFlow(saved)
      setLoading(false)
    }).catch(failure => { if (alive) { setError(failure.message); setLoading(false) } })
    return () => { alive = false }
  }, [room.id])
  useEffect(() => {
    if (!flow.id) { setRuns([]); return undefined }
    let alive = true
    const update = async () => {
      try {
        const result = await call('workflow-studio-runs', { id: flow.id })
        if (alive) setRuns(result.runs)
      } catch (failure) { if (alive) setError(failure.message) }
    }
    update()
    const timer = setInterval(update, 2500)
    return () => { alive = false; clearInterval(timer) }
  }, [flow.id])
  useEffect(() => {
    if (dirty) {
      try { sessionStorage.setItem(draftKey(room.id), JSON.stringify({ flow, brief })) } catch { setError('无法保留草稿，请保存分工后再离开') }
    }
  }, [flow, brief, dirty, room.id])
  useEffect(() => {
    if (!dirty) return undefined
    const warn = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    if (!linkFrom) return undefined
    const cancel = event => { if (event.key === 'Escape') setLinkFrom('') }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [linkFrom])

  const updateFlow = changes => { setFlow(previous => ({ ...previous, ...changes })); setDirty(true); setNotice('') }
  const updateNode = (id, changes) => updateFlow({ nodes: flowRef.current.nodes.map(item => item.id === id ? { ...item, ...changes } : item) })
  const execute = async operation => {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try { return await operation() } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const save = async () => {
    if (!flowRef.current.nodes.length) throw new Error('先添加一个步骤，或选择一种分工方式')
    const invalid = graphError(flowRef.current.nodes)
    if (invalid) throw new Error(invalid)
    const saved = await call('workflow-studio-save', { ...flowRef.current, room_id: room.id })
    setFlow(saved); flowRef.current = saved; setDirty(false)
    sessionStorage.removeItem(draftKey(room.id))
    await refresh(); setNotice('分工已保存')
    return saved
  }
  const switchPlan = next => {
    if (!next || (dirty && !window.confirm('当前分工尚未保存，确认切换？'))) return
    sessionStorage.removeItem(draftKey(room.id))
    setFlow(next); setSelected(null); setDirty(false); setRuns([]); setRunId(''); setError(''); setNotice(''); setLinkFrom('')
  }
  const useTemplate = id => {
    if (flow.nodes.length && !window.confirm('用模板替换当前分工？历史执行结果会保留。')) return
    updateFlow({ ...template(id, room.id), id: flow.id, revision: flow.revision })
    setSelected(null); setTemplateOpen(false); setTab('plan'); setLinkFrom('')
  }
  const add = kind => {
    const added = newNode(kind, flow.nodes.length)
    if (flow.nodes.length) added.depends = [flow.nodes[flow.nodes.length - 1].id]
    updateFlow({ nodes: [...flow.nodes, added] }); setSelected(added.id)
  }
  const changeDependency = (target, dependency, checked) => {
    const changed = flow.nodes.map(item => item.id === target ? { ...item, depends: checked ? [...new Set([...item.depends, dependency])] : item.depends.filter(id => id !== dependency) } : item)
    const invalid = graphError(changed)
    if (invalid) { setError(invalid); return }
    updateFlow({ nodes: changed }); setError('')
  }
  const connect = target => {
    if (linkFrom && linkFrom !== target) changeDependency(target, linkFrom, true)
    setLinkFrom('')
  }
  const start = () => execute(async () => {
    const saved = dirty || !flow.id ? await save() : flow
    const created = await call('workflow-studio-start', { id: saved.id, revision: saved.revision, brief })
    setRuns(previous => [created, ...previous]); setRunId(created.id); setTab('results'); setSelected(created.definition.nodes[0].id)
  })
  const control = action => execute(async () => {
    const updated = await call('workflow-studio-control', { id: run.id, action, node_id: selected, note: review })
    setRuns(previous => previous.map(item => item.id === updated.id ? updated : item)); setReview('')
  })
  const inspector = node && tab === 'plan' ? h('aside', { className: 'gc-inspector', 'aria-label': '编辑步骤' },
    h('div', { className: 'gc-section-head' }, h('strong', null, '编辑步骤'), button('完成', () => setSelected(null))),
    field('步骤名称', h('input', { value: node.name, maxLength: 80, onChange: event => updateNode(node.id, { name: event.target.value }) })),
    node.kind === 'agent' ? field('交给谁', h('select', { value: node.assignee, onChange: event => updateNode(node.id, { assignee: event.target.value }) },
      h('option', { value: '' }, '选择群成员'), employees.map(item => h('option', { key: item.id, value: item.id }, item.name)))) :
      field('负责人', h('input', { value: node.assignee, maxLength: 100, placeholder: '填写负责人', onChange: event => updateNode(node.id, { assignee: event.target.value }) })),
    field('做什么', h('textarea', { value: node.instruction, rows: 4, maxLength: 4000, onChange: event => updateNode(node.id, { instruction: event.target.value }) })),
    field('怎样算完成', h('textarea', { value: node.acceptance, rows: 3, maxLength: 2000, onChange: event => updateNode(node.id, { acceptance: event.target.value }) })),
    node.kind === 'mail' ? field('收件人', h('input', { value: node.recipient, maxLength: 300, placeholder: 'name@example.com', onChange: event => updateNode(node.id, { recipient: event.target.value }) }), '只保存草稿，发送前仍需确认。') : null,
    h('details', { className: 'gc-details' }, h('summary', null, '先后顺序'),
      h('p', null, '等待勾选的步骤完成；不勾选则可直接开始。'),
      flow.nodes.filter(item => item.id !== node.id).map(item => h('label', { key: item.id, className: 'gc-check' },
        h('input', { type: 'checkbox', checked: node.depends.includes(item.id), onChange: event => changeDependency(node.id, item.id, event.target.checked) }), item.name))),
    button('删除步骤', () => { updateFlow({ nodes: flow.nodes.filter(item => item.id !== node.id).map(item => ({ ...item, depends: item.depends.filter(id => id !== node.id) })) }); setSelected(null) }, 'wf-danger')) : null

  return h('section', { className: 'gc-room wf-dialog', 'aria-label': `${room.name}群聊` },
    h('header', { className: 'gc-header' }, h(RoomAvatar, { room, roster, size: 34 }),
      h('div', { className: 'gc-title' }, h('h1', null, room.name), h('span', null, `${room.members.length} 位成员`)),
      button('搜索', () => actions.openGroupSearch(room.id), 'gc-settings', { 'aria-label': '搜索群消息' }),
      button('群设置', () => actions.toggleDetails(room.sessionId || room.id), 'gc-settings'),
      button('···', event => { const rect = event.currentTarget.getBoundingClientRect(); actions.openMenu({ kind: 'room', id: room.id, x: rect.right, y: rect.bottom }) }, 'gc-settings', { 'aria-label': '群聊操作' })),
    h('nav', { className: 'gc-tabs', 'aria-label': '群聊内容' },
      [['chat', '聊天'], ['plan', '分工'], ['results', '结果']].map(([key, label]) => button(label, () => { setTab(key); setSelected(null) }, tab === key ? 'is-active' : '', { key, 'aria-pressed': tab === key })),
      isActive ? h('span', { className: 'gc-live' }, STATUS[runs.find(activeRun).status]) : null),
    h('div', { className: 'gc-chat', hidden: tab !== 'chat' }, children),
    tab !== 'chat' ? h('div', { className: 'gc-content' },
      error ? h('div', { className: 'wf-message wf-error', role: 'alert' }, error, button('关闭', () => setError(''))) : null,
      notice ? h('div', { className: 'wf-message', role: 'status' }, notice) : null,
      tab === 'plan' ? h(Fragment, null,
        h('div', { className: 'gc-page-head' }, h('div', null, h('h2', null, '群内分工')),
          h('div', { className: 'gc-actions' }, button(dirty ? '保存分工' : '保存', () => execute(save), '', { disabled: busy || loading || !flow.nodes.length }),
            button('开始任务', start, 'wf-primary', { disabled: busy || loading || isActive || !flow.nodes.length }))),
        h('div', { className: 'gc-plan-tools' }, button('选择模板', () => setTemplateOpen(value => !value), '', { 'aria-expanded': templateOpen }),
          flow.nodes.length ? button(advanced ? '按步骤查看' : '查看连线', () => { setAdvanced(value => !value); setSelected(null) }) : null,
          button('邮箱与连接', () => setSettingsOpen(value => !value), '', { 'aria-expanded': settingsOpen }),
          plans.length > 1 ? h('select', { 'aria-label': '选择已有分工', value: flow.id || '', onChange: event => switchPlan(plans.find(item => item.id === event.target.value)) }, h('option', { value: '', disabled: true }, '选择已有分工'), plans.map(item => h('option', { key: item.id, value: item.id }, item.name))) : null,
          h('span', { className: 'gc-save-status' }, dirty ? '未保存' : flow.id ? '已保存' : '')),
        templateOpen ? h('div', { className: 'gc-templates' }, TEMPLATES.map(item => h('button', { key: item.id, onClick: () => useTemplate(item.id) }, h('strong', null, item.name))),
          unattached.length ? h('details', { className: 'gc-details' }, h('summary', null, '使用以前保存的分工'), unattached.map(item => button(item.name, () => { updateFlow({ ...item, room_id: room.id }); setTemplateOpen(false) }, '', { key: item.id }))) : null) : null,
        settingsOpen ? h('section', { className: 'gc-connections' },
          h('div', { className: 'gc-section-head' }, h('strong', null, '邮箱与连接'), button('收起', () => setSettingsOpen(false))),
          h(MailConfiguration, { onRefresh: refresh, onClose: () => setSettingsOpen(false) }),
          h('p', { className: 'wf-hint' }, '跨设备自动派发尚未接入，当前使用人工交接。')) : null,
        !flow.nodes.length ? h('div', { className: 'gc-empty' }, h('h3', null, '暂无分工'),
          button('添加第一步', () => add('agent'), 'wf-primary', { disabled: loading })) :
        h('div', { className: `gc-plan-body ${node ? 'has-inspector' : ''} ${advanced ? 'is-canvas' : ''}` },
          advanced ? h('div', { className: 'gc-canvas' }, h('div', { className: 'gc-canvas-actions' }, button('自动排列', () => updateFlow({ nodes: layout(flow.nodes) })), h('span', null, linkFrom ? '选择下一步左侧圆点' : '拖动步骤调整位置，点击圆点连接')),
            h(Canvas, { flow, selected, setSelected, employees: data.employees, zoom, setZoom, linkFrom, setLinkFrom, connect, updateNode })) :
            h('div', { className: 'gc-steps' }, flow.nodes.map((item, index) => h('button', { key: item.id, className: `gc-step ${selected === item.id ? 'is-active' : ''}`, onClick: () => setSelected(item.id) },
              h('span', { className: 'gc-step-number' }, index + 1), h('div', { className: 'gc-step-copy' }, h('strong', null, item.name), h('p', null, item.instruction || '填写要完成的事情'),
                h('span', null, item.depends.length ? `在「${item.depends.map(id => flow.nodes.find(other => other.id === id)?.name).join('、')}」之后` : '开始时执行')),
              h('div', { className: 'gc-step-owner' }, h('strong', null, employees.find(person => person.id === item.assignee)?.name || item.assignee || (item.kind === 'agent' ? '选择成员' : '待确认负责人')), h('span', null, NODE_TYPES[item.kind].label)),
              h('span', { className: 'gc-step-edit' }, '编辑')))), inspector),
        h('div', { className: 'gc-plan-bottom' },
          flow.nodes.length ? h('details', { className: 'gc-add-step' }, h('summary', null, '＋ 添加步骤'), h('div', null, Object.entries(NODE_TYPES).map(([kind, item]) => button(item.label, event => { add(kind); event.currentTarget.closest('details').removeAttribute('open') }, '', { key: kind, disabled: flow.nodes.length >= 40 })))) : null,
          flow.nodes.length ? field('这次要做什么', h('textarea', { value: brief, rows: 2, maxLength: 4000, placeholder: '例如：为新品准备面向英国市场的一周内容。', onChange: event => setBrief(event.target.value) })) : null,
          flow.id ? h('details', { className: 'gc-details gc-plan-more' }, h('summary', null, '更多操作'),
            field('分工名称', h('input', { value: flow.name, onChange: event => updateFlow({ name: event.target.value }), maxLength: 80 })),
            button('删除这份分工', () => execute(async () => {
              if (!window.confirm('删除这份分工？群聊和历史执行记录不会删除。')) return
              await call('workflow-studio-delete', { id: flow.id, revision: flow.revision })
              const result = await refresh(); setDirty(false); sessionStorage.removeItem(draftKey(room.id)); setFlow(result.workflows.find(item => item.room_id === room.id) || blankPlan(room)); setSelected(null)
            }), 'wf-danger', { disabled: busy || isActive })) : null)) :
      h('section', { className: 'gc-results' },
        h('div', { className: 'gc-page-head' }, h('div', null, h('h2', null, '进展与交付'))),
        !run ? h('div', { className: 'gc-empty' }, h('h3', null, '还没有任务结果'), button('去安排分工', () => setTab('plan'), 'wf-primary')) :
          h(Fragment, null, h('div', { className: 'wf-run-toolbar' }, h('select', { 'aria-label': '选择任务记录', value: run.id, onChange: event => { setRunId(event.target.value); setSelected(null) } },
            runs.map(item => h('option', { key: item.id, value: item.id }, `${dateLabel(item.created_at)} · ${STATUS[item.status]}`))), h('span', { className: `wf-status ${run.status}` }, STATUS[run.status]),
            activeRun(run) ? h(Fragment, null, button(run.status === 'paused' ? '继续' : '暂停', () => control(run.status === 'paused' ? 'resume' : 'pause'), '', { disabled: busy }),
              button('停止', () => { if (window.confirm('停止这次任务？已产生的结果会保留。')) control('cancel') }, 'wf-danger', { disabled: busy })) : null),
          h('div', { className: 'wf-run-content' },
            h('div', { className: 'wf-run-steps' }, h('div', { className: 'wf-run-summary' }, h('small', null, '这次任务'), h('p', null, run.brief || '按群内分工执行'), run.error ? h('p', { className: 'wf-error-text' }, run.error) : null),
              run.definition.nodes.map((item, index) => h('button', { key: item.id, className: `wf-run-step ${selected === item.id ? 'is-active' : ''}`, onClick: () => { setSelected(item.id); setReview('') } },
                h('span', { className: `wf-step-number ${run.nodes[item.id].status}` }, run.nodes[item.id].status === 'done' ? '✓' : index + 1),
                h('span', null, h('strong', null, item.name), h('small', null, data.employees.find(person => person.id === item.assignee)?.name || item.assignee || NODE_TYPES[item.kind].label)),
                h('span', { className: `wf-status ${run.nodes[item.id].status}` }, STATUS[run.nodes[item.id].status]))),
              h('details', { className: 'wf-events' }, h('summary', null, '查看过程'), run.events.map((event, index) => h('p', { key: index }, h('time', null, dateLabel(event.at)), ' ', event.message)))),
            h('aside', { className: 'wf-output' }, node ? h(Fragment, null, h('h3', null, node.name), h('p', { className: 'wf-hint' }, node.acceptance),
              run.nodes[node.id].error ? h('p', { className: 'wf-error-text' }, run.nodes[node.id].error) : null,
              h('pre', null, run.nodes[node.id].output || '还没有交付内容。'),
              (run.nodes[node.id].files || []).map(file => h('p', { key: file, className: 'wf-file' }, '附件：', file)),
              run.nodes[node.id].draft_id ? h('p', { className: 'wf-hint' }, '邮件草稿已保存。确认本步骤不会发送邮件。') : null,
              run.nodes[node.id].status === 'waiting' && activeRun(run) ? h('div', { className: 'wf-review-box' }, h('strong', null, node.kind === 'handoff' ? '提交交付内容' : '需要你确认'),
                field('交付内容或意见', h('textarea', { value: review, rows: 4, maxLength: 8000, placeholder: '填写成果链接、交付内容或审核意见。', onChange: event => setReview(event.target.value) })),
                h('div', { className: 'wf-row' }, button('不通过', () => control('reject'), 'wf-danger', { disabled: busy || !review.trim() }), button('确认并继续', () => control('approve'), 'wf-primary', { disabled: busy || !review.trim() }))) : null)
              : h('div', { className: 'gc-empty' }, h('p', null, '选择一个步骤，查看交付内容。'))))))) : null)
}
