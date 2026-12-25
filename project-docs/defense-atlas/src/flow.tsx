import { useEffect, useRef } from 'react'
import { RelatedLessons } from './study'
import { Button, Progress } from 'antd'
import {
  ArrowRightOutlined,
  ArrowLeftOutlined,
  CloseOutlined,
  CheckCircleOutlined,
  FolderOpenOutlined,
  ExpandOutlined,
  ReadOutlined,
  StarFilled,
  StarOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import {
  tour,
  flows,
  featured,
  byId,
  groups,
  sources,
  openFlow,
  go,
  tail,
  revision,
  type Flow,
} from './model'

function highlight(line: string) {
  return line
    .split(
      /(\/\/.*|"[^"]*"|'[^']*'|\b(?:async|var|const|public|private|internal|static|if|else|catch|try|void|true|false|await|return|throw|new|null|using|class|function|interface|export|import|from|override|sealed|readonly|typeof|type|string|int|bool|Task)\b|\b\w+(?=\())/g,
    )
    .map((token, i) =>
      i % 2 ? (
        <span
          key={i}
          className={
            token.startsWith('/')
              ? 'comment'
              : /^['"]/.test(token)
                ? 'lit'
                : /^[A-Z]/.test(token)
                  ? 'name'
                  : 'kw'
          }
        >
          {token}
        </span>
      ) : (
        token
      ),
    )
}
export function Snippet({ index }: { index: number }) {
  const s = sources[index]
  return (
    <div className="snippet">
      <button onClick={() => go('tep', s.file)}>
        <FolderOpenOutlined /> {tail(s.file)}
        <small>
          Dòng {s.line} · {revision}
        </small>
      </button>
      <pre>
        {s.code.split('\n').map((line, i) => (
          <div key={i}>
            <i>{s.line + i}</i>
            <code>{highlight(line)}</code>
          </div>
        ))}
      </pre>
    </div>
  )
}
export function FlowList({ items }: { items: Flow[] }) {
  if (!items.length)
    return <p className="hint">Không tìm thấy luồng phù hợp. Thử tên tệp, tên hàm hoặc bỏ bộ lọc.</p>
  return (
    <div>
      {items.map((f) => (
        <button className="flowRow" key={f.id} onClick={() => openFlow(f.id)}>
          <span>
            <b>{f.title}</b>
            <small>{f.route}</small>
          </span>
          <span>
            {f.steps.length} bước <ArrowRightOutlined />
          </span>
        </button>
      ))}
    </div>
  )
}
export function FlowView({
  id,
  n,
  show,
  fail,
  favorite,
  toggle,
}: {
  id: string
  n: number
  show: boolean
  fail: boolean
  favorite: boolean
  toggle: () => void
}) {
  const f = byId[id] ?? byId[featured[0]]
  const list = fail && f.branch.length ? f.branch : f.steps
  const pos = Number.isInteger(n) && n >= 0 && n < list.length ? n : 0
  const s = list[pos],
    source = sources[s.ref]
  const move = (k: number) => openFlow(f.id, Math.max(0, Math.min(k, list.length - 1)), show, fail)
  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    openFlow(f.id, pos, !show, fail)
  }
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('.ant-modal-wrap:not([style*="display: none"])') ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        move(pos + (e.key === 'ArrowLeft' ? -1 : 1))
      }
      if (e.key === 'Escape' && show && !document.fullscreenElement) leave()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const related = Array.from(
    new Set([...f.related, ...flows.filter((x) => x.topic === f.topic && x.id !== f.id).map((x) => x.id)]),
  ).slice(0, 3)
  const prev = (
    <Button disabled={!pos} onClick={() => move(pos - 1)} icon={<ArrowLeftOutlined />}>
      Lùi
    </Button>
  )
  const tourIndex = tour.indexOf(f.id)
  const following = tourIndex >= 0 ? tour[tourIndex + 1] : undefined
  const next =
    show && pos === list.length - 1 && !fail ? (
      <Button type="primary" onClick={() => (following ? openFlow(following, 0, true) : leave())}>
        {following ? 'Luồng kế' : 'Xem chi tiết'} <ArrowRightOutlined />
      </Button>
    ) : (
      <Button type="primary" disabled={pos === list.length - 1} onClick={() => move(pos + 1)}>
        Tiếp <ArrowRightOutlined />
      </Button>
    )
  const tabs = (
    <div className="tabs">
      <button className={!fail ? 'on' : ''} onClick={() => openFlow(f.id, 0, show)}>
        Luồng chính
      </button>
      <button className={fail ? 'on' : ''} onClick={() => openFlow(f.id, 0, show, true)}>
        {f.branch.length ? 'Nhánh lỗi' : 'Lưu ý'}
      </button>
    </div>
  )
  const progress = (
    <div className="progress">
      <span>
        {pos + 1} / {list.length}
      </span>
      <Progress
        percent={(100 * (pos + 1)) / list.length}
        showInfo={false}
        strokeColor="#4f46e5"
        size="small"
      />
    </div>
  )
  const graph = (
    <div className="steps">
      {list.map((step, i) => (
        <button
          key={i}
          ref={i === pos ? ref : null}
          className={i === pos ? 'active' : ''}
          onClick={() => move(i)}
        >
          <i>{String(i + 1).padStart(2, '0')}</i>
          <span>
            <small>{step.kind}</small>
            <b>{step.label}</b>
          </span>
        </button>
      ))}
    </div>
  )
  if (show)
    return (
      <div className="present">
        <header>
          <b>TeamNexus</b>
          <span>{groups[f.topic - 1][0]}</span>
          <div className="inline">
            <Button
              icon={<ExpandOutlined />}
              aria-label="Toàn màn hình"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen()
                else void document.documentElement.requestFullscreen?.().catch(() => {})
              }}
            />
            <Button icon={<ReadOutlined />} onClick={leave}>
              Tra cứu
            </Button>
            <Button
              icon={<CloseOutlined />}
              aria-label="Đóng trình chiếu"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen()
                go('')
              }}
            />
          </div>
        </header>
        <section>
          <div className="eyebrow">{f.title}</div>
          <h1>{fail ? 'Điều gì cần kiểm tra?' : s.kind + ' · ' + s.label}</h1>
          <p>{fail ? f.error : s.info}</p>
          {graph}
          <small>
            {tail(source.file)} · Dòng {source.line}
          </small>
          {tourIndex >= 0 && (
            <div className="tourline">
              {tourIndex > 0 && (
                <button onClick={() => openFlow(tour[tourIndex - 1], 0, true)}>← Luồng trước</button>
              )}
              <span>
                Chủ đề {tourIndex + 1}/{tour.length}
              </span>
              {following && <button onClick={() => openFlow(following, 0, true)}>Luồng kế →</button>}
            </div>
          )}
        </section>
        <footer>
          {tabs}
          {progress}
          <div className="inline">
            {prev}
            {next}
          </div>
        </footer>
      </div>
    )
  return (
    <>
      <button className="backlink" onClick={() => go('chucnang', f.topic)}>
        <ArrowLeftOutlined /> {groups[f.topic - 1][0]}
      </button>
      <div className="rowHeading heading">
        <h1>{f.title}</h1>
        <Button
          title={favorite ? 'Bỏ đánh dấu' : 'Đánh dấu luồng'}
          aria-pressed={favorite}
          aria-label="Đánh dấu"
          icon={favorite ? <StarFilled style={{ color: '#d89000' }} /> : <StarOutlined />}
          onClick={toggle}
        />
      </div>
      <p className="lead">{f.detail}</p>
      {id !== f.id && <p className="warn">Liên kết đã thay đổi. Đang hiển thị luồng Kanban mẫu.</p>}
      <div className="flowgrid">
        <section className="panel rail">
          {tabs}
          {fail && (
            <div className="warn">
              <WarningOutlined /> {f.error}
            </div>
          )}
          {graph}
        </section>
        <section className="panel focusBox">
          <div className="rowHeading">
            <strong>{s.kind}</strong>
            {progress}
          </div>
          <h2>{s.label}</h2>
          <p>{s.info}</p>
          <Snippet index={s.ref} />
          <button className="path" onClick={() => go('tep', source.file)}>
            {source.file}
          </button>
          <div className="rowHeading">
            {prev}
            {next}
          </div>
          <hr />
          <b>Dữ liệu liên quan</b>
          <div className="chips">
            {f.tables.length
              ? f.tables.map((t) => (
                  <button key={t} onClick={() => go('dulieu', t)}>
                    {t}
                  </button>
                ))
              : 'Xử lý giao diện hoặc hạ tầng.'}
          </div>
          <b>Bằng chứng trong mã nguồn</b>
          {f.tests.map((t) => (
            <button className="path" key={t} onClick={() => go('tep', t)}>
              <CheckCircleOutlined /> {tail(t)}
            </button>
          ))}
          {f.cases.map((c) => (
            <code className="testCase" key={c}>
              {c}
            </code>
          ))}
          <small>
            {f.tests.length
              ? 'Bộ kiểm thử liên quan. Cần đối chiếu từng ca trước khi kết luận.'
              : 'Chưa liên kết kiểm thử riêng cho mục này.'}
          </small>
        </section>
      </div>
      <div className="rowHeading">
        <RelatedLessons flow={f.id} />
      </div>
      <div className="rowHeading">
        <h2>Xem tiếp</h2>
      </div>
      <FlowList items={related.map((x) => byId[x])} />
    </>
  )
}
