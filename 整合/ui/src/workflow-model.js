export const NODE_TYPES = {
  agent: { label: '员工执行', icon: '✦', color: 'violet', description: '交给指定员工执行' },
  review: { label: '人工确认', icon: '✓', color: 'amber', description: '确认交付，再继续下一步' },
  mail: { label: '邮件草稿', icon: '↗', color: 'blue', description: '将上游结果保存为邮件草稿' },
  handoff: { label: '交接', icon: '⇄', color: 'green', description: '由协作者提交交付内容' },
}

export const STATUS = {
  pending: '未开始', running: '运行中', waiting: '待人工处理', paused: '已暂停',
  done: '已完成', completed: '已完成', failed: '失败', rejected: '未通过',
  cancelled: '已停止', interrupted: '已中断',
}

export function newNode(kind, index = 0) {
  return {
    id: `step-${crypto.randomUUID().slice(0, 8)}`, kind, name: NODE_TYPES[kind].label,
    assignee: '', instruction: '', acceptance: '', recipient: '', depends: [],
    position: { x: 50 + (index % 3) * 320, y: 60 + Math.floor(index / 3) * 210 },
  }
}

export const TEMPLATES = [
  { id: 'content', name: '出海内容生产', caption: '洞察 → 创作 → 审核 → 交付', icon: '✦', count: 6 },
  { id: 'research', name: '市场研究与决策', caption: '多角度研究，汇总形成建议', icon: '◎', count: 4 },
  { id: 'review', name: '团队交付与审核', caption: '人工交接与审批，可直接试跑', icon: '✓', count: 3 },
]

export function template(id = 'content', roomId = '') {
  const definitions = {
    content: [
      ['agent', '市场与受众洞察', '明确目标市场、用户画像和选题方向；提供资料来源。', [], 40, 200],
      ['agent', '文案与本地化', '根据洞察产出适配目标市场的文案，标注语言和渠道。', [0], 360, 65],
      ['agent', '视觉创意方案', '根据洞察整理视觉方向、素材需求与制作说明。', [0], 360, 330],
      ['review', '品牌与内容审核', '检查事实、品牌表达及交付完整性。通过后再继续。', [1, 2], 680, 200],
      ['agent', '汇总交付包', '汇总已审核内容，给出可执行的发布清单。不直接对外发布。', [3], 1000, 200],
      ['handoff', '团队接收与发布', '由负责发布的同事接收交付包，完成后提交链接或交付说明。', [4], 1320, 200],
    ],
    research: [
      ['agent', '竞品研究', '研究竞品定位、价格与渠道，保留资料来源。', [], 50, 70],
      ['agent', '用户需求研究', '研究用户需求和评价，区分事实与推断。', [], 50, 330],
      ['agent', '形成市场建议', '交叉验证两份研究，输出机会、风险与行动建议。', [0, 1], 380, 200],
      ['review', '决策审核', '审核证据与建议，给出明确决策和下一步。', [2], 710, 200],
    ],
    review: [
      ['handoff', '提交任务材料', '填写任务背景、资料链接和交付内容。', [], 50, 200],
      ['review', '负责人审核', '核对材料和交付内容，填写审核意见。', [0], 380, 200],
      ['handoff', '确认交付', '确认接收，填写交付地址或验收说明。', [1], 710, 200],
    ],
  }
  const chosen = TEMPLATES.find(item => item.id === id) || TEMPLATES[0]
  const rows = definitions[chosen.id]
  const nodes = rows.map(([kind, name, instruction, , x, y], index) => ({
    ...newNode(kind, index), name, instruction, position: { x, y },
    acceptance: kind === 'review' ? '审核人明确确认通过，并记录意见。' : '交付内容完整，可追溯、可复用。',
  }))
  rows.forEach((row, index) => { nodes[index].depends = row[3].map(dependency => nodes[dependency].id) })
  return { name: chosen.name, description: chosen.caption, room_id: roomId, nodes }
}

export function graphError(nodes) {
  const ids = new Set(nodes.map(node => node.id))
  if (nodes.some(node => node.depends.some(id => !ids.has(id) || id === node.id))) return '依赖节点无效'
  const visited = new Set()
  while (visited.size < ids.size) {
    const next = nodes.filter(node => !visited.has(node.id) && node.depends.every(id => visited.has(id)))
    if (!next.length) return '不能形成循环依赖，请调整连线'
    next.forEach(node => visited.add(node.id))
  }
  return ''
}

export function layout(nodes) {
  const levels = new Map()
  for (let pass = 0; pass < nodes.length; pass += 1) {
    nodes.forEach(node => {
      if (node.depends.every(id => levels.has(id))) levels.set(node.id, Math.max(-1, ...node.depends.map(id => levels.get(id))) + 1)
    })
  }
  const counts = new Map()
  return nodes.map(node => {
    const level = levels.get(node.id) || 0
    const row = counts.get(level) || 0
    counts.set(level, row + 1)
    return { ...node, position: { x: 50 + level * 320, y: 80 + row * 220 } }
  })
}
