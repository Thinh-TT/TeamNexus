import { useState } from 'react'
import { Button, Drawer, Segmented } from 'antd'
import {
  ApiOutlined,
  ArrowRightOutlined,
  BarChartOutlined,
  BlockOutlined,
  CloudServerOutlined,
  CodeOutlined,
  DatabaseOutlined,
  ExpandOutlined,
  ExperimentOutlined,
  FileSearchOutlined,
  NodeIndexOutlined,
  ProjectOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { flows, byId, featured, openFlow, go } from './model'

const nodes = [
  {
    name: 'Frontend',
    short: 'React 19 · TypeScript',
    icon: CodeOutlined,
    color: 'blue',
    path: 'frontend/src/app/router.tsx',
    text: 'Các trang React dùng chung khung workspace. Thao tác giao diện đi qua hook và lớp gọi API. SignalR đưa thay đổi về máy khách, còn chat nhận từng phần qua SSE.',
    topics: [2, 9, 10],
  },
  {
    name: 'Auth',
    short: 'Xác thực',
    icon: SafetyCertificateOutlined,
    color: 'blue',
    path: 'src/Modules/Auth',
    text: 'Xác thực Google và GitHub, cấp cookie và làm mới phiên. Vai trò quản trị hệ thống được kiểm tra riêng với vai trò thành viên workspace.',
    topics: [1],
  },
  {
    name: 'Board',
    short: 'Cộng tác',
    icon: ProjectOutlined,
    color: 'mint',
    path: 'src/Modules/Board',
    text: 'Sở hữu không gian làm việc, bảng, cột, công việc và luồng SignalR. Board công bố các interface để AI sử dụng mà không cần tham chiếu ngược tới Ai.',
    topics: [2, 8, 9],
  },
  {
    name: 'AI',
    short: 'Điều phối AI',
    icon: ThunderboltOutlined,
    color: 'purple',
    path: 'src/Modules/Ai',
    text: 'Jev hỗ trợ quyết định nhanh, DeepSeek phục vụ suy luận. Mô-đun còn quản lý tác nhân, truy xuất tri thức, duyệt thay đổi, webhook và MCP.',
    topics: [3, 4, 5, 7, 10, 11, 12, 13],
  },
  {
    name: 'Reporting',
    short: 'Báo cáo',
    icon: BarChartOutlined,
    color: 'orange',
    path: 'src/Modules/Reporting',
    text: 'Tổng hợp dữ liệu tiến độ, chuỗi thời gian và báo cáo theo bảng. QuestPDF tạo tệp PDF, ClosedXML tạo bảng tính Excel.',
    topics: [6],
  },
  {
    name: 'PostgreSQL',
    short: 'Phiên bản 18 · pgvector',
    icon: DatabaseOutlined,
    color: 'blue',
    path: 'src/TeamNexus.Persistence/Data',
    text: 'TeamNexusDbContext dùng chung giữa các mô-đun. PostgreSQL lưu nghiệp vụ và vector của kho tri thức. Các cấu hình EF mô tả khóa, chỉ mục và quy tắc xóa mềm.',
    topics: [2, 11],
  },
  {
    name: 'ASP.NET Core',
    short: '.NET 10',
    icon: CloudServerOutlined,
    color: 'purple',
    path: 'src/TeamNexus.Api/Program.cs',
    text: 'Một ứng dụng máy chủ đăng ký bốn mô-đun. Minimal API nhận HTTP, BoardHub phục vụ thời gian thực và /mcp dành cho máy khách dùng token riêng.',
    topics: [1, 2, 13],
  },
]
function Picture({ db = false }: { db?: boolean }) {
  return (
    <svg viewBox="0 0 112 88" width="100" height="78" aria-hidden="true">
      <defs>
        <linearGradient id="screen" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#cfddff" />
          <stop offset="1" stopColor="#eef2ff" />
        </linearGradient>
        <linearGradient id="disk">
          <stop stopColor="#7682ff" />
          <stop offset=".3" stopColor="#a3b4ff" />
          <stop offset="1" stopColor="#4c53cc" />
        </linearGradient>
      </defs>
      {db ? (
        <g>
          {[48, 29, 10].map((y) => (
            <g key={y} transform={'translate(0 ' + y + ')'}>
              <path d="M20 9v16a36 11 0 0 0 72 0V9" fill="url(#disk)" stroke="#4951c7" strokeWidth="1.4" />
              <ellipse cx="56" cy="9" rx="36" ry="11" fill="#dce4ff" stroke="#535bc9" strokeWidth="1.5" />
              <circle cx="78" cy="26" r="2.2" fill="#fff" />
              <circle cx="71" cy="28" r="2.2" fill="#dceaff" />
            </g>
          ))}
          <ellipse cx="56" cy="19" rx="25" ry="6.5" fill="#aabaff" />
        </g>
      ) : (
        <g stroke="#445cd5" strokeWidth="1.6" strokeLinejoin="round">
          <rect x="15" y="11" width="89" height="65" rx="7" fill="#839afa" />
          <rect x="10" y="6" width="89" height="65" rx="7" fill="url(#screen)" />
          <path d="M10 21h89" />
          {[18, 25, 32].map((x) => (
            <circle key={x} cx={x} cy="14" r="1.9" stroke="none" fill="#5863d6" />
          ))}
          <rect x="17" y="28" width="17" height="35" rx="3" fill="#fff" stroke="none" />
          <path d="M22 35h7m-7 6h5m-5 6h7" strokeLinecap="round" />
          <rect x="41" y="28" width="50" height="35" rx="4" fill="#fff" stroke="none" />
          <path
            d="m60 39-6 6 6 6m12-12 6 6-6 6m-3-15-6 18"
            strokeWidth="2.6"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      )}
    </svg>
  )
}
function Diagram({ choose }: { choose: (n: number) => void }) {
  const tile = (i: number) => {
    const n = nodes[i]
    return (
      <button className={'module ' + n.color} key={i} onClick={() => choose(i)}>
        <i className="glyph">
          <n.icon />
        </i>
        <span>
          <b>{n.name}</b>
          <small>{n.short}</small>
        </span>
      </button>
    )
  }
  return (
    <div className="map">
      <button className="terminal" onClick={() => choose(0)}>
        <Picture />
        <b>Frontend</b>
        <small>React 19 · TypeScript</small>
      </button>
      <div className="wire">
        <span>REST API</span>
        <i />
        <i className="back" />
        <span>SignalR · SSE</span>
      </div>
      <section className="server">
        <button className="serverTitle" onClick={() => choose(6)}>
          <CloudServerOutlined /> ASP.NET Core <em>.NET 10</em>
        </button>
        <div className="mods">{[1, 2, 3, 4].map(tile)}</div>
        <button className="persist" onClick={() => choose(5)}>
          <DatabaseOutlined /> EF Core 10 <span>·</span> Persistence
        </button>
      </section>
      <div className="wire">
        <span>SQL</span>
        <i />
        <i className="back" />
        <span>Kết quả</span>
      </div>
      <button className="terminal" onClick={() => choose(5)}>
        <Picture db />
        <b>PostgreSQL</b>
        <small>18 · pgvector</small>
      </button>
    </div>
  )
}
function Hosting() {
  return (
    <div className="deps">
      <h3>Hạ tầng triển khai TeamNexus</h3>
      <div className="providerRow">
        <b>
          Vercel<small>React SPA</small>
        </b>
        <ArrowRightOutlined />
        <b>
          Render<small>ASP.NET Core</small>
        </b>
        <ArrowRightOutlined />
        <b>
          Neon<small>PostgreSQL 18</small>
        </b>
      </div>
      <p>
        Cloudflare quản lý DNS và SSL. API điều phối dịch vụ AI, gửi thư qua Resend và tích hợp GitHub, Slack,
        Discord.
      </p>
      <small>
        Tham khảo project-docs/02-tech-stack-decisions.md · Mục 3. Đây là sơ đồ thiết kế của ứng dụng.
      </small>
    </div>
  )
}
function Dependencies({ choose }: { choose: (n: number) => void }) {
  return (
    <div className="deps">
      <h3>Chiều tham chiếu giữa các dự án</h3>
      <div>
        {[3, 4, 2].map((n, i) => (
          <span key={n}>
            {i > 0 && <ArrowRightOutlined />}
            <Button onClick={() => choose(n)}>{nodes[n].name}</Button>
          </span>
        ))}
      </div>
      <p>
        AI còn tham chiếu trực tiếp Board. Auth độc lập với ba mô-đun còn lại. Cả bốn cùng sử dụng Shared và
        Persistence.
      </p>
      <div className="port">
        <ApiOutlined /> <b>Board → INotificationWriter</b> · AI cung cấp triển khai qua DI.
      </div>
      <small>Đây là lời gọi qua interface khi chạy. Dự án Board không tham chiếu dự án Ai.</small>
    </div>
  )
}
export function Overview() {
  const [mode, setMode] = useState('Tổng thể'),
    [active, set] = useState(-1),
    [wide, zoom] = useState(false)
  const node = nodes[active]
  return (
    <>
      <div className="eyebrow">
        <BlockOutlined /> KIẾN TRÚC
      </div>
      <h1>Kiến trúc hệ thống</h1>
      <p className="lead">Khám phá cách giao diện, bốn mô-đun nghiệp vụ và cơ sở dữ liệu kết nối với nhau.</p>
      <section
        className={'canvas panel ' + (wide ? 'wide' : '')}
        onKeyDown={(e) => {
          if (e.key === 'Escape') zoom(false)
        }}
      >
        <div className="bar">
          <div className="stackTitle">
            <NodeIndexOutlined /> Modular Monolith
          </div>
          <div className="inline">
            <Segmented options={['Tổng thể', 'Phụ thuộc', 'Hạ tầng']} value={mode} onChange={setMode} />
            <Button
              aria-label={wide ? 'Thu nhỏ' : 'Phóng to'}
              icon={<ExpandOutlined />}
              onClick={() => zoom(!wide)}
            />
          </div>
        </div>
        {mode === 'Tổng thể' ? (
          <Diagram choose={set} />
        ) : mode === 'Hạ tầng' ? (
          <Hosting />
        ) : (
          <Dependencies choose={set} />
        )}
        <div className="foot">
          <span>
            <i className="dot" />{' '}
            {mode === 'Hạ tầng' ? 'Thông tin từ tài liệu kiến trúc' : 'Chọn một thành phần để xem chi tiết'}
          </span>
          <button
            onClick={() => {
              zoom(false)
              go('dulieu', 'tasks')
            }}
          >
            Xem dữ liệu <ArrowRightOutlined />
          </button>
        </div>
      </section>
      <div className="rowHeading">
        <h2>Luồng tiêu biểu</h2>
        <button onClick={() => go('chucnang')}>
          Tất cả chức năng <ArrowRightOutlined />
        </button>
      </div>
      <div className="examples">
        {featured.slice(0, 3).map((id, i) => {
          const f = byId[id],
            Icon = [ProjectOutlined, ExperimentOutlined, FileSearchOutlined][i]
          return (
            <button
              key={id}
              className={'panel example ' + ['blue', 'purple', 'mint'][i]}
              onClick={() => openFlow(id)}
            >
              <span className="inline">
                <i className="glyph">
                  <Icon />
                </i>
                <small>{['KANBAN', 'GIẢI TRÌNH AI', 'KHO TRI THỨC'][i]}</small>
                <ArrowRightOutlined />
              </span>
              <b>{f.title}</b>
              <span>
                {
                  [
                    'Kéo thả và đồng bộ qua SignalR',
                    'Từ chờ duyệt đến áp dụng',
                    'Tìm đoạn văn theo ngữ nghĩa',
                  ][i]
                }
              </span>
            </button>
          )
        })}
      </div>
      <Drawer width={430} open={!!node} onClose={() => set(-1)} title={node?.name}>
        {node && (
          <>
            <p className="lead">{node.text}</p>
            <code className="path">{node.path}</code>
            <Button
              onClick={() => {
                zoom(false)
                set(-1)
                go('tep', node.path)
              }}
            >
              Mở cây thư mục
            </Button>
            <h3>Chức năng liên quan</h3>
            {node.topics.map((n) => (
              <button
                className="listItem"
                key={n}
                onClick={() => {
                  set(-1)
                  zoom(false)
                  go('chucnang', n)
                }}
              >
                {flows.find((f) => f.topic === n)?.topic}.{' '}
                {
                  [
                    'Xác thực',
                    'Kanban',
                    'Khởi tạo',
                    'Giải trình',
                    'Giám sát',
                    'Báo cáo',
                    'Tác nhân',
                    'Workspace',
                    'Tổng quan',
                    'Hội thoại',
                    'Hybrid AI & RAG',
                    'Tích hợp',
                    'MCP & ONNX',
                  ][n - 1]
                }
                <ArrowRightOutlined />
              </button>
            ))}
          </>
        )}
      </Drawer>
    </>
  )
}
