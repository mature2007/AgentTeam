import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { TOUR_SEEN_KEY, hasSectionTour, stepsForTour } from '../client/settings-tour.js'
import { ZH } from '../client/locales/zh.js'

const unavailablePages = ['local-agents', 'deepseek-services', 'im', 'phone', 'computer', 'browser']

test('first-run guide only walks through connected AgentTeam workflows', () => {
  const steps = stepsForTour('full')

  assert.equal(TOUR_SEEN_KEY, 'ds-bot:settings-tour-v2')
  assert.deepEqual(steps.map(step => step.page), ['models', 'bots', 'groups', 'schedules', 'connectors'])
  assert.equal(steps.some(step => unavailablePages.includes(step.page)), false)
  assert.equal(JSON.stringify(steps).toLowerCase().includes('phone'), false)
  assert.equal(steps.find(step => step.page === 'schedules')?.fallback?.target, 'open-plugins')
})

test('model-less installations start with the working Bot model selector', () => {
  const steps = stepsForTour('full', { hasProviders: false })

  assert.equal(steps[0].page, 'bot-models')
  assert.equal(steps[0].target, 'bm-bar')
})

test('unavailable settings pages do not advertise section guides', () => {
  for (const page of unavailablePages) assert.equal(hasSectionTour(page), false, page)
  for (const page of ['models', 'bots', 'groups', 'schedules', 'connectors', 'api', 'capabilities', 'secrets']) {
    assert.equal(hasSectionTour(page), true, page)
  }
})

test('every first-run step points at a rendered control and has Chinese copy', () => {
  const sources = [
    '../client/providers-page.js',
    '../client/settings.js',
    '../client/schedules.js',
    '../client/connectors-page.js',
  ].map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n')

  for (const step of stepsForTour('full')) {
    assert.equal(sources.includes(`'${step.target}'`), true, step.target)
    assert.equal(typeof ZH[step.title], 'string', step.title)
    assert.equal(typeof ZH[step.cue], 'string', step.cue)
    if (step.fallback) {
      assert.equal(sources.includes(`'${step.fallback.target}'`), true, step.fallback.target)
      assert.equal(typeof ZH[step.fallback.title], 'string', step.fallback.title)
      assert.equal(typeof ZH[step.fallback.cue], 'string', step.fallback.cue)
    }
  }
})
