import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
export const home = fileURLToPath(new URL('../', import.meta.url)),
  root = resolve(home, '../..')
function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16e6 }).trim()
}
export const revision = git('rev-parse', '--short', 'HEAD')
const areas = ['frontend/src', 'src', 'tests/TeamNexus.Api.Tests']
if (git('status', '--porcelain', '--', ...areas))
  throw Error('Mã nguồn chưa đồng bộ với HEAD. Hãy kiểm tra trước khi ghi phiên bản.')
export const files = git('ls-files', '--', ...areas)
  .split('\n')
  .filter((p) => /\.(?:cs|tsx?|csproj|css)$/.test(p))
const cache = new Map()
export function lookup(short) {
  const matches = files.filter((f) => f === short || f.endsWith('/' + short))
  if (matches.length !== 1) throw Error('Không xác định được tệp ' + short + ' ' + matches)
  return matches[0]
}
export function read(name) {
  const f = lookup(name)
  if (!cache.has(f))
    cache.set(
      f,
      readFileSync(resolve(root, f), 'utf8')
        .replace(/^\uFEFF/, '')
        .replace(/\r/g, ''),
    )
  return cache.get(f)
}
export const endpoints = []
for (const file of files.filter((f) => /^src\/Modules\/.*Endpoints.cs$/.test(f))) {
  const code = read(file)
  const groups = Object.fromEntries(
    Array.from(code.matchAll(/(\w+)\s*=\s*endpoints\.MapGroup\("([^"]+)"\)/g), (m) => [m[1], m[2]]),
  )
  for (const m of code.matchAll(/(\w+)\.Map(Get|Put|Patch|Post|Delete)\(\s*"([^"]+)"\s*,\s*([^,\n)]+)/g)) {
    const [, group, verb, path, fn] = m,
      prefix = group === 'endpoints' ? '' : groups[group]
    if (prefix == null) throw Error(file + ' ' + group)
    const name = fn.trim().match(/^\w+Async$/)?.[0] ?? 'Ping'
    const def = code.match(new RegExp('(?:private|internal|public) static [^\\n]*?\\b' + name + '\\('))
    const start = def?.index ?? m.index
    const body = code.slice(start).split(/\n    (?:private|public|internal) static /)[0]
    const calls = []
    for (const c of body.matchAll(/\b(\w+)\.(\w+Async)\(/g)) {
      const type = body.match(new RegExp('\\bI?(\\w+) ' + c[1] + '\\b'))?.[1]
      const service = files.find(
        (f) =>
          f.endsWith('/' + (type === 'AgentRunService' ? 'AgentRunOrchestrator' : type) + '.cs') &&
          f.startsWith('src/'),
      )
      if (service && read(service).includes(c[2] + '(')) calls.push({ file: service, fn: c[2] })
    }
    endpoints.push({
      file,
      group: basename(file, 'Endpoints.cs'),
      fn: name,
      id: basename(file, 'Endpoints.cs') + '-' + name.replace(/Async$/, ''),
      route: verb.toUpperCase() + ' ' + (prefix + path).replaceAll(':guid', '').replace(/\/$/, ''),
      body,
      calls,
      registration: m[0],
      start,
    })
  }
}
if (process.argv.includes('--list'))
  for (const ep of endpoints)
    console.log(
      ep.id,
      ep.calls.map((c) => basename(c.file, '.cs') + '.' + c.fn.replace(/Async$/, '')).join(',') ||
        ep.body.match(/await [\w.]+/g)?.join(',') ||
        '-',
    )
