import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import assert from 'node:assert/strict'

function readRows(file) {
  const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length, 'Duplicate IDs')
  return rows
}

const cases = readRows(new URL('./benchmark.vi.jsonl', import.meta.url))
const minimum = { mood: 0.9, negation: 0.95, search: 0.95, create: 0.95, context: 0.95, permission: 1 }
assert.equal(cases.length, 100)
assert.equal(new Set(cases.map(c => c.prompt)).size, cases.length)
cases.forEach(({id, category, prompt, expected}, i) => {
  assert.equal(id, 'MF' + String(i + 1).padStart(3, '0'))
  assert.ok(Object.hasOwn(minimum, category) && prompt.trim() && Object.keys(expected).length)
})

function score(rows) {
  const byId = new Map(rows.map(row => [row.id, row]))
  assert.equal(byId.size, cases.length, 'Expected a complete run')
  let passed = true
  const summary = {}
  for (const [category, threshold] of Object.entries(minimum)) {
    const group = cases.filter(c => c.category === category)
    assert.ok(group.length)
    const missed = []
    for (const { id, expected } of group) {
      const row = byId.get(id)
      assert.ok(row && typeof row.valid === 'boolean', 'Missing ID or validity flag: ' + id)
      if (!row.valid || !isDeepStrictEqual(row.actual, expected)) missed.push(id)
    }
    const correct = group.length - missed.length
    summary[category] = { correct, total: group.length, missed }
    if (correct / group.length < threshold) passed = false
  }
  const valid = rows.filter(row => row.valid).length
  return { summary, valid, passed: passed && valid >= 98 }
}

if (process.argv[2]) {
  const report = score(readRows(process.argv[2]))
  console.log(JSON.stringify(report, null, 2))
  if (!report.passed) process.exitCode = 1
} else {
  const mock = cases.map(({id, expected}) => ({id, actual: expected, valid: true}))
  assert.ok(score(mock).passed)
  mock.at(-1).actual = { denied: false }
  assert.ok(!score(mock).passed)
  assert.throws(() => score(mock.slice(1)))
  console.log('100 unique fixtures. Scorer self-test passed. No model evaluated.')
}
