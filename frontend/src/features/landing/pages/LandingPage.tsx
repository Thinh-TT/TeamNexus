import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCircleFilled,
  PlayCircleOutlined,
} from '@ant-design/icons'
import {
  Button,
  Col,
  Flex,
  Layout,
  Row,
  Segmented,
  Space,
  Typography,
} from 'antd'
import { useAuth } from '../../auth/hooks/useAuth'
import { NexusLogo } from '../../../shared/components/NexusLogo'
import {
  FEATURE_PROMO_VIDEOS,
  HERO_PROMO_VIDEO,
  type PromoVideoCategory,
  type PromoVideoItem,
} from '../data/promoVideos'
import { PromoVideoCard } from '../components/PromoVideoCard'
import { PromoVideoModal } from '../components/PromoVideoModal'

const { Header, Content, Footer } = Layout
const { Title, Paragraph, Text } = Typography

export const GoogleIcon: React.FC = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" style={{ marginRight: 8, flexShrink: 0 }}>
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.29v3.15C3.26 21.3 7.35 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.29C.47 8.21 0 10.05 0 12s.47 3.79 1.29 5.42l3.99-3.15z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.7 1.29 6.58l3.99 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
    />
  </svg>
)

export const GitHubIcon: React.FC = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: 8, flexShrink: 0 }}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
)

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Đăng nhập & tạo Không gian làm việc',
    description: 'Bắt đầu chỉ với tài khoản GitHub hoặc Google trong vài giây, mời đồng đội tham gia qua email.',
  },
  {
    step: '02',
    title: 'Tổ chức bảng công việc cùng Trợ lý AI',
    description: 'Tạo bảng Kanban thủ công hoặc nhập mô tả dự án để AI dựng sẵn cột trạng thái và việc cần làm.',
  },
  {
    step: '03',
    title: 'Theo dõi tiến độ & hoàn tác an toàn',
    description: 'Mọi thay đổi đồng bộ tức thời, mọi đề xuất của AI đều chờ bạn phê duyệt và hoàn tác 1 chạm.',
  },
]

export const LandingPage: React.FC = () => {
  const { loginWithProvider } = useAuth()
  const navigate = useNavigate()

  const [activeVideo, setActiveVideo] = useState<PromoVideoItem | null>(null)
  const [videoCategory, setVideoCategory] = useState<PromoVideoCategory>('all')

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  const filteredVideos =
    videoCategory === 'all'
      ? FEATURE_PROMO_VIDEOS
      : FEATURE_PROMO_VIDEOS.filter((v) => v.category === videoCategory)

  return (
    <Layout
      style={{
        minHeight: '100vh',
        background: '#ffffff',
        color: '#191919',
        overflowX: 'hidden',
        fontFamily: 'var(--tn-font-sans)',
      }}
    >
      {/* 1. Sticky Calm Navbar */}
      <Header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          background: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
          padding: '0 28px',
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Flex align="center" gap={10} style={{ cursor: 'pointer' }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <NexusLogo size={28} />
          <Title
            level={4}
            style={{
              margin: 0,
              color: '#191919',
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            TeamNexus
          </Title>
        </Flex>

        <Space size={8} className="landing-nav-links">
          <Button
            type="text"
            onClick={() => scrollToSection('features-section')}
            style={{ color: '#615d59', fontWeight: 500 }}
          >
            Tính năng
          </Button>
          <Button
            type="text"
            onClick={() => scrollToSection('videos-section')}
            style={{ color: '#615d59', fontWeight: 500 }}
          >
            Video giới thiệu
          </Button>
          <Button
            type="text"
            onClick={() => scrollToSection('how-it-works-section')}
            style={{ color: '#615d59', fontWeight: 500 }}
          >
            Cách bắt đầu
          </Button>
        </Space>

        <Flex align="center">
          <Button
            type="primary"
            onClick={() => navigate('/login')}
            style={{
              backgroundColor: '#0075de',
              borderColor: '#0075de',
              borderRadius: 6,
              fontWeight: 600,
              height: 36,
              padding: '0 18px',
            }}
          >
            Đăng nhập
          </Button>
        </Flex>
      </Header>

      <Content>
        {/* 2. Hero Editorial + Featured Video */}
        <section style={{ backgroundColor: '#ffffff', padding: '64px 24px 64px' }}>
          <div style={{ maxWidth: 960, margin: '0 auto', textAlign: 'center' }}>
            <Title
              level={1}
              style={{
                color: '#191919',
                fontSize: 'clamp(32px, 4.8vw, 48px)',
                fontWeight: 700,
                lineHeight: 1.12,
                letterSpacing: '-0.03em',
                margin: '0 auto 16px',
                maxWidth: 760,
              }}
            >
              Quản lý công việc rõ ràng.
              <br />
              AI đồng hành, bạn làm chủ.
            </Title>

            <Paragraph
              style={{
                color: '#615d59',
                fontSize: 17,
                lineHeight: 1.6,
                maxWidth: 640,
                margin: '0 auto 28px',
              }}
            >
              Tổ chức dự án trực quan bằng bảng Kanban thời gian thực, nhờ AI lập kế hoạch và tóm tắt công việc, cùng cơ chế phê duyệt minh bạch có thể hoàn tác bất cứ lúc nào.
            </Paragraph>

            <Flex justify="center" align="center" gap={10} wrap="wrap" style={{ marginBottom: 40 }}>
              <Button
                type="primary"
                size="large"
                icon={<GitHubIcon />}
                onClick={() => loginWithProvider('github')}
                style={{
                  backgroundColor: '#0075de',
                  borderColor: '#0075de',
                  borderRadius: 6,
                  fontWeight: 600,
                  height: 44,
                  padding: '0 22px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Bắt đầu miễn phí với GitHub
              </Button>
              <Button
                size="large"
                icon={<GoogleIcon />}
                onClick={() => loginWithProvider('google')}
                style={{
                  backgroundColor: '#ffffff',
                  borderColor: 'rgba(0, 0, 0, 0.14)',
                  color: '#191919',
                  borderRadius: 6,
                  fontWeight: 500,
                  height: 44,
                  padding: '0 20px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Tiếp tục với Google
              </Button>
              <Button
                type="text"
                size="large"
                icon={<PlayCircleOutlined />}
                onClick={() => setActiveVideo(HERO_PROMO_VIDEO)}
                style={{ color: '#0075de', fontWeight: 500, height: 44 }}
              >
                Xem video giới thiệu ({HERO_PROMO_VIDEO.duration})
              </Button>
            </Flex>

            <div style={{ maxWidth: 880, margin: '0 auto', textAlign: 'left' }}>
              <PromoVideoCard video={HERO_PROMO_VIDEO} onPlay={setActiveVideo} autoPlayLoop />
            </div>
          </div>
        </section>

        {/* 3. Alternating Editorial Feature Chapters + Promo Video Cards */}
        <section id="features-section">
          {FEATURE_PROMO_VIDEOS.map((chapter, idx) => {
            const isWarmBg = idx % 2 === 0
            const textFirst = idx % 2 === 0

            return (
              <div
                key={chapter.id}
                style={{
                  backgroundColor: isWarmBg ? '#f6f5f4' : '#ffffff',
                  padding: '72px 24px',
                  borderTop: '1px solid rgba(0, 0, 0, 0.05)',
                }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <Row gutter={[44, 28]} align="middle">
                    <Col xs={24} lg={11} order={textFirst ? 1 : 2}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#0075de',
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                          display: 'block',
                          marginBottom: 8,
                        }}
                      >
                        {chapter.eyebrow}
                      </Text>

                      <Title
                        level={2}
                        style={{
                          color: '#191919',
                          fontSize: 28,
                          fontWeight: 700,
                          lineHeight: 1.24,
                          letterSpacing: '-0.02em',
                          margin: '0 0 12px',
                        }}
                      >
                        {chapter.title}
                      </Title>

                      <Paragraph style={{ color: '#615d59', fontSize: 15, lineHeight: 1.65, marginBottom: 18 }}>
                        {chapter.description}
                      </Paragraph>

                      <Flex vertical gap={8} style={{ marginBottom: 20 }}>
                        {chapter.highlights.map((bullet) => (
                          <Flex key={bullet} align="flex-start" gap={8}>
                            <CheckCircleFilled style={{ color: '#1aae39', fontSize: 14, marginTop: 4, flexShrink: 0 }} />
                            <Text style={{ color: '#191919', fontSize: 14, lineHeight: 1.5 }}>{bullet}</Text>
                          </Flex>
                        ))}
                      </Flex>

                      <Button
                        icon={<PlayCircleOutlined />}
                        onClick={() => setActiveVideo(chapter)}
                        style={{
                          borderRadius: 6,
                          fontWeight: 500,
                          borderColor: 'rgba(0, 0, 0, 0.14)',
                          color: '#191919',
                        }}
                      >
                        Xem video minh họa ({chapter.duration})
                      </Button>
                    </Col>

                    <Col xs={24} lg={13} order={textFirst ? 2 : 1}>
                      <PromoVideoCard video={chapter} onPlay={setActiveVideo} />
                    </Col>
                  </Row>
                </div>
              </div>
            )
          })}
        </section>

        {/* 4. Promo Video Gallery */}
        <section
          id="videos-section"
          style={{
            backgroundColor: '#f6f5f4',
            padding: '72px 24px',
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
          }}
        >
          <div style={{ maxWidth: 1080, margin: '0 auto' }}>
            <Flex justify="space-between" align="flex-end" wrap="wrap" gap={16} style={{ marginBottom: 28 }}>
              <div>
                <Title level={2} style={{ margin: 0, color: '#191919', fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
                  Thư viện Video Quảng bá Chức năng
                </Title>
                <Text style={{ color: '#615d59', fontSize: 15, display: 'block', marginTop: 4 }}>
                  Khám phá nhanh từng tính năng nổi bật qua các video ngắn dưới 1 phút.
                </Text>
              </div>

              <Segmented
                value={videoCategory}
                onChange={(val) => setVideoCategory(val as PromoVideoCategory)}
                data-testid="landing-video-filter"
                options={[
                  { label: 'Tất cả', value: 'all' },
                  { label: 'Làm việc nhóm', value: 'workflow' },
                  { label: 'Trợ lý AI', value: 'ai' },
                  { label: 'Tích hợp', value: 'integrations' },
                ]}
              />
            </Flex>

            <Row gutter={[20, 20]}>
              {filteredVideos.map((video) => (
                <Col xs={24} md={12} key={video.id}>
                  <div
                    className="tn-card-calm tn-card-calm-interactive"
                    style={{ padding: 14, height: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}
                  >
                    <PromoVideoCard video={video} onPlay={setActiveVideo} compact />
                    <div style={{ padding: '2px 4px' }}>
                      <Text style={{ fontSize: 11.5, color: '#0075de', fontWeight: 600, display: 'block' }}>
                        {video.eyebrow}
                      </Text>
                      <Title level={4} style={{ margin: '2px 0 4px', color: '#191919', fontSize: 16, fontWeight: 700 }}>
                        {video.title}
                      </Title>
                      <Text style={{ fontSize: 13.5, color: '#615d59', lineHeight: 1.5 }}>
                        {video.description}
                      </Text>
                    </div>
                  </div>
                </Col>
              ))}
            </Row>
          </div>
        </section>

        {/* 5. How It Works (3 Simple Steps) */}
        <section
          id="how-it-works-section"
          style={{
            backgroundColor: '#ffffff',
            padding: '72px 24px',
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
          }}
        >
          <div style={{ maxWidth: 1080, margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: 36 }}>
              <Title level={2} style={{ margin: '0 0 8px', color: '#191919', fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
                Bắt đầu cùng đội ngũ trong 2 phút
              </Title>
              <Text style={{ color: '#615d59', fontSize: 15 }}>
                Không cần cài đặt phức tạp, sử dụng trực tiếp trên trình duyệt.
              </Text>
            </div>

            <Row gutter={[20, 20]}>
              {HOW_IT_WORKS_STEPS.map((item) => (
                <Col xs={24} md={8} key={item.step}>
                  <div
                    className="tn-card-calm"
                    style={{ padding: '22px 20px', height: '100%', backgroundColor: '#f6f5f4' }}
                  >
                    <span
                      style={{
                        fontFamily: 'var(--tn-font-mono)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#0075de',
                        display: 'block',
                        marginBottom: 8,
                      }}
                    >
                      BƯỚC {item.step}
                    </span>
                    <Title level={4} style={{ margin: '0 0 8px', color: '#191919', fontSize: 16, fontWeight: 700 }}>
                      {item.title}
                    </Title>
                    <Text style={{ color: '#615d59', fontSize: 13.5, lineHeight: 1.55 }}>
                      {item.description}
                    </Text>
                  </div>
                </Col>
              ))}
            </Row>
          </div>
        </section>

        {/* 6. Bottom Conversion CTA */}
        <section
          style={{
            backgroundColor: '#f6f5f4',
            padding: '64px 24px',
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
            textAlign: 'center',
          }}
        >
          <div style={{ maxWidth: 680, margin: '0 auto' }}>
            <Title level={2} style={{ margin: '0 0 12px', color: '#191919', fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Sẵn sàng sắp xếp công việc gọn gàng hơn cùng TeamNexus?
            </Title>
            <Paragraph style={{ color: '#615d59', fontSize: 15.5, marginBottom: 24 }}>
              Đăng nhập bằng GitHub hoặc Google để tạo không gian làm việc đầu tiên cho nhóm của bạn.
            </Paragraph>
            <Flex justify="center" gap={12} wrap="wrap">
              <Button
                type="primary"
                size="large"
                icon={<GitHubIcon />}
                onClick={() => loginWithProvider('github')}
                style={{
                  backgroundColor: '#0075de',
                  borderColor: '#0075de',
                  borderRadius: 6,
                  fontWeight: 600,
                  height: 42,
                  padding: '0 22px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Đăng nhập với GitHub
              </Button>
              <Button
                size="large"
                icon={<GoogleIcon />}
                onClick={() => loginWithProvider('google')}
                style={{
                  backgroundColor: '#ffffff',
                  borderColor: 'rgba(0, 0, 0, 0.14)',
                  color: '#191919',
                  borderRadius: 6,
                  fontWeight: 500,
                  height: 42,
                  padding: '0 20px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Đăng nhập với Google
              </Button>
            </Flex>
          </div>
        </section>
      </Content>

      {/* 7. Minimal Footer */}
      <Footer
        style={{
          backgroundColor: '#ffffff',
          borderTop: '1px solid rgba(0, 0, 0, 0.08)',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <Flex justify="space-between" align="center" wrap="wrap" gap={12} style={{ maxWidth: 1080, margin: '0 auto' }}>
          <Flex align="center" gap={8}>
            <NexusLogo size={20} />
            <Text strong style={{ color: '#191919', fontSize: 13.5 }}>TeamNexus</Text>
          </Flex>
          <Text style={{ color: '#9b9a97', fontSize: 12.5 }}>
            © 2026 TeamNexus. All rights reserved.
          </Text>
        </Flex>
      </Footer>

      <PromoVideoModal video={activeVideo} onClose={() => setActiveVideo(null)} />
    </Layout>
  )
}
