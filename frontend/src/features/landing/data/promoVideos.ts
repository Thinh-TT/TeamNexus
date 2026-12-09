export type PromoVideoCategory = 'all' | 'workflow' | 'ai' | 'integrations'

export type PromoPosterVariant =
  | 'overview'
  | 'kanban'
  | 'ai-assistant'
  | 'accountability'
  | 'ecosystem'
  | 'analytics'

export interface PromoVideoItem {
  id: string
  eyebrow: string
  title: string
  description: string
  duration: string
  category: Exclude<PromoVideoCategory, 'all'>
  highlights: string[]
  posterVariant: PromoPosterVariant
  /** Điền đường dẫn file .mp4 (ví dụ: '/videos/overview.mp4') khi đã có video */
  videoUrl?: string
  /** Hoặc điền link YouTube embed (ví dụ: 'https://www.youtube.com/embed/...') */
  youtubeEmbedUrl?: string
  /** Tuỳ chọn ảnh bìa riêng thay cho minh họa giao diện mặc định */
  posterImageUrl?: string
}

export const HERO_PROMO_VIDEO: PromoVideoItem = {
  id: 'overview-tour',
  eyebrow: 'Video tổng quan · 26 giây',
  title: 'Toàn cảnh TeamNexus: Từ bảng Kanban đến Trợ lý AI minh bạch',
  description:
    'Xem cách một đội ngũ tạo không gian làm việc, tổ chức bảng công việc thời gian thực, trò chuyện với AI ngay trên thẻ và kiểm duyệt mọi thay đổi chỉ với một cú nhấp.',
  duration: '00:26',
  category: 'workflow',
  posterVariant: 'overview',
  videoUrl: '/videos/overview-tour.mp4',
  posterImageUrl: '/videos/overview-tour-poster.jpg',
  highlights: [
    'Kéo thả thẻ công việc & đồng bộ tức thời cho cả nhóm',
    'Kéo thẻ trực tiếp vào khung chat AI để hỏi đáp và tách việc',
    'Mọi đề xuất của AI đều chờ bạn phê duyệt và hoàn tác 1 chạm',
  ],
}

export const FEATURE_PROMO_VIDEOS: PromoVideoItem[] = [
  {
    id: 'kanban-realtime',
    eyebrow: '01 · Kanban & Lịch biểu',
    title: 'Bảng Kanban thời gian thực & Chế độ xem Lịch',
    description:
      'Mọi cập nhật cột, thẻ công việc và bình luận hiển thị ngay lập tức trên màn hình của các thành viên. Chuyển đổi sang chế độ Lịch bất cứ lúc nào để theo dõi hạn chót trực quan.',
    duration: '00:18',
    category: 'workflow',
    posterVariant: 'kanban',
    videoUrl: '/videos/kanban-realtime.mp4',
    posterImageUrl: '/videos/kanban-realtime-poster.jpg',
    highlights: [
      'Kéo thả mượt mà giữa các cột trạng thái và sắp xếp ưu tiên',
      'Chế độ xem Lịch tháng làm nổi bật các ngày có thẻ sắp hoặc quá hạn',
      'Tìm kiếm và lọc thẻ xuyên suốt nhiều bảng với phím tắt Ctrl+K',
    ],
  },
  {
    id: 'ai-assistant',
    eyebrow: '02 · Trợ lý AI đồng hành',
    title: 'Trợ lý AI lập kế hoạch & phân loại tự động',
    description:
      'Chỉ cần mô tả mục tiêu dự án bằng tiếng Việt tự nhiên, AI sẽ gợi ý cấu trúc bảng, phân rã danh sách việc cần làm và đề xuất người phụ trách phù hợp dựa trên khối lượng công việc hiện tại.',
    duration: '00:20',
    category: 'ai',
    posterVariant: 'ai-assistant',
    videoUrl: '/videos/ai-assistant.mp4',
    posterImageUrl: '/videos/ai-assistant-poster.jpg',
    highlights: [
      'Tạo bảng dự án hoàn chỉnh hoặc tách việc nhỏ chỉ từ một đoạn mô tả',
      'Đính kèm tối đa 8 thẻ vào khung chat AI ngay bên cạnh bảng Kanban',
      'Gợi ý nhãn, độ ưu tiên và cảnh báo sớm các thẻ có nguy cơ trễ hạn',
    ],
  },
  {
    id: 'accountability-undo',
    eyebrow: '03 · Kiểm soát & Minh bạch',
    title: 'Kiểm duyệt minh bạch & Hoàn tác 1 chạm',
    description:
      'AI không bao giờ tự ý sửa dữ liệu công việc của bạn. Mọi đề xuất thay đổi đều đi qua danh sách chờ duyệt rõ ràng kèm lý do cụ thể và nút Hoàn tác bất cứ lúc nào.',
    duration: '00:16',
    category: 'ai',
    posterVariant: 'accountability',
    videoUrl: '/videos/accountability-undo.mp4',
    posterImageUrl: '/videos/accountability-undo-poster.jpg',
    highlights: [
      'Xem trước chính xác những gì sẽ thay đổi trước khi bấm Phê duyệt',
      'Từ chối kèm ghi chú hoặc Phê duyệt áp dụng ngay trong 1 bước',
      'Hoàn tác 1 chạm để khôi phục nguyên trạng dữ liệu trước đó',
    ],
  },
  {
    id: 'knowledge-integrations',
    eyebrow: '04 · Tri thức & Kết nối',
    title: 'Kho tri thức nhóm & Kết nối GitHub, Slack, Discord',
    description:
      'Lưu tài liệu quy trình nội bộ để AI trả lời sát thực tế của đội ngũ, đồng thời nhận thông báo qua Slack/Discord và tự động cập nhật thẻ theo trạng thái Pull Request trên GitHub.',
    duration: '00:18',
    category: 'integrations',
    posterVariant: 'ecosystem',
    videoUrl: '/videos/knowledge-integrations.mp4',
    posterImageUrl: '/videos/knowledge-integrations-poster.jpg',
    highlights: [
      'Nạp tài liệu nội bộ vào Kho tri thức để AI tra cứu khi giải đáp',
      'Tự động chuyển thẻ sang Đang duyệt PR hoặc Hoàn thành khi merge PR',
      'Gửi thông báo nhắc việc và cảnh báo tiến độ tới Slack hoặc Discord',
    ],
  },
  {
    id: 'analytics-reporting',
    eyebrow: '05 · Báo cáo & Sức khỏe dự án',
    title: 'Điểm Sức khỏe Dự án, Biểu đồ Vận tốc & Xuất PDF/Excel',
    description:
      'Theo dõi chỉ số Sức khỏe Dự án thang 0–100 khách quan, quan sát biểu đồ vận tốc hoàn thành theo múi giờ địa phương và kết xuất tệp báo cáo PDF hoặc bảng tính Excel 5 trang trong 1 chạm.',
    duration: '00:18',
    category: 'workflow',
    posterVariant: 'analytics',
    videoUrl: '/videos/analytics-reporting.mp4',
    posterImageUrl: '/videos/analytics-reporting-poster.jpg',
    highlights: [
      'Chỉ số Sức khỏe Dự án 0–100 dựa trên 5 trọng số minh bạch',
      'Biểu đồ Vận tốc & Tiến độ theo ngày hoặc tuần chuẩn múi giờ',
      'Xuất báo cáo PDF và bảng tính Excel 5 trang trực tiếp chỉ với 1 chạm',
    ],
  },
]
