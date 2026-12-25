import fs from 'node:fs'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'

const file = new URL('session.tmp', import.meta.url)
const record = new URL('transcript.json', import.meta.url)
const {host, token, taskRef, cookie, workspaceId} = JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const origin = new URL(host.includes('://') ? host : 'http://' + host)
assert(origin.hostname === '127.0.0.1' && origin.port === '53129')
assert(taskRef === 'TN-42')
assert(token.startsWith('tnx_mcp_'))
const auditURL = new URL('/api/workspaces/' + workspaceId + '/integrations/mcp/audit-logs?take=30', origin)
const headers = {authorization: 'Bearer ' + token, accept:'application/json, text/event-stream','content-type':'application/json'}
let serial = 0
async function request(method, params) {
  const id = ++serial
  const response = await fetch(new URL('/mcp', origin), {
    method:'POST', headers, redirect:'error',
    body:JSON.stringify({jsonrpc:'2.0',id,method,params}), signal:AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const body = await response.text()
  const envelope = JSON.parse(body.match(/^data:\s*(.*)$/m)?.[1] ?? body)
  if (envelope.error || envelope.result?.isError) throw new Error('MCP error ' + (envelope.error?.code ?? 'tool'))
  return envelope.result
}
async function call(name, args) {
  const result = await request('tools/call', {name,arguments:args})
  return JSON.parse(result.content.find(part=>part.type==='text').text)
}
const log = {}
function save() {
  const view = JSON.stringify(log,null,2)
  if (view.includes(token) || view.includes('tnx_mcp_') || /Bearer |@.+\./i.test(view)) throw new Error('Sensitive value in output')
  fs.writeFileSync(record, view)
  console.log(view)
}
async function run() {
  if (fs.existsSync(record)) Object.assign(log, JSON.parse(fs.readFileSync(record, 'utf8')))
  if (!log.proposal) {
    const init = await request('initialize', {protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'TeamNexus Demo Client',version:'1.0.0'}})
    headers['MCP-Protocol-Version'] = init.protocolVersion
    const detail = await call('get_task_detail',{taskRef})
    assert(detail.taskKey === taskRef)
    const boardRef = detail.board
    const before = await call('get_board_overview',{boardRef})
    log.read = {taskKey:detail.taskKey,title:detail.title,board:boardRef,column:detail.column,totalTasks:before.totalTasks}
    save()
    assert(before.totalTasks === 7)
    log.arguments = {boardRef,summary:'TN-42: Sửa lỗi đăng nhập sau khi đổi mật khẩu',tasks:[
      {title:'Sửa lỗi xác thực sau khi đổi mật khẩu'},
      {title:'Kiểm thử đăng nhập sau khi đổi mật khẩu'}
    ],rationale:'Tách TN-42 thành hai việc để sửa lỗi và kiểm thử riêng.'}
    log.proposal = await call('propose_create_subtasks',log.arguments)
    save()
    assert(log.proposal.status === 'Pending' && log.proposal.board === boardRef)
    const verified = await call('get_board_overview',{boardRef})
    log.after = {board:verified.board,totalTasks:verified.totalTasks}
    save()
  }
  if (!cookie || !workspaceId) return
  for(let i=0;i<5;i++) {
    const res = await fetch(auditURL,{headers:{cookie:'access_token='+cookie},redirect:'error',signal:AbortSignal.timeout(5000)})
    if (!res.ok) throw new Error('Audit HTTP ' + res.status)
    const {items} = await res.json()
    const match = items.find(row=>row.aiActionLogId === log.proposal.actionLogId)
    if(match) {
      const {targetName, status, latencyMs, aiActionStatus, aiActionLogId, rpcMethod} = match
      log.audit = {rpcMethod, targetName, status, latencyMs, aiActionStatus, aiActionLogId}
      save()
      return
    }
    await wait(250)
  }
  throw new Error('Missing audit record')
}
try { await run() } catch(error) { console.error(error.message.slice(0,60)); process.exitCode = 1 }
