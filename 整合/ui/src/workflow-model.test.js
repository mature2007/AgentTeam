import assert from 'node:assert/strict'
import test from 'node:test'
import { graphError, layout, newNode, template } from './workflow-model.js'

test('templates contain valid acyclic graphs with distinct IDs', () => {
  for (const name of ['content', 'research', 'review']) {
    const flow = template(name, 'room-test')
    assert.equal(graphError(flow.nodes), '')
    assert.equal(new Set(flow.nodes.map(node => node.id)).size, flow.nodes.length)
    assert.equal(flow.room_id, 'room-test')
  }
})

test('cycles, self-links and missing dependencies are rejected', () => {
  const first = newNode('agent')
  const second = newNode('agent')
  first.depends = [second.id]
  second.depends = [first.id]
  assert.ok(graphError([first, second]))
  first.depends = [first.id]
  assert.ok(graphError([first]))
  first.depends = ['missing']
  assert.ok(graphError([first]))
})

test('auto layout keeps upstream nodes before downstream nodes without mutating source', () => {
  const flow = template('research')
  const before = JSON.stringify(flow)
  const arranged = layout(flow.nodes)
  assert.equal(JSON.stringify(flow), before)
  for (const node of arranged) {
    for (const dependency of node.depends) assert.ok(arranged.find(item => item.id === dependency).position.x < node.position.x)
  }
})
