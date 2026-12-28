import { useState } from 'react'
import { Button, Input, Progress } from 'antd'
import { subjects, lessons, paths } from '../content/study.mjs'
import { byId, go, normalize, openFlow } from './model'
import './study.css'

type Lesson = (typeof lessons)[number]
const book = new Map(lessons.map((l) => [l.id, l]))
const library = 'kien-thuc-nen'
const tabs = ['Thư viện', 'Lộ trình', 'Từ điển', 'Cần ôn lại', 'Đã học']
const levels = ['Căn bản', 'Ứng dụng', 'Chuyên sâu', 'Thẻ nhớ', 'Trắc nghiệm', 'Phản biện']
const key = 'tn-atlas-study-v1'
type Marks = Record<string, { done?: boolean; review?: boolean }>
let session: Marks = {}
let temporary = false
function readMarks(): Marks {
  if (!temporary) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '{}')
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) session = raw
    } catch {
      temporary = true
    }
  }
  return session
}
export function searchLessons(q: string) {
  const words = normalize(q.trim()).split(/\s+/)
  return lessons.filter((l) => {
    const hay = normalize([subjects[l.group - 1], l.title, l.id, ...l.terms.flat()].join(' '))
    return words.every((w) => hay.includes(w))
  })
}
export function studyFlow(id: string) {
  return book.get(id)?.flow
}
export function RelatedLessons({ flow }: { flow: string }) {
  const related = lessons.filter((l) => l.flow === flow)
  if (!related.length) return null
  return (
    <section className="learn backLessons">
      <h2>Kiến thức nền liên quan</h2>
      {related.map((l) => (
        <Button key={l.id} onClick={() => go(library, l.id, 1)}>
          {l.title}
        </Button>
      ))}
    </section>
  )
}
function Practice({ lesson: l, level }: { lesson: Lesson; level: number }) {
  const [index, setIndex] = useState(0)
  const [flip, setFlip] = useState(false)
  const [answers, setAnswers] = useState<string[]>([])
  const [order] = useState(() => l.items.map(() => Math.random() < 0.5))
  const item = l.items[index]
  if (level === 3)
    return (
      <>
        <button className="recall" aria-pressed={flip} onClick={() => setFlip(!flip)}>
          <small>
            THẺ {index + 1} / {l.items.length} · {flip ? 'XEM CÂU HỎI' : 'LẬT THẺ'}
          </small>
          <h2>{flip ? item.right : item.prompt}</h2>
          {flip && <p>{item.why}</p>}
        </button>
        <Button
          onClick={() => {
            setIndex((index + 1) % l.items.length)
            setFlip(false)
          }}
        >
          Thẻ tiếp theo →
        </Button>
      </>
    )
  if (level === 4)
    return (
      <>
        {l.items.map((x, i) => (
          <div className="quiz" key={i}>
            <h3>
              {i + 1}. {x.prompt}
            </h3>
            {(order[i] ? [x.right, x.wrong] : [x.wrong, x.right]).map((option) => (
              <button
                key={option}
                disabled={!!answers[i]}
                aria-pressed={answers[i] === option}
                onClick={() => {
                  const next = [...answers]
                  next[i] = option
                  setAnswers(next)
                }}
              >
                {option}
              </button>
            ))}
            {answers[i] && (
              <p role="status">
                <b>{answers[i] === x.right ? 'Chính xác.' : 'Đáp án đúng là “' + x.right + '”.'}</b> {x.why}
              </p>
            )}
          </div>
        ))}
        <strong>
          Đúng {l.items.filter((x, i) => answers[i] === x.right).length}/{l.items.length} · Đã trả lời{' '}
          {answers.filter(Boolean).length} câu{' '}
        </strong>
        <Button onClick={() => setAnswers([])}>Làm lại</Button>
      </>
    )
  return (
    <>
      <h2>{l.question}</h2>
      <p>Thử trả lời thành tiếng trong 30 giây, sau đó đối chiếu với gợi ý.</p>
      <details>
        <summary>Xem gợi ý trả lời</summary>
        <h3>Trả lời ngắn</h3>
        <p>{l.answer}</p>
        <h3>Giải thích và giới hạn</h3>
        <p>{l.depth}</p>
      </details>
    </>
  )
}

export function Study({ route }: { route: string[] }) {
  const [, id, n, path] = route
  const lesson = book.get(id)
  const level = levels[Number(n)] ? Number(n) : 0
  const track = paths[path ? Number(path) : -1]
  const tab = tabs.includes(id) ? id : tabs[0]
  const [q, setQ] = useState('')
  const [group, setGroup] = useState(0)
  const [marks, setMarks] = useState(readMarks)
  const done = (ids: string[]) => ids.filter((k) => marks[k]?.done).length
  function toggle(field: 'done' | 'review') {
    const current = readMarks()
    session = { ...current, [id]: { ...current[id], [field]: !current[id]?.[field] } }
    try {
      localStorage.setItem(key, JSON.stringify(session))
    } catch {
      temporary = true
    }
    setMarks(session)
  }
  const hits = searchLessons(q).filter(
    (l) =>
      (!group || group === l.group) &&
      (tab !== tabs[3] || marks[l.id]?.review) &&
      (tab !== tabs[4] || marks[l.id]?.done),
  )
  const total = done([...book.keys()])
  const at = track?.ids.indexOf(id) ?? -1
  const row = (l: Lesson, p?: number, i?: number) => (
    <button className="learnRow" key={l.id} onClick={() => go(library, l.id, 0, p ?? '')}>
      <small>{String((i ?? l.group - 1) + 1).padStart(2, '0')}</small>
      <span>
        <b>{l.title}</b>
        <small>
          {subjects[l.group - 1]} {marks[l.id]?.done ? ' · ✓ Đã học' : ''}{' '}
          {marks[l.id]?.review ? ' · Cần ôn lại' : ''}
        </small>
      </span>
      →
    </button>
  )
  return (
    <div className="learn">
      <div className="learnHead">
        <div>
          <small>KIẾN THỨC NỀN {lesson ? ' / ' + subjects[lesson.group - 1] : ''}</small>
          <h1>{lesson?.title ?? 'Kiến thức nền'}</h1>
          {!lesson && (
            <p>
              {subjects.length} nhóm · {lessons.length} bài · {paths.length} lộ trình
            </p>
          )}
        </div>
        <div>
          <b>
            {total}/{lessons.length} bài đã học
          </b>
          <Progress percent={Math.round((total * 100) / lessons.length)} showInfo={false} />
        </div>
      </div>
      {temporary && <p role="status">Không thể lưu trên trình duyệt. Tiến độ chỉ còn trong phiên này.</p>}
      <div className="learnTabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={!lesson && tab === t}
            onClick={() => {
              setQ('')
              setGroup(0)
              go(library, t)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {lesson ? (
        <>
          {at >= 0 && (
            <div className="learnNav">
              <b>
                {track.name} · {at + 1}/{track.ids.length}
              </b>
              {at > 0 && <Button onClick={() => go(library, track.ids[at - 1], 0, path)}>← Bài trước</Button>}
              {at + 1 < track.ids.length && (
                <Button onClick={() => go(library, track.ids[at + 1], 0, path)}>Bài tiếp →</Button>
              )}
            </div>
          )}
          <div className="learnTabs">
            {levels.map((t, i) => (
              <button key={t} aria-pressed={level === i} onClick={() => go(library, id, i, path ?? '')}>
                {t}
              </button>
            ))}
          </div>
          <article key={id + level}>
            {level === 0 ? (
              <>
                <h2>Nguyên lý</h2>
                <p>{lesson.basic}</p>
                <div className="sequence">
                  {lesson.diagram.map((s, i) => (
                    <span key={i}>{s}</span>
                  ))}
                </div>
                {lesson.terms.map(([en, vi]) => (
                  <p key={en}>
                    <b>{en}</b> — {vi}
                  </p>
                ))}
                {!!lesson.requires.length && (
                  <>
                    <h3>Ôn kiến thức tiền đề</h3>
                    {lesson.requires.map((k) => book.has(k) && row(book.get(k)!))}
                  </>
                )}
              </>
            ) : level === 1 ? (
              <>
                <h2>Trong TeamNexus</h2>
                <p>{lesson.use}</p>
                <p>
                  Đối chiếu bước {lesson.step + 1} · {byId[lesson.flow].steps[lesson.step].label}. Dùng nút
                  Quay lại của trình duyệt để tiếp tục bài này.
                </p>
              </>
            ) : level === 2 ? (
              <>
                <h2>{lesson.question}</h2>
                <p>{lesson.answer}</p>
                <p>{lesson.depth}</p>
              </>
            ) : (
              <Practice lesson={lesson} level={level} />
            )}
            <div className="learnNav">
              <Button type="link" onClick={() => openFlow(lesson.flow, lesson.step)}>
                Xem luồng · {byId[lesson.flow].title} ↗
              </Button>
            </div>
            <small>Đọc thêm · {lesson.reference}</small>
          </article>
          <div className="learnNav">
            {(['done', 'review'] as const).map((field, i) => (
              <Button
                key={field}
                aria-pressed={!!marks[id]?.[field]}
                type={marks[id]?.[field] ? 'primary' : 'default'}
                onClick={() => toggle(field)}
              >
                {i ? 'Cần ôn lại' : 'Đã học'}
              </Button>
            ))}
            {level < 5 && (
              <Button onClick={() => go(library, id, level + 1, path ?? '')}>{levels[level + 1]} →</Button>
            )}
          </div>
        </>
      ) : tab === tabs[1] ? (
        <div className="learnGrid">
          {paths.map((p, i) => (
            <details key={i}>
              <summary>
                {p.name} · {done(p.ids)}/{p.ids.length}
              </summary>
              {p.ids.map((k, j) => book.has(k) && row(book.get(k)!, i, j))}
            </details>
          ))}
        </div>
      ) : (
        <>
          <div className="learnFilter">
            <Input
              allowClear
              aria-label="Tìm bài học"
              placeholder="Tìm thuật ngữ, ví dụ SignalR, truy xuất…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              aria-label="Nhóm kiến thức"
              value={group}
              onChange={(e) => setGroup(Number(e.target.value))}
            >
              <option value={0}>Tất cả nhóm</option>
              {subjects.map((s, i) => (
                <option value={i + 1} key={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {!hits.length && <p>Chưa có bài phù hợp. Hãy thử đổi bộ lọc hoặc mở Thư viện.</p>}
          <div className="learnGrid">
            {tab === tabs[2]
              ? hits
                  .flatMap((l) => l.terms.map(([en, vi]) => ({ en, vi, l })))
                  .sort((a, b) => a.en.localeCompare(b.en))
                  .map(({ en, vi, l }) => (
                    <button className="learnRow" key={l.id + en} onClick={() => go(library, l.id)}>
                      <span>
                        <b>{en}</b> — {vi}
                        <small>{l.title}</small>
                      </span>
                      →
                    </button>
                  ))
              : hits.map((l) => row(l))}
          </div>
        </>
      )}
    </div>
  )
}
