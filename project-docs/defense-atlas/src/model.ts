import raw from '../atlas.json'
export type Step = { label: string; info: string; kind: string; ref: number }
export type Flow = {
  id: string
  topic: number
  title: string
  detail: string
  error: string
  tables: string[]
  tests: string[]
  cases: string[]
  steps: Step[]
  branch: Step[]
  related: string[]
  route: string
}
type Table = { entity: string; columns: string[]; refs: { field: string; target: string }[]; file: string }
export const flows: Flow[] = raw.flows
export const tables: Record<string, Table> = raw.tables
export const { revision, groups, sources, files, metrics } = raw
export const byId = Object.assign(
  Object.create(null),
  Object.fromEntries(flows.map((f) => [f.id, f])),
) as Record<string, Flow>
export function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
}
export const tail = (path: string) => path.split('/').at(-1)!
export const docs = (f: Flow) =>
  Array.from(
    new Set(
      [...f.steps, ...f.branch]
        .map((s) => sources[s.ref].file)
        .concat(
          f.tests,
          f.tables.map((t) => tables[t].file),
        ),
    ),
  )
const index = flows.map(
  (f) =>
    [
      f,
      normalize(
        [
          f.id,
          f.title,
          f.route,
          groups[f.topic - 1][0],
          f.detail,
          ...f.tables,
          ...docs(f),
          ...f.steps.map((s) => s.label),
        ].join(' '),
      ),
    ] as const,
)
export function find(text: string) {
  const q = normalize(text.trim())
  return index
    .filter(([, v]) => q.split(/\s+/).every((w) => v.includes(w)))
    .map(([f]) => f)
    .sort((a, b) => Number(normalize(b.title).includes(q)) - Number(normalize(a.title).includes(q)))
}
export const featured = [
  'Tasks-MoveTask',
  'AiAction-Approve',
  'RAG',
  'SmartSetup-Generate',
  'Auth-Login',
  'Reporting-Export',
  'Mcp-ProposeMoveTask',
  'GitHubWebhook-HandleWebhook',
  'Cascade',
]
export function go(...args: (string | number)[]) {
  window.location.hash = '/' + args.map((x) => encodeURIComponent(x)).join('/')
}
export const openFlow = (id: string, n = 0, show = false, fail = false) =>
  go(show ? 'chieu' : 'luong', id, n, fail ? 'loi' : 'chinh')
export const tour = [
  'Tasks-MoveTask',
  'SmartSetup-Generate',
  'AiAction-Confirm',
  'AiAction-Approve',
  'AiAction-Undo',
  'RAG',
  'Mcp-ProposeMoveTask',
]
