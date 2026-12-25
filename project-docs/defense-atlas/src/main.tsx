import { useState, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Button, ConfigProvider, Drawer, Input, Modal, Tree, Collapse } from 'antd'
import vi from 'antd/locale/vi_VN'
import {
  AppstoreOutlined,
  ArrowRightOutlined,
  BranchesOutlined,
  CodeOutlined,
  DatabaseOutlined,
  FolderOpenOutlined,
  MenuOutlined,
  NodeIndexOutlined,
  PlayCircleFilled,
  QuestionCircleOutlined,
  ReadOutlined,
  SearchOutlined,
  StarOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import {
  flows,
  files,
  tables,
  groups,
  byId,
  featured,
  docs,
  normalize,
  find,
  go,
  openFlow,
  tail,
  revision,
  sources,
  metrics,
} from './model'
import { tour } from './model'
import { FlowList, FlowView, Snippet } from './flow'
import { Overview } from './overview'
import './theme.css'
import { Study, searchLessons, studyFlow } from './study'

const nav = [
  ['tongquan', 'Tổng quan đồ án', ReadOutlined],
  ['', 'Kiến trúc', NodeIndexOutlined],
  ['chucnang', 'Chức năng', AppstoreOutlined],
  ['tep', 'Cây thư mục', FolderOpenOutlined],
  ['dulieu', 'Cơ sở dữ liệu', DatabaseOutlined],
  ['ai', 'Hệ thống AI', ThunderboltOutlined],
  ['kien-thuc-nen', 'Kiến thức nền', ReadOutlined],
  ['hoidap', 'Góc phản biện', QuestionCircleOutlined],
] as const
function Intro() {
  const items = [
    [
      'Nền tảng kế thừa',
      'Giai đoạn 1–13',
      'Xác thực, phân quyền, Kanban thời gian thực, Smart Setup, duyệt AI cơ bản, tác nhân và báo cáo.',
      'Tasks-MoveTask',
    ],
    [
      'Mở rộng học thuật',
      'Giai đoạn 14–15',
      'Hội thoại SSE, rủi ro và sức khỏe dự án, Hybrid AI, chuyên gia, RAG, tích hợp hai chiều và suy luận cục bộ.',
      'RAG',
    ],
    [
      'Hệ sinh thái mở',
      'Giai đoạn 16–17',
      'MCP phi trạng thái, token theo workspace, công cụ đề xuất thay đổi, trợ lý hợp nhất và kiểm thử hệ thống.',
      'Mcp-ProposeMoveTask',
    ],
  ]
  return (
    <>
      <Title title="TeamNexus" kicker="TỔNG QUAN ĐỒ ÁN">
        Nền tảng cộng tác kết nối bảng Kanban thời gian thực với trợ lý AI. Nhóm có thể theo dõi căn cứ của đề
        xuất, quyết định áp dụng và hoàn tác thay đổi.
      </Title>
      <div className="topics">
        {items.map(([title, phase, note, id]) => (
          <button className="panel topic" key={id} onClick={() => openFlow(id)}>
            <small>{phase}</small>
            <h3>{title}</h3>
            <p>{note}</p>
            <ArrowRightOutlined />
          </button>
        ))}
      </div>
      <p className="hint">
        Flutter ở giai đoạn 18 là hướng phát triển. Đối chiếu tài liệu 05 về chuyển đổi đồ án và lộ trình 03
        với phiên bản {revision}.
      </p>
      <div className="rowHeading">
        <h2>Lộ trình thuyết trình</h2>
        <Button type="primary" onClick={() => openFlow('Tasks-MoveTask', 0, true)}>
          Bắt đầu trình chiếu
        </Button>
      </div>
      <p>
        Từ thao tác kéo thẻ, chuyển sang đề xuất, phê duyệt và hoàn tác. Sau đó trình bày cách truy xuất tri
        thức và giới hạn quyền của ứng dụng ngoài.
      </p>
      <FlowList items={tour.map((id) => byId[id])} />
      <h2>Đọc số liệu đúng phạm vi</h2>
      <p className="hint">
        Ở mốc c9a85b8, bộ kiểm thử cục bộ đạt 1.600 ca backend và 893 ca frontend. Đây là kết quả của cả bộ
        kiểm thử. Mỗi luồng dẫn đến mã và bộ kiểm thử liên quan. Các dịch vụ bên ngoài có thể dùng mô phỏng
        khi kiểm thử.
      </p>
    </>
  )
}
const questions = [
  [
    'Tại sao dùng Modular Monolith?',
    'Một tiến trình có thể dùng chung giao dịch và ngữ cảnh dữ liệu. Bốn mô-đun giữ ranh giới bằng interface và hướng tham chiếu. Đổi lại, việc triển khai và mở rộng từng mô-đun vẫn gắn với máy chủ chung.',
    'AiAction-Approve',
  ],
  [
    'Nếu hai máy cùng xem một bảng, máy nào cập nhật trước?',
    'Máy kéo cập nhật tạm ngay lập tức. Máy chủ lưu rồi phát TaskMoved cho nhóm. Máy nhận phải xử lý cả trường hợp đã có thẻ vì phản hồi HTTP và sự kiện đến theo hai đường.',
    'Tasks-MoveTask',
  ],
  [
    'Nếu người dùng bấm duyệt hai lần thì sao?',
    'Dịch vụ kiểm tra trạng thái trước khi gọi bộ áp dụng. Kiểm thử Approve_Twice_Returns409AndDoesNotDuplicateTasks kiểm chứng yêu cầu lặp tuần tự. Đó chưa phải bằng chứng cho mọi tình huống cạnh tranh đồng thời.',
    'AiAction-Approve',
  ],
  [
    'AI hoàn tác có xóa nhầm công việc người khác tạo không?',
    'Với Smart Setup, danh sách createdTaskIds thuộc AppliedSnapshot giới hạn các thẻ cần xử lý. Bộ áp dụng bỏ qua thẻ đã xóa và kiểm tra riêng quan hệ nhãn.',
    'AiAction-Undo',
  ],
  [
    'Vì sao kết hợp Jev và DeepSeek?',
    'Các quyết định có tập đáp án xác định như phân loại phù hợp với Jev. DeepSeek xử lý lập kế hoạch và hội thoại nhiều bước. Ngưỡng tin cậy quyết định mức hỗ trợ, không thay thế quyền ghi.',
    'Confidence',
  ],
  [
    'Nếu mô hình trả kết quả thiếu chắc chắn thì sao?',
    'Kết quả hợp lệ nhưng dưới ngưỡng có thể yêu cầu người dùng chọn thủ công. TaskTriageService kiểm tra Usage riêng để phân biệt tình trạng nhà cung cấp.',
    'TaskTriage-Triage',
  ],
  [
    'RAG có thể đọc nhầm workspace khác không?',
    'Khi truy xuất phải giới hạn ứng viên theo workspace trước khi xếp hạng bằng khoảng cách cosine. Cần thử cả tài liệu bị xóa và hai workspace chứa nội dung giống nhau.',
    'RAG',
  ],
  [
    'GitHub Bot có phải chờ duyệt như Smart Setup?',
    'Tự động hóa đã cấu hình có thể ghi nhận thay đổi đã áp dụng dưới danh tính GitHub Bot. Bí mật webhook và mã giao nhận xác minh nguồn và hỗ trợ chống xử lý trùng. Nhật ký phục vụ hoàn tác.',
    'GitHubWebhook-HandleWebhook',
  ],
  [
    'Ứng dụng bên ngoài có thể tự ý sửa dữ liệu qua MCP?',
    'Máy khách phải dùng token riêng. Quyền được xét theo phạm vi và thành viên hiện tại. Các công cụ propose tạo đề xuất để người có quyền quyết định.',
    'Mcp-ProposeMoveTask',
  ],
  [
    'Có thể khẳng định ONNX luôn rẻ và nhanh hơn không?',
    'Cần so sánh cùng tập dữ liệu, phần cứng, tỷ lệ chuyển tiếp, chất lượng và chi phí vận hành. Mã hỗ trợ suy luận cục bộ chưa chứng minh tính năng đang bật ở mọi môi trường.',
    'Cascade',
  ],
  [
    'Làm sao ngăn tác nhân chạy vô hạn?',
    'Đối chiếu giới hạn thời gian, số lần dùng công cụ và token với chính sách thực thi. Tác vụ dọn lượt treo là lớp xử lý riêng khi tiến trình không kết thúc bình thường.',
    'Job-AgentRunReaper',
  ],
  [
    'Điểm sức khỏe dự án có phải do mô hình tự chấm?',
    'ProjectHealth.Compute tổng hợp các thành phần có trọng số. Có thể tính lại với cùng đầu vào và so sánh với đánh giá rủi ro do Observer tạo ra.',
    'Health',
  ],
  [
    'Phần nào là đóng góp mở rộng của đồ án?',
    'Nhóm kế thừa xác thực, Kanban, Smart Setup và cơ chế phê duyệt cơ bản. Phần mở rộng gồm Hybrid AI, dự báo rủi ro, RAG, tích hợp và MCP. Khi trình bày phần AI, hãy phân biệt đề xuất với phê duyệt, chỉ rõ cơ chế truy xuất tri thức và giới hạn đã kiểm chứng. Flutter là hướng phát triển ở mốc khảo sát.',
    'SmartSetup-Generate',
  ],
]
function Title({ kicker, title, children }: { kicker: string; title: string; children: ReactNode }) {
  return (
    <>
      <div className="eyebrow">{kicker}</div>
      <h1>{title}</h1>
      <p className="lead">{children}</p>
    </>
  )
}
function Topics({ topic, ai }: { topic: number; ai: boolean }) {
  const [q, setQ] = useState('')
  const rows = groups
    .map(([title, note], i) => ({ title, note, id: i + 1 }))
    .filter((x) => !ai || [3, 4, 5, 7, 10, 11, 12, 13].includes(x.id))
  return (
    <>
      <Title
        kicker={ai ? 'HỆ THỐNG AI' : 'DANH MỤC'}
        title={groups[topic - 1]?.[0] ?? (ai ? 'Hệ thống AI' : 'Khám phá chức năng')}
      >
        {groups[topic - 1]?.[1] ??
          (ai
            ? 'Theo dõi quyết định của mô hình, nguồn tri thức và quyền phê duyệt của con người.'
            : groups.length +
              ' nhóm chức năng · ' +
              flows.length +
              ' mục tra cứu · ' +
              metrics.http +
              ' khai báo HTTP trong các mô-đun')}
      </Title>
      {topic > 0 && (
        <button className="backlink" onClick={() => go(ai ? 'ai' : 'chucnang')}>
          ← Trở về danh mục
        </button>
      )}
      <Input
        allowClear
        size="large"
        prefix={<SearchOutlined />}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tìm tên luồng, API, bảng dữ liệu hoặc hàm…"
      />
      {ai && !topic && !q && (
        <div className="aiPath">
          {['TaskTriage-Triage', 'RAG', 'UnifiedAgentChat-Stream', 'AiAction-Approve'].map((id, i) => (
            <button key={id} onClick={() => openFlow(id)}>
              <ThunderboltOutlined />
              {['Jev · Quyết định', 'RAG · Ngữ cảnh', 'DeepSeek · Hội thoại', 'Con người · Duyệt'][i]}
            </button>
          ))}
        </div>
      )}
      {topic || q ? (
        <FlowList
          items={find(q).filter((f) => (topic ? f.topic === topic : rows.some((x) => x.id === f.topic)))}
        />
      ) : (
        <div className="topics">
          {rows.map((x) => (
            <button className="panel topic" key={x.id} onClick={() => go(ai ? 'ai' : 'chucnang', x.id)}>
              <small>
                {String(x.id).padStart(2, '0')} / {flows.filter((f) => f.topic === x.id).length} mục
              </small>
              <h3>{x.title}</h3>
              <p>{x.note}</p>
              <ArrowRightOutlined />
            </button>
          ))}
        </div>
      )}
    </>
  )
}
type TNode = { title: string; key: string; children?: TNode[]; isLeaf?: boolean }
function tree(paths: string[]) {
  const list: TNode[] = []
  for (const path of paths) {
    const parts = path.split('/')
    let parent = list
    parts.forEach((title, i) => {
      const key = parts.slice(0, i + 1).join('/')
      let node = parent.find((n) => n.key === key)
      if (!node) {
        node = { title, key, isLeaf: i === parts.length - 1 }
        parent.push(node)
      }
      if (!node.isLeaf) parent = node.children ??= []
    })
  }
  return list
}
function Browser({ path }: { path: string }) {
  const [q, setQ] = useState('')
  const matches = files.filter((f) => normalize(f).includes(normalize(q)))
  const parts = path.split('/')
  const parents = parts.map((_, i) => parts.slice(0, i + 1).join('/'))
  const detail = files.includes(path)
  useEffect(() => {
    const timer = setTimeout(
      () =>
        document
          .querySelector('.sidebarList .ant-tree-node-selected')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
      70,
    )
    return () => clearTimeout(timer)
  }, [path])
  const linked = flows.filter((f) => docs(f).some((x) => x === path || x.startsWith(path + '/')))
  const refs = sources
    .map((s, i) => ({ ...s, i }))
    .filter((s) => s.file === path)
    .sort((a, b) => a.line - b.line)
  return (
    <>
      <Title kicker="MÃ NGUỒN" title="Cây thư mục">
        {files.length} tệp mã, cấu hình dự án và kiểu giao diện · Chọn tệp để tìm luồng sử dụng.
      </Title>
      <div className="explorer">
        <div className="panel sidebarList">
          <Input
            prefix={<SearchOutlined />}
            placeholder="Lọc theo đường dẫn"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            allowClear
          />
          <div className="scrollList">
            {q ? (
              matches.length ? (
                matches.map((f) => (
                  <button key={f} className="path" onClick={() => go('tep', f)}>
                    {f}
                  </button>
                ))
              ) : (
                <p>Không tìm thấy tệp.</p>
              )
            ) : (
              <Tree.DirectoryTree
                key={path}
                defaultExpandedKeys={parents}
                selectedKeys={[path]}
                treeData={tree(files)}
                onSelect={(keys) => {
                  if (keys[0]) go('tep', String(keys[0]))
                }}
              />
            )}
          </div>
        </div>
        <section className="panel focusBox">
          <div className="eyebrow">{detail ? 'TỆP' : 'THƯ MỤC'}</div>
          <h2>{tail(path)}</h2>
          <code className="path">{path}</code>
          {detail && refs.length > 0 && (
            <Collapse
              items={refs.map((s) => ({
                key: s.i,
                label: 'Đoạn mã · dòng ' + s.line,
                children: <Snippet index={s.i} />,
              }))}
            />
          )}
          <h3>Luồng liên quan ({linked.length})</h3>
          {linked.length ? (
            <FlowList items={linked} />
          ) : (
            <p className="hint">Tệp thuộc cây mã nguồn. Chưa gắn đoạn trích trực tiếp với luồng nào.</p>
          )}
        </section>
      </div>
    </>
  )
}
function Data({ name }: { name: string }) {
  const [q, setQ] = useState('')
  const t = tables[name] ?? tables.tasks
  const incoming = Object.keys(tables).filter((n) => tables[n].refs.some((r) => r.target === name))
  return (
    <>
      <Title kicker="POSTGRESQL 18 · PGVECTOR" title="Cơ sở dữ liệu">
        {Object.keys(tables).length} bảng từ ảnh chụp mô hình EF Core. Mũi tên đi từ bảng chứa khóa ngoại tới
        bảng được tham chiếu.
      </Title>
      <div className="explorer">
        <div className="panel sidebarList">
          <Input
            value={q}
            allowClear
            placeholder="Tìm bảng hoặc entity"
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="scrollList">
            {Object.keys(tables)
              .filter((x) => normalize(x + ' ' + tables[x].entity).includes(normalize(q)))
              .map((x) => (
                <button
                  className={'tbl ' + (name === x ? 'chosen' : '')}
                  key={x}
                  onClick={() => go('dulieu', x)}
                >
                  {x}
                </button>
              ))}
          </div>
        </div>
        <div className="panel focusBox">
          <div className="eyebrow">{t.entity}</div>
          <h2>{name}</h2>
          <button className="path" onClick={() => go('tep', t.file)}>
            {t.file}
          </button>
          <div className="relations">
            {t.refs.map((r) => (
              <button key={r.field} onClick={() => go('dulieu', r.target)}>
                <span>{r.field}</span>
                <svg aria-hidden="true" width="48" height="15" viewBox="0 0 48 15">
                  <path
                    d="M1 2L9 7L1 12M1 7H45M40 1V13M45 1V13"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
                <b>{r.target}</b>
              </button>
            ))}
          </div>
          {incoming.length > 0 && (
            <>
              <h3>Bảng tham chiếu đến đây</h3>
              <div className="chips">
                {incoming.map((x) => (
                  <button key={x} onClick={() => go('dulieu', x)}>
                    {x}
                  </button>
                ))}
              </div>
            </>
          )}
          <h3>Cột dữ liệu ({t.columns.length})</h3>
          <div className="chips">
            {t.columns.map((x) => (
              <code key={x}>{x}</code>
            ))}
          </div>
          <h3>Luồng có liên quan</h3>
          <FlowList items={flows.filter((f) => f.tables.includes(name))} />
        </div>
      </div>
    </>
  )
}
const parse = () => {
  try {
    return location.hash.slice(2).split('/').map(decodeURIComponent)
  } catch {
    return ['']
  }
}
const slots = 'tn-atlas-stars'
function App() {
  const [route, setRoute] = useState(parse),
    [search, showSearch] = useState(false),
    [q, setQ] = useState(''),
    [menu, setMenu] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(slots) ?? 'null') ?? featured.slice(0, 3)
    } catch {
      return featured.slice(0, 3)
    }
  })
  const [page, rawArg, n, branch] = route
  const arg = rawArg && Object.hasOwn(Object.prototype, rawArg) ? '' : rawArg
  const showing = page === 'chieu',
    isFlow = page === 'luong' || showing
  useEffect(() => {
    const change = () => {
      setRoute(parse())
      showSearch(false)
      setMenu(false)
      setQ('')
      window.scrollTo(0, 0)
    }
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        showSearch(true)
      }
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('hashchange', change)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])
  function toggle() {
    const next = favorites.includes(arg) ? favorites.filter((x) => x !== arg) : [arg, ...favorites]
    setFavorites(next)
    try {
      localStorage.setItem(slots, JSON.stringify(next))
    } catch {
      /* Cho phép bộ nhớ tạm khi chặn localStorage */
    }
  }
  const fromTopic = page === 'chucnang' || page === 'ai'
  const present = () =>
    openFlow(
      isFlow
        ? arg
        : fromTopic && arg
          ? (flows.find((x) => x.topic === Number(arg))?.id ?? featured[0])
          : page === 'ai'
            ? 'TaskTriage-Triage'
            : page === 'kien-thuc-nen'
              ? (studyFlow(arg) ?? featured[0])
              : featured[0],
      isFlow ? Number(n) : 0,
      true,
      isFlow && branch === 'loi',
    )
  const sidebar = (
    <>
      <button className="logo" onClick={() => go('')}>
        <img alt="" src={document.querySelector<HTMLLinkElement>('link[rel=icon]')?.href} />
        TeamNexus
      </button>
      <div className="navBody">
        <div className="navtitle">KHÁM PHÁ</div>
        {nav.map(([key, title, Icon]) => (
          <button
            key={key}
            className={'navItem ' + (page === key || (isFlow && key === 'chucnang') ? 'chosen' : '')}
            onClick={() => {
              go(key)
              setMenu(false)
            }}
          >
            <Icon />
            {title}
          </button>
        ))}
        <div className="navtitle divided">
          ĐÃ ĐÁNH DẤU <StarOutlined />
        </div>
        {favorites
          .filter((id) => byId[id])
          .map((id, i) => (
            <button key={id} className={'mark ' + (arg === id ? 'chosen' : '')} onClick={() => openFlow(id)}>
              <i style={{ background: ['#4f65ea', '#8854df', '#12a487', '#dd8423'][i % 4] }} />
              {byId[id].title}
            </button>
          ))}
        {!favorites.length && <small>Chọn ngôi sao trong luồng để lưu tại đây.</small>}
      </div>
      <footer className="navfoot">
        <BranchesOutlined />
        <span>
          Phiên bản mã nguồn<b>{revision}</b>
        </span>
      </footer>
    </>
  )
  return (
    <ConfigProvider
      locale={vi}
      theme={{
        token: {
          motion: false,
          colorPrimary: '#4f46e5',
          fontFamily: 'Be Vietnam Pro, Segoe UI, sans-serif',
          borderRadius: 9,
          colorText: '#18233b',
          colorBorder: '#dfe4ee',
          controlHeight: 36,
        },
      }}
    >
      {!showing && (
        <>
          <aside>{sidebar}</aside>
          <Drawer
            placement="left"
            width={275}
            open={menu}
            onClose={() => setMenu(false)}
            styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
          >
            {sidebar}
          </Drawer>
          <header className="top">
            <button className="hamb" onClick={() => setMenu(true)} aria-label="Điều hướng">
              <MenuOutlined />
            </button>
            <div className="crumb">
              <ReadOutlined /> Sổ tay đồ án <span>/</span>{' '}
              <b>{isFlow ? 'Luồng xử lý' : (nav.find((x) => x[0] === page)?.[1] ?? 'Kiến trúc')}</b>
            </div>
            <button className="finder" onClick={() => showSearch(true)}>
              <SearchOutlined />
              <span>Tìm chức năng, tệp, hàm…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <Button type="primary" icon={<PlayCircleFilled />} onClick={present}>
              Trình chiếu
            </Button>
          </header>
        </>
      )}
      <main className={showing ? 'full' : ''}>
        {isFlow ? (
          <FlowView
            id={arg}
            n={Number(n)}
            fail={branch === 'loi'}
            show={showing}
            favorite={favorites.includes(arg)}
            toggle={toggle}
          />
        ) : fromTopic ? (
          <Topics key={page + arg} topic={Number(arg) || 0} ai={page === 'ai'} />
        ) : page === 'tongquan' ? (
          <Intro />
        ) : page === 'tep' ? (
          <Browser path={arg || 'src/TeamNexus.Api/Program.cs'} />
        ) : page === 'dulieu' ? (
          <Data name={Object.hasOwn(tables, arg) ? arg : 'tasks'} />
        ) : page === 'kien-thuc-nen' ? (
          <Study route={route} />
        ) : page === 'hoidap' ? (
          <>
            <Title kicker="DIỄN TẬP" title="Góc phản biện">
              Chọn câu hỏi để xem gợi ý trả lời, giới hạn và vị trí cần đối chiếu.
            </Title>
            <Collapse
              accordion
              items={questions.map(([label, answer, id], i) => ({
                key: id + i,
                label: String(i + 1).padStart(2, '0') + ' · ' + label,
                children: (
                  <>
                    <p>{answer}</p>
                    <Button onClick={() => openFlow(id)}>
                      Xem luồng liên quan <ArrowRightOutlined />
                    </Button>
                  </>
                ),
              }))}
            />
          </>
        ) : (
          <Overview />
        )}
      </main>
      {search && (
        <Modal
          title="Tìm trong TeamNexus"
          open={search}
          onCancel={() => showSearch(false)}
          footer={null}
          width={670}
          destroyOnHidden
        >
          <Input
            size="large"
            autoFocus
            prefix={<SearchOutlined />}
            placeholder="Nhập từ khóa, ví dụ MoveTaskAsync"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onPressEnter={() => {
              const hit = find(q)[0]
              if (hit) {
                showSearch(false)
                openFlow(hit.id)
              } else if (searchLessons(q)[0]) {
                showSearch(false)
                go('kien-thuc-nen', searchLessons(q)[0].id)
              }
            }}
          />
          <div
            className="results"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('button')) showSearch(false)
            }}
          >
            {q &&
              searchLessons(q)
                .slice(0, 4)
                .map((l) => (
                  <button className="path" key={l.id} onClick={() => go('kien-thuc-nen', l.id)}>
                    <ReadOutlined /> Kiến thức nền · {l.title}
                  </button>
                ))}
            {q &&
              files
                .filter((f) => normalize(tail(f)).includes(normalize(q)))
                .slice(0, 4)
                .map((f) => (
                  <button key={f} className="path" onClick={() => go('tep', f)}>
                    <CodeOutlined /> {f}
                  </button>
                ))}
            {q &&
              Object.keys(tables)
                .filter((t) => t.includes(normalize(q)))
                .slice(0, 3)
                .map((t) => (
                  <button className="path" key={t} onClick={() => go('dulieu', t)}>
                    <DatabaseOutlined /> {t}
                  </button>
                ))}
            <FlowList items={q ? find(q) : featured.map((x) => byId[x])} />
          </div>
        </Modal>
      )}
    </ConfigProvider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
