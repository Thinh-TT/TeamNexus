import { files, read, lookup, endpoints, revision, home } from './source.mjs'
import { catalog, groups } from '../content/catalog.mjs'
import { basename } from 'node:path'
import { writeFileSync } from 'node:fs'
import ts from '../../../frontend/node_modules/typescript/lib/typescript.js'
import { addSpecial } from '../content/special.mjs'
const snapshot = read('TeamNexusDbContextModelSnapshot.cs')
const tables = {},
  entities = {}
const models = Array.from(
  snapshot.matchAll(/modelBuilder\.Entity\("([^"]+)", b =>([\s\S]*?)\n                }\);/g),
)
for (const [, model, body] of models) {
  const name = body.match(/b\.ToTable\("([^"]+)"/)?.[1]
  if (!name) continue
  const entity = model.split('.').at(-1)
  entities[model] = name
  tables[name] = {
    entity,
    columns: Array.from(body.matchAll(/\.HasColumnName\("([^"]+)"\)/g), (m) => m[1]),
    refs: [],
    file:
      files.find((f) => f.endsWith('/' + entity + 'Configuration.cs')) ??
      lookup('TeamNexusDbContextModelSnapshot.cs'),
  }
}
for (const [, model, body] of models) {
  const t = tables[entities[model]]
  if (t)
    for (const m of body.matchAll(/\.HasOne\("([^"]+)"[\s\S]*?\.HasForeignKey\("([^"]+)"/g)) {
      const target = entities[m[1]]
      if (target && !t.refs.some((x) => x.field === m[2])) t.refs.push({ field: m[2], target })
    }
}
const sources = [],
  sourceIndex = new Map()
function step(file, anchor, label, info, kind = 'Xử lý', count = 5) {
  file = lookup(file)
  const src = read(file),
    pos =
      typeof anchor === 'number'
        ? anchor
        : src.search(anchor instanceof RegExp ? anchor : new RegExp(escapeRE(anchor)))
  if (pos < 0) throw Error('Thiếu mốc ' + file + ' ' + anchor)
  const line = src.slice(0, pos).split('\n').length
  const key = file + '#' + line + 'x' + count
  if (!sourceIndex.has(key)) {
    const lines = src.split('\n').slice(line - 1, line - 1 + count)
    const indent = Math.min(...lines.filter((s) => s.trim()).map((s) => s.search(/\S/)))
    const code = lines
      .map((s) => s.slice(indent).trimEnd())
      .join('\n')
      .trimEnd()
    if (
      !code ||
      /\b(?:sk-[\w-]{16,}|ghp_[\w-]+|tnx_mcp_[A-Za-z0-9]{12,})|-----BEGIN .*PRIVATE KEY|https:\/\/hooks\.slack\.com\/services\/\w+/i.test(
        code,
      )
    )
      throw Error(key)
    sourceIndex.set(key, sources.push({ file, line, code }) - 1)
  }
  return { label, info, kind, ref: sourceIndex.get(key) }
}
function escapeRE(s) {
  return s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
}
const serviceBody = (file, fn) => {
  const src = read(file)
  const def = src.match(
    new RegExp('^    (?:public|private|internal|protected) [^\\n]*?\\b' + fn + '(?:<[^>]+>)?\\(', 'm'),
  )
  if (!def) throw Error('Thiếu hàm ' + fn + ' ' + file)
  const body = src.slice(def.index).split(/\n    (?:private|public|internal|protected) /)[0]
  return { body, start: def.index }
}
function method(file, fn, info, kind, pattern) {
  const { body, start } = serviceBody(file, fn)
  const marker = body.search(pattern ?? /^ +[^\n/]*?(?:await |return |\.Where\(|\.Add\(|\.SaveChanges)/m)
  return step(file, start + Math.max(0, marker), fn, info, kind, 6)
}
const flows = []
const callers = files.filter(
  (f) =>
    f.startsWith('frontend/src/') && /\.tsx?$/.test(f) && !f.includes('__tests__') && !f.includes('.test.'),
)
function clientSteps(api, fn, id) {
  if (!api.endsWith('Api') || id === 'Tasks-MoveTask' || id === 'AiAction-Confirm') return []
  const expr = new RegExp('\\b' + api + '\\s*\\.\\s*' + fn + '\\s*\\(')
  const refs = callers.filter((f) => expr.test(read(f)))
  const file = refs.find((f) => f.endsWith('/useSmartSetup.ts')) ?? refs[0]
  if (!file) return []
  const code = read(file),
    marker = code.search(expr)
  // Resolve the enclosing function rather than the last variable declared above the call.
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  let context
  function walk(node) {
    if (marker < node.pos || marker >= node.end) return
    if (ts.isFunctionLike(node)) {
      let p = node
      while (
        p &&
        !ts.isVariableDeclaration(p) &&
        !ts.isFunctionDeclaration(p) &&
        !ts.isMethodDeclaration(p) &&
        !ts.isPropertyAssignment(p)
      )
        p = p.parent
      if (p?.name && ts.isIdentifier(p.name)) context = p.name.text
    }
    ts.forEachChild(node, walk)
  }
  walk(ast)
  return [
    step(
      file,
      marker,
      context || basename(file).split('.')[0],
      'Một nơi gọi ' +
        api +
        '.' +
        fn +
        ' trong ' +
        basename(file) +
        '. Đối chiếu tham số tại đây trước khi xem yêu cầu gửi đi.',
      'Giao diện',
      4,
    ),
  ]
}
function add(id, topic, title, detail, error, data, test, steps, route = '', branch = [], related = []) {
  if (!steps.length || !title || !error || !detail || flows.some((f) => f.id === id)) throw Error(id)
  const tests = (test || '')
    .split(' ')
    .filter(Boolean)
    .map((x) => lookup(x + 'Tests.cs'))
  const names = Array.isArray(data) ? data : data.split(' ').filter(Boolean)
  for (const t of names) if (!tables[t]) throw Error(id + ' ' + t)
  flows.push({ id, topic, title, detail, error, tables: names, tests, steps, route, branch, related })
}
const events = {
  CreateTask: 'TaskCreated',
  UpdateTask: 'TaskUpdated',
  MoveTask: 'TaskMoved',
  DeleteTask: 'TaskDeleted',
  CreateColumn: 'ColumnCreated',
  UpdateColumn: 'ColumnUpdated',
  ReorderColumns: 'ColumnsReordered',
  DeleteColumn: 'ColumnDeleted',
  CreateComment: 'CommentAdded',
  UpdateComment: 'CommentUpdated',
  DeleteComment: 'CommentDeleted',
}
export function receive(event) {
  return [
    step(
      'BoardEventPublisher.cs',
      'public Task ' + event + '(',
      event,
      'Phát sự kiện tới nhóm kết nối của bảng qua SignalR. Phản hồi HTTP của máy gửi đi theo đường riêng.',
      'SignalR',
      3,
    ),
    step(
      'useBoardHub.ts',
      "connection.on('" + event + "'",
      event,
      'Máy đang theo dõi bảng nhận sự kiện và chuyển dữ liệu cho trình xử lý phía React.',
      'Máy nhận',
      4,
    ),
  ]
}
for (const ep of endpoints) {
  const c = catalog[ep.id]
  if (!c) throw Error(ep.id)
  const { title, topic, detail, error, tables: data, test, fn, api } = c
  const steps = clientSteps(api, fn, ep.id),
    branch = [],
    related = []
  const id = ep.id
  if (id === 'Tasks-MoveTask') {
    steps.push(
      step(
        'BoardView.tsx',
        'const handleDragEnd',
        'handleDragEnd',
        'Khi thả thẻ, giao diện xác định cột và vị trí đích từ tương tác kéo thả.',
        'Giao diện',
      ),
      step(
        'useBoard.ts',
        'const { rollback } = optimisticMoveTask',
        'handleMoveTask',
        'Cập nhật vị trí ngay trên máy đang kéo. Giữ hàm phục hồi trong khi chờ API.',
        'Trạng thái',
        8,
      ),
    )
    branch.push(
      step(
        'useBoard.ts',
        'rollback()\n      const errorMsg',
        'rollback',
        'Chỉ khôi phục trạng thái máy đang kéo và thông báo lỗi. Cần đồng bộ lại nếu kết quả ghi trên máy chủ chưa rõ.',
        'Nhánh lỗi',
        4,
      ),
    )
  }
  if (id === 'AiAction-Confirm')
    steps.push(
      step(
        'useSmartSetup.ts',
        'await aiActionApi.confirmSmartSetup',
        'confirmSmartSetup',
        'Người dùng đã rà lại danh sách. Gửi bản sửa để ghi nhật ký chờ duyệt.',
        'Giao diện',
      ),
    )
  if (fn !== '-') {
    const file = api + '.ts'
    const re = fn.startsWith('/')
      ? fn
      : new RegExp('^(?:  |export )(?:const |async |function |async function )?' + fn + '(?:\\s*[:=(<])', 'm')
    steps.push(
      step(
        file,
        re,
        fn.startsWith('/') ? api : fn,
        ep.route + ' · ' + title + '.',
        api === 'httpClient' ? 'Phiên' : 'Máy khách',
        7,
      ),
    )
  }
  const idx = ep.body.search(
    /^\s*(?:=> |var |return |await |if \()[^\n]*(?:await |Results\.|http\.|Async\()/m,
  )
  const def = ep.fn === 'Ping' ? ep.registration : ep.start + Math.max(0, idx)
  steps.push(
    step(
      ep.file,
      def,
      ep.fn,
      ep.route +
        ' · ' +
        (ep.calls.length ? 'Tiếp nhận yêu cầu và chuyển dữ liệu cho dịch vụ nghiệp vụ.' : detail),
      'API',
      ep.fn === 'Ping' ? 3 : Math.min(6, ep.body.slice(Math.max(0, idx)).trimEnd().split('\n').length),
    ),
  )
  for (const { file, fn: call } of ep.calls) {
    const { body, start } = serviceBody(file, call)
    const guard = body.search(
      /^ +(?:\?\? )?throw new (?:NotFound|BadRequest|Forbidden|Conflict|Unauthorized|AiProvider)\w*/m,
    )
    if (guard >= 0 && !branch.length)
      branch.push(
        step(
          file,
          start + guard,
          call,
          'Điểm kiểm tra trong ' + basename(file) + ' có thể ngắt luồng trước khi trả kết quả.',
          'Điều kiện',
          3,
        ),
      )
    if (id === 'AiAction-Approve') {
      steps.push(
        step(
          file,
          'var affected = await _db.AiActionLogs',
          'ExecuteUpdateAsync',
          'Chỉ chuyển trạng thái nếu hàng vẫn đang Pending. Không cập nhật được hàng nào thì trả 409 trước khi tạo thẻ.',
          'Giao dịch',
          8,
        ),
      )
    }
    const focus = {
      'Tasks-MoveTask': /await _db.SaveChangesAsync/,
      'AiAction-Confirm': /Status = AiActionStatus.Pending/,
      'AiAction-Approve': /var applied = await applier.ApplyAsync/,
      'AiAction-Undo': /await applier.UndoAsync/,
    }
    const note =
      id === 'Tasks-MoveTask'
        ? 'Lưu thứ tự mới trước khi thông báo. TaskMoved mang mã thẻ, cột cũ, cột mới và vị trí đích.'
        : detail
    // The approval example follows one selected applier before returning to the transaction.
    if (id === 'AiAction-Approve') {
      const result = body.indexOf('var applied = await applier.ApplyAsync')
      steps.push(
        step(
          file,
          start + result,
          call,
          'Chọn bộ áp dụng theo log.Action. Ví dụ dưới đây áp dụng riêng cho Smart Setup.',
          'Dịch vụ',
          1,
        ),
      )
    } else steps.push(method(file, call, note, 'Dịch vụ', focus[id]))
  }
  const event = events[ep.fn.replace(/Async$/, '')]
  if (event) steps.push(...receive(event))
  if (id === 'Tasks-MoveTask') {
    steps.push(
      step(
        'boardStore.ts',
        'applyTaskMoved: ({',
        'applyTaskMoved',
        'Cập nhật danh sách trên máy nhận mà không tạo bản sao của thẻ.',
        'Trạng thái',
        8,
      ),
    )
    related.push('Tasks-UpdateTask', 'Hub-TaskMoved')
  }
  if (id === 'TaskTriage-Triage') related.push('Confidence', 'Cascade')
  if (id === 'AgentRun-Start' || id === 'AgentRun-Rerun')
    steps.push(
      method(
        'AgentRunOrchestrator.cs',
        'ExecuteAsync',
        'Vòng thực thi xử lý lượt chạy sau bước khởi tạo. Theo dõi sự kiện tiến độ và các đề xuất phát sinh.',
        'Tác nhân',
      ),
    )
  if (id === 'GitHubWebhook-HandleWebhook') related.push('Github-PR', 'Github-Issue', 'Github-Comment')
  if (id === 'SmartSetup-Generate') related.push('AiAction-Confirm')
  if (id === 'AiAction-Confirm') related.push('AiAction-Approve', 'AiAction-Reject')
  if (id === 'AiAction-Approve' || id === 'AiAction-Undo') {
    const undo = id.endsWith('Undo')
    steps.push(
      step(
        'CreateSubtasksApplier.cs',
        undo ? 'var taskIds = AiActionService.ReadGuidArray' : 'var created = await _tasks.CreateTaskAsync',
        undo ? 'UndoAsync' : 'ApplyAsync',
        undo
          ? 'Ví dụ Smart Setup. Đọc createdTaskIds từ AppliedSnapshot để chỉ xử lý các thẻ của lần duyệt này.'
          : 'Ví dụ Smart Setup. Tạo từng thẻ qua dịch vụ Board và giữ ID để có thể hoàn tác.',
        'Ví dụ',
        8,
      ),
    )
    if (undo)
      steps.push(
        step(
          'CreateSubtasksApplier.cs',
          'await _tasks.DeleteTaskAsync',
          'DeleteTaskAsync',
          'Bỏ qua thẻ đã xóa, xóa mềm từng thẻ còn hoạt động qua dịch vụ Board.',
          'Board',
          3,
        ),
      )
    else {
      steps.push(
        step(
          'AiActionService.cs',
          'var appliedJson = BuildAppliedSnapshotJson(applied);',
          'CommitAsync',
          'Lưu AppliedSnapshot trước khi kết thúc giao dịch. Khi hoàn tác, hệ thống đọc lại kết quả đã áp dụng.',
          'Giao dịch',
          8,
        ),
      )
      related.push('AiAction-Undo')
    }
  }
  if (id.startsWith('Knowledge-') && !id.endsWith('-List')) {
    data.push('ai_action_logs')
    related.push('AiAction-Approve', 'Job-KnowledgeEmbeddingBackgroundService')
  }
  add(id, topic, title, detail, error, data, test, steps, ep.route, branch, related)
}
addSpecial({ add, step, method, read, files, receive })
for (const flow of flows) for (const id of flow.related) if (!flows.some((f) => f.id === id)) throw Error(id)
if (endpoints.length !== Object.keys(catalog).length) throw Error('Thiếu tuyến HTTP')
const checks = {
  'Tasks-MoveTask': [
    'Move_IntoADoneColumn_SetsCompletedAt',
    'Move_OutOfADoneColumn_ClearsCompletedAt',
    'Move_WithinTheSameColumn_RenumbersPositionsDensely',
  ],
  'AiAction-Confirm': ['Confirm_CreatesAPendingLogWithoutCreatingTasks'],
  'AiAction-Approve': [
    'Approve_WritesTheTasksAndMarksTheLogApproved',
    'Approve_Twice_Returns409AndDoesNotDuplicateTasks',
  ],
  'AiAction-Undo': ['Undo_SoftDeletesTheCreatedTasksAndMarksTheLogUndone', 'Undo_Twice_Returns409'],
  'AiAction-Reject': ['Reject_LeavesNoTaskBehindAndRecordsTheDecision'],
  RAG: [
    'GetTopChunks_ReturnsTheNearestReadyChunkOfThisWorkspaceOnly',
    'GetTopChunks_ExcludesDocumentsThatAreNotReady',
    'GetTopChunks_ReturnsAtMostOneChunkPerDocument',
  ],
}
for (const f of flows) {
  if (f.id === 'RAG') {
    f.tests = [lookup('Phase147KnowledgeTests.cs')]
    f.steps[0] = step(
      'WorkspaceKnowledgeStore.cs',
      '.Where(c => c.WorkspaceId == workspaceId && c.Embedding != null)',
      'GetTopChunksAsync',
      'Giới hạn đoạn văn theo workspace và yêu cầu embedding có giá trị trước khi xếp hạng.',
      'Phạm vi',
      1,
    )
    f.steps.splice(
      1,
      0,
      step(
        'WorkspaceKnowledgeStore.cs',
        'query = query.Where(c => c.Document != null',
        'KnowledgeDocumentStatus.Ready',
        'Khi yêu cầu tài liệu sẵn sàng, loại những đoạn còn chờ xử lý embedding.',
        'Bộ lọc',
        2,
      ),
    )
    f.related.push('Job-KnowledgeEmbeddingBackgroundService', 'Mcp-SearchWorkspaceKnowledge')
  }
  f.cases = (checks[f.id] || []).map((name) => {
    const file = f.tests.find((t) => read(t).includes(name + '('))
    if (!file) throw Error('Không còn kiểm thử ' + name)
    return (
      name +
      ' · L' +
      read(file)
        .split(name + '(')[0]
        .split('\n').length
    )
  })
}
for (const f of flows) if (f.title.includes('undefined')) throw Error('Chưa dịch ' + f.id)
const atlas = { groups, revision, tables, flows, sources, files, metrics: { http: endpoints.length } }
writeFileSync(home + '/atlas.json', JSON.stringify(atlas))
console.log(
  revision,
  files.length,
  'files',
  flows.length,
  'flows',
  sources.length,
  'snippets',
  Object.keys(tables).length,
  'tables',
)
