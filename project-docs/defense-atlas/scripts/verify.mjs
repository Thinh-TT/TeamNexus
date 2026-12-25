import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { read, files, home, endpoints, revision } from './source.mjs'
const atlas = JSON.parse(readFileSync(home + '/atlas.json', 'utf8'))
const { flows, groups, sources, tables } = atlas
const ids = new Set(flows.map((f) => f.id))
const matching = (re) => flows.filter((f) => re.test(f.id)).length
import { lessons, subjects, paths } from '../content/study.mjs'
const book = new Map(lessons.map((l) => [l.id, l]))
assert.equal(book.size, lessons.length)
assert.equal(subjects.length, 12)
assert.equal(paths.length, 6)
subjects.forEach((name, i) =>
  assert.ok(
    lessons.some((l) => l.group === i + 1),
    name,
  ),
)
const checked = new Set()
function validateLesson(id, ancestors = []) {
  assert.ok(!ancestors.includes(id), 'Vòng lặp tiền đề ' + id)
  if (checked.has(id)) return
  const l = book.get(id)
  assert.ok(l && subjects[l.group - 1] && /^[a-z]+$/.test(id), id)
  const flow = flows.find((f) => f.id === l.flow)
  assert.ok(flow?.steps[l.step], id)
  assert.ok(
    paths.some((p) => p.ids.includes(id)),
    id,
  )
  for (const value of [l.title, l.basic, l.use, l.question, l.answer, l.depth, l.reference, ...l.diagram])
    assert.ok(value?.trim(), id)
  assert.ok(l.diagram.length >= 2 && l.terms.length && l.items.length >= 3, id)
  for (const pair of l.terms) assert.ok(pair.length === 2 && pair.every((x) => x.trim()), id)
  for (const item of l.items) {
    assert.ok(Object.values(item).every((x) => x?.trim()) && item.right !== item.wrong, id)
  }
  assert.equal(new Set(l.items.map((x) => x.prompt)).size, l.items.length)
  for (const req of l.requires) validateLesson(req, [...ancestors, id])
  checked.add(id)
}
for (const l of lessons) validateLesson(l.id)
for (const path of paths) {
  assert.equal(new Set(path.ids).size, path.ids.length)
  path.ids.forEach((id, i) => {
    assert.ok(book.has(id), id)
    for (const req of book.get(id).requires) assert.ok(path.ids.indexOf(req) < i, path.name + ' ' + id)
  })
}
console.log(
  lessons.length,
  'bài',
  lessons.flatMap((l) => l.terms).length,
  'thuật ngữ',
  lessons.flatMap((l) => l.items).length,
  'cặp thẻ và câu hỏi',
)
function validateStep(s) {
  const record = sources[s.ref]
  assert.ok(record && s.info && s.label, 'Thiếu dữ liệu bước')
  const { file, line, code } = record
  const current = read(file)
    .split('\n')
    .slice(line - 1, line - 1 + code.split('\n').length)
  assert.deepEqual(
    current.map((l) => l.trim()),
    code.split('\n').map((l) => l.trim()),
    file + ':' + line,
  )
  assert.doesNotMatch(
    code,
    /\b[\w.+-]+@[\w.-]+\.\w+|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|(?:password|apiKey|secret|accessToken)\s*=\s*["'][^"']+["']/i,
  )
}
function validateLink(file) {
  assert.ok(files.includes(file), 'Liên kết không tồn tại ' + file)
}
assert.equal(atlas.revision, revision)
assert.equal(ids.size, flows.length)
assert.equal(groups.length, 13)
assert.equal(new Set(flows.map((f) => f.topic)).size, 13)
assert.equal(new Set(endpoints.map((ep) => ep.route)).size, endpoints.length)
for (const ep of endpoints) {
  const f = flows.find((row) => row.id === ep.id)
  assert.equal(f.route, ep.route)
  assert.ok(f.steps.some((s) => sources[s.ref].file === ep.file))
}
const counts = {
  http: endpoints.length,
  hub: matching(/^Hub-/),
  mcp: matching(/^Mcp-/),
  appliers: matching(/^Apply-/),
  hosted: matching(/^Job-/),
  chat: matching(/^Chat-/),
  tools: matching(/^Agent-/),
  tables: Object.keys(tables).length,
  foreignKeys: Object.values(tables).flatMap((t) => t.refs).length,
}
assert.deepEqual(counts, {
  http: 123,
  hub: 14,
  mcp: 22,
  appliers: 10,
  hosted: 6,
  chat: 19,
  tools: 7,
  tables: 39,
  foreignKeys: 80,
})
for (const f of flows) {
  assert.ok(f.title && f.detail && f.error && f.steps.length)
  for (const s of [...f.steps, ...f.branch]) validateStep(s)
  f.tests.forEach(validateLink)
  for (const id of f.related) assert.ok(ids.has(id))
  for (const t of f.tables) assert.ok(tables[t])
}
for (const t of Object.values(tables)) {
  validateLink(t.file)
  assert.ok(t.columns.length)
  for (const r of t.refs) assert.ok(tables[r.target])
}
assert.throws(() => validateLink('missing.cs'))
const original = sources[0].code
sources[0].code = 'Đoạn trích sai phiên bản'
assert.throws(() => validateStep({ ref: 0, label: 'x', info: 'y' }))
sources[0].code = original
const signature = createHash('sha256')
  .update(
    JSON.stringify({
      counts,
      sources,
      trace: flows.map((f) => [f.id, f.route, f.steps.map((s) => s.ref), f.branch.map((s) => s.ref)]),
    }),
  )
  .digest('hex')
if (process.argv.includes('--accept-sources'))
  writeFileSync(home + '/content/sources.sha256', signature + '\n')
assert.equal(
  readFileSync(home + '/content/sources.sha256', 'utf8').trim(),
  signature,
  'Đã đổi đoạn mã hoặc điểm vào. Rà lại trước khi cập nhật mốc.',
)
console.log(
  counts,
  flows.length,
  'mục',
  flows.reduce((n, f) => n + f.steps.length, 0),
  'bước',
  sources.length,
  'đoạn',
  flows.filter((f) => f.branch.length).length,
  'nhánh có mã riêng',
)
