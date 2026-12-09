import React from 'react'
import { CheckCircleFilled } from '@ant-design/icons'
import { Flex, Modal, Typography } from 'antd'
import { isSafeHref } from '../../board/utils/markdown'
import type { PromoVideoItem } from '../data/promoVideos'
import { PromoPosterIllustration } from './PromoVideoCard'

interface PromoVideoModalProps {
  video: PromoVideoItem | null
  onClose: () => void
}

export const PromoVideoModal: React.FC<PromoVideoModalProps> = ({ video, onClose }) => {
  if (!video) {
    return null
  }

  const safeYoutubeUrl =
    video.youtubeEmbedUrl && isSafeHref(video.youtubeEmbedUrl) ? video.youtubeEmbedUrl : null

  return (
    <Modal
      open
      onCancel={onClose}
      footer={null}
      width={840}
      centered
      destroyOnHidden
      title={
        <div>
          <Typography.Text style={{ fontSize: 11.5, color: '#0075de', fontWeight: 600, display: 'block' }}>
            {video.eyebrow} · {video.duration}
          </Typography.Text>
          <Typography.Title level={4} style={{ margin: 0, color: '#191919', fontWeight: 700 }}>
            {video.title}
          </Typography.Title>
        </div>
      }
    >
      <div data-testid="promo-video-modal">
          <div
            style={{
              width: '100%',
              aspectRatio: '16 / 9',
              borderRadius: 10,
              overflow: 'hidden',
              border: '1px solid rgba(0, 0, 0, 0.09)',
              backgroundColor: '#f6f5f4',
              marginBottom: 16,
            }}
          >
            {video.videoUrl ? (
              <video
                src={video.videoUrl}
                poster={video.posterImageUrl}
                controls
                autoPlay
                playsInline
                data-testid="promo-video-element"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : safeYoutubeUrl ? (
              <iframe
                src={safeYoutubeUrl}
                title={video.title}
                data-testid="promo-video-iframe"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ flex: 1, minHeight: 0 }}>
                  <PromoPosterIllustration variant={video.posterVariant} />
                </div>
                <div
                  style={{
                    padding: '10px 16px',
                    backgroundColor: '#ffffff',
                    borderTop: '1px solid rgba(0, 0, 0, 0.08)',
                    fontSize: 12.5,
                    color: '#615d59',
                  }}
                >
                  Khung phát video đã sẵn sàng — chỉ cần gắn đường dẫn file <code>.mp4</code> hoặc link YouTube vào{' '}
                  <code>promoVideos.ts</code> để phát trực tiếp.
                </div>
              </div>
            )}
          </div>

          <Typography.Paragraph style={{ color: '#615d59', fontSize: 14, marginBottom: 12 }}>
            {video.description}
          </Typography.Paragraph>

          <Flex vertical gap={6}>
            {video.highlights.map((item) => (
              <Flex key={item} align="center" gap={8}>
                <CheckCircleFilled style={{ color: '#1aae39', fontSize: 13, flexShrink: 0 }} />
                <Typography.Text style={{ color: '#191919', fontSize: 13.5 }}>{item}</Typography.Text>
              </Flex>
            ))}
          </Flex>
        </div>
    </Modal>
  )
}
