import React, { useEffect, useRef, useState } from 'react'
import {
  BranchesOutlined,
  CheckCircleFilled,
  RobotOutlined,
  SoundOutlined,
  UndoOutlined,
} from '@ant-design/icons'
import { Flex, Typography } from 'antd'
import type { PromoPosterVariant, PromoVideoItem } from '../data/promoVideos'

interface PromoVideoCardProps {
  video: PromoVideoItem
  onPlay: (video: PromoVideoItem) => void
  compact?: boolean
  /** Tự động phát lặp không tiếng trên thẻ (dùng cho video Hero) */
  autoPlayLoop?: boolean
}

export const PromoPosterIllustration: React.FC<{ variant: PromoPosterVariant }> = ({ variant }) => {
  switch (variant) {
    case 'kanban':
      return (
        <div style={{ padding: '20px 24px', height: '100%', display: 'flex', gap: 12, alignItems: 'stretch' }}>
          {[
            { name: 'Cần làm', cards: ['TN-12 · Thiết kế màn hình chính', 'TN-14 · Chuẩn bị nội dung'] },
            { name: 'Đang làm', cards: ['TN-15 · Kéo thả thẻ thời gian thực'] },
            { name: 'Hoàn thành', cards: ['TN-09 · Đồng bộ thông báo nhóm'], done: true },
          ].map((col) => (
            <div
              key={col.name}
              style={{
                flex: 1,
                backgroundColor: '#f6f5f4',
                borderRadius: 8,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: '#615d59' }}>{col.name}</div>
              {col.cards.map((title) => (
                <div
                  key={title}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid rgba(0, 0, 0, 0.08)',
                    borderRadius: 6,
                    padding: '8px 10px',
                    fontSize: 11,
                    fontWeight: 500,
                    color: col.done ? '#9b9a97' : '#191919',
                  }}
                >
                  {col.done && <CheckCircleFilled style={{ color: '#1aae39', marginRight: 5 }} />}
                  {title}
                </div>
              ))}
            </div>
          ))}
        </div>
      )

    case 'ai-assistant':
      return (
        <div style={{ padding: '20px 24px', height: '100%', display: 'flex', gap: 12, alignItems: 'center' }}>
          <div
            style={{
              flex: 1,
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              borderRadius: 8,
              padding: 14,
            }}
          >
            <Flex align="center" gap={6} style={{ marginBottom: 10 }}>
              <RobotOutlined style={{ color: '#0075de' }} />
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#191919' }}>Trợ lý AI trên bảng</span>
            </Flex>
            <div style={{ fontSize: 11, color: '#615d59', backgroundColor: '#f6f5f4', borderRadius: 6, padding: '8px 10px', marginBottom: 8 }}>
              “Chia nhỏ mục tiêu ra mắt v2 thành 4 công việc cụ thể cho tuần này.”
            </div>
            <div style={{ fontSize: 11, color: '#005bab', backgroundColor: '#f2f9ff', border: '1px solid #cde4fc', borderRadius: 6, padding: '8px 10px' }}>
              Đã tạo bản xem trước 4 thẻ kèm gợi ý người phụ trách.
            </div>
          </div>
        </div>
      )

    case 'accountability':
      return (
        <div style={{ padding: '20px 24px', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              width: '100%',
              maxWidth: 360,
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.09)',
              borderRadius: 10,
              padding: 16,
            }}
          >
            <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#191919' }}>Đề xuất chờ duyệt</span>
              <span style={{ fontSize: 10.5, fontWeight: 600, color: '#dd5b00', backgroundColor: '#fff6ee', padding: '2px 8px', borderRadius: 9999 }}>
                Chờ xác nhận
              </span>
            </Flex>
            <div style={{ fontSize: 11.5, color: '#615d59', marginBottom: 12 }}>
              Thêm 3 thẻ công việc con vào cột Cần làm
            </div>
            <Flex gap={8}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#ffffff', backgroundColor: '#0075de', padding: '5px 12px', borderRadius: 6 }}>
                Phê duyệt
              </span>
              <span style={{ fontSize: 11, fontWeight: 500, color: '#191919', backgroundColor: '#f6f5f4', padding: '5px 12px', borderRadius: 6, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <UndoOutlined /> Hoàn tác
              </span>
            </Flex>
          </div>
        </div>
      )

    case 'ecosystem':
      return (
        <div style={{ padding: '20px 24px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              borderRadius: 8,
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Flex align="center" gap={8}>
              <BranchesOutlined style={{ color: '#0075de' }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: '#191919' }}>PR #64 · TN-18 Cập nhật giao diện</span>
            </Flex>
            <span style={{ fontSize: 10.5, fontWeight: 600, color: '#1aae39', backgroundColor: '#eefaf1', padding: '2px 8px', borderRadius: 9999 }}>
              Merged → Done
            </span>
          </div>
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              borderRadius: 8,
              padding: '10px 14px',
              fontSize: 11.5,
              color: '#615d59',
            }}
          >
            Slack & Discord · Đã gửi tóm tắt tiến độ tới kênh #team-updates
          </div>
        </div>
      )

    case 'analytics':
      return (
        <div style={{ padding: '20px 24px', height: '100%', display: 'flex', gap: 12, alignItems: 'center' }}>
          <div
            style={{
              flex: 1,
              backgroundColor: '#ffffff',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              borderRadius: 8,
              padding: 14,
            }}
          >
            <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#191919' }}>Điểm Sức khỏe Dự án</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#1aae39', backgroundColor: '#eefaf1', padding: '2px 8px', borderRadius: 9999 }}>
                91/100 · Tốt
              </span>
            </Flex>
            <div style={{ fontSize: 11.5, color: '#615d59' }}>
              Biểu đồ Vận tốc 7 ngày · Xuất PDF & Excel 5 trang
            </div>
          </div>
        </div>
      )

    case 'overview':
    default:
      return (
        <div style={{ padding: '22px 26px', height: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Flex justify="space-between" align="center">
            <span style={{ fontSize: 12, fontWeight: 700, color: '#191919' }}>Không gian làm việc · Sprint 1</span>
            <span style={{ fontSize: 11, color: '#1aae39', fontWeight: 600 }}>● Đồng bộ trực tiếp</span>
          </Flex>
          <div style={{ flex: 1, display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, backgroundColor: '#f6f5f4', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: '#615d59', marginBottom: 8 }}>Đang làm</div>
              <div style={{ backgroundColor: '#ffffff', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 6, padding: 8, fontSize: 11, color: '#191919' }}>
                TN-21 · Thiết kế trang chủ
              </div>
            </div>
            <div style={{ flex: 1, backgroundColor: '#f6f5f4', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: '#615d59', marginBottom: 8 }}>Đang duyệt PR</div>
              <div style={{ backgroundColor: '#ffffff', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 6, padding: 8, fontSize: 11, color: '#191919' }}>
                TN-19 · Thêm bộ lọc tìm kiếm
              </div>
            </div>
            <div style={{ flex: 1, backgroundColor: '#f2f9ff', border: '1px solid #cde4fc', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: '#0075de', marginBottom: 8 }}>Trợ lý AI</div>
              <div style={{ fontSize: 10.5, color: '#191919', lineHeight: 1.4 }}>
                Đề xuất tách 2 việc nhỏ cho thẻ TN-21
              </div>
            </div>
          </div>
        </div>
      )
  }
}

export const PromoVideoCard: React.FC<PromoVideoCardProps> = ({
  video,
  onPlay,
  compact = false,
  autoPlayLoop = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const [isHovering, setIsHovering] = useState(false)
  const [isInView, setIsInView] = useState(autoPlayLoop)

  const hasLocalVideo = Boolean(video.videoUrl)

  useEffect(() => {
    if (!hasLocalVideo) return
    const containerEl = containerRef.current
    const videoEl = previewVideoRef.current
    if (!containerEl || !videoEl) return

    if (typeof IntersectionObserver === 'undefined') {
      if (autoPlayLoop) {
        videoEl.muted = true
        const p = videoEl.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        const visible = entry.isIntersecting
        setIsInView(visible)
        if (visible) {
          videoEl.muted = true
          const playPromise = videoEl.play()
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {})
          }
        } else {
          videoEl.pause()
        }
      },
      { threshold: 0.3 },
    )

    observer.observe(containerEl)
    return () => {
      observer.disconnect()
    }
  }, [hasLocalVideo, autoPlayLoop, video.videoUrl])

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={0}
      aria-label={`Xem video: ${video.title}`}
      data-testid={`promo-video-card-${video.id}`}
      className="tn-card-calm tn-card-calm-interactive"
      onClick={() => onPlay(video)}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPlay(video)
        }
      }}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '16 / 9',
        borderRadius: compact ? 10 : 12,
        overflow: 'hidden',
        cursor: 'pointer',
        background: '#ffffff',
        border: '1px solid rgba(0, 0, 0, 0.09)',
      }}
    >
      {/* Live muted video (autoplays silently when scrolled into view), poster image, or miniature UI preview */}
      {hasLocalVideo ? (
        <video
          ref={previewVideoRef}
          src={video.videoUrl}
          poster={video.posterImageUrl}
          autoPlay={autoPlayLoop}
          muted
          loop
          playsInline
          preload="auto"
          data-testid={`promo-video-preview-${video.id}`}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : video.posterImageUrl ? (
        <img
          src={video.posterImageUrl}
          alt={video.title}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div style={{ width: '100%', height: '100%', opacity: 0.92 }}>
          <PromoPosterIllustration variant={video.posterVariant} />
        </div>
      )}

      {/* Subtle bottom vignette + unobtrusive frosted Play trigger */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(25,25,25,0) 72%, rgba(25,25,25,0.12) 100%)',
          display: 'flex',
          alignItems: autoPlayLoop ? 'flex-end' : 'center',
          justifyContent: 'center',
          paddingBottom: autoPlayLoop ? 14 : 0,
          transition: 'background 0.2s ease',
        }}
      >
        {autoPlayLoop ? (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 15px',
              borderRadius: 9999,
              backgroundColor: isHovering
                ? 'rgba(255, 255, 255, 0.94)'
                : 'rgba(255, 255, 255, 0.78)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              boxShadow: 'var(--tn-shadow-card)',
              color: '#191919',
              fontWeight: 600,
              fontSize: 13,
              transform: isHovering ? 'scale(1.03)' : 'scale(1)',
              transition: 'transform 0.18s ease, background-color 0.18s ease',
            }}
          >
            <SoundOutlined style={{ color: '#0075de', fontSize: 14 }} />
            <span>Xem đầy đủ có tiếng</span>
          </div>
        ) : (
          <div
            aria-hidden="true"
            data-testid={`promo-video-play-btn-${video.id}`}
            style={{
              width: compact ? 44 : 54,
              height: compact ? 44 : 54,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: isHovering
                ? 'rgba(25, 25, 25, 0.56)'
                : 'rgba(25, 25, 25, 0.26)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              border: '1px solid rgba(255, 255, 255, 0.5)',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.12)',
              opacity: isHovering ? 0.96 : 0.62,
              transform: isHovering ? 'scale(1.08)' : 'scale(1)',
              transition: 'transform 0.2s ease, opacity 0.2s ease, background-color 0.2s ease',
            }}
          >
            <svg
              width={compact ? 16 : 20}
              height={compact ? 16 : 20}
              viewBox="0 0 24 24"
              fill="#ffffff"
              style={{ marginLeft: 2, display: 'block' }}
            >
              <path d="M8 5.14v14l11-7-11-7z" />
            </svg>
          </div>
        )}
      </div>

      {/* Bottom meta pills */}
      <Flex
        justify="space-between"
        align="center"
        style={{
          position: 'absolute',
          left: 12,
          right: 12,
          bottom: 12,
          pointerEvents: 'none',
        }}
      >
        <Typography.Text
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: '#191919',
            backgroundColor: 'rgba(255, 255, 255, 0.8)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            border: '1px solid rgba(0, 0, 0, 0.08)',
            borderRadius: 6,
            padding: '2px 8px',
          }}
        >
          {hasLocalVideo && isInView ? 'Đang phát (tắt tiếng)' : 'Video giới thiệu'}
        </Typography.Text>

        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            fontFamily: 'var(--tn-font-mono)',
            color: '#ffffff',
            backgroundColor: 'rgba(25, 25, 25, 0.68)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            borderRadius: 6,
            padding: '2px 8px',
          }}
        >
          {video.duration}
        </span>
      </Flex>
    </div>
  )
}
