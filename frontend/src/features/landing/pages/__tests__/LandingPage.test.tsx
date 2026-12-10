import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LandingPage } from '../LandingPage'
import { PromoVideoModal } from '../../components/PromoVideoModal'
import { HERO_PROMO_VIDEO } from '../../data/promoVideos'
import { useAuth } from '../../../auth/hooks/useAuth'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../../../auth/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}))

describe('LandingPage (Notion Editorial + Video)', () => {
  const mockLoginWithProvider = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isLoading: false,
      isAuthenticated: false,
      checkAuth: vi.fn(),
      loginWithProvider: mockLoginWithProvider,
      logout: vi.fn(),
    })
  })

  it('renders brand header, editorial headline, and hero promo video card', () => {
    render(<LandingPage />)

    expect(screen.getAllByText('TeamNexus').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/Quản lý công việc rõ ràng\./i)).toBeInTheDocument()
    expect(screen.getByText(/AI đồng hành, bạn làm chủ\./i)).toBeInTheDocument()
    expect(screen.getByTestId('promo-video-card-overview-tour')).toBeInTheDocument()
  })

  it('triggers loginWithProvider when clicking GitHub and Google CTA buttons', () => {
    render(<LandingPage />)

    const githubBtns = screen.getAllByRole('button', { name: /GitHub/i })
    expect(githubBtns.length).toBeGreaterThan(0)
    fireEvent.click(githubBtns[0])
    expect(mockLoginWithProvider).toHaveBeenCalledWith('github')

    const googleBtns = screen.getAllByRole('button', { name: /Google/i })
    expect(googleBtns.length).toBeGreaterThan(0)
    fireEvent.click(googleBtns[0])
    expect(mockLoginWithProvider).toHaveBeenCalledWith('google')
  })

  it('navigates to /login when clicking Header Login button', () => {
    render(<LandingPage />)

    const loginBtn = screen.getByRole('button', { name: /^Đăng nhập$/i })
    fireEvent.click(loginBtn)
    expect(mockNavigate).toHaveBeenCalledWith('/login')
  })

  it('opens PromoVideoModal with native unmuted video when clicking Hero promo video card', () => {
    render(<LandingPage />)

    const heroPreview = screen.getByTestId('promo-video-preview-overview-tour') as HTMLVideoElement
    expect(heroPreview).toBeInTheDocument()
    expect(heroPreview.getAttribute('src')).toBe('/videos/overview-tour.mp4')
    expect(heroPreview.muted).toBe(true)

    fireEvent.click(screen.getByTestId('promo-video-card-overview-tour'))

    expect(screen.getByTestId('promo-video-modal')).toBeInTheDocument()
    expect(screen.getByText(/Toàn cảnh TeamNexus/i)).toBeInTheDocument()
    const modalVideo = screen.getByTestId('promo-video-element') as HTMLVideoElement
    expect(modalVideo).toBeInTheDocument()
    expect(modalVideo.getAttribute('src')).toBe('/videos/overview-tour.mp4')
    expect(modalVideo.muted).toBe(false)
  })

  it('closes PromoVideoModal when clicking close button', async () => {
    render(<LandingPage />)

    fireEvent.click(screen.getByTestId('promo-video-card-overview-tour'))
    expect(screen.getByTestId('promo-video-modal')).toBeInTheDocument()

    const closeBtn = screen.getByRole('button', { name: /Close/i })
    fireEvent.click(closeBtn)
    await waitFor(() => {
      expect(screen.queryByTestId('promo-video-modal')).not.toBeInTheDocument()
    })
  })

  it('renders all 5 alternating feature story chapters in plain Vietnamese', () => {
    render(<LandingPage />)

    expect(screen.getAllByText('Bảng Kanban thời gian thực & Chế độ xem Lịch').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Trợ lý AI lập kế hoạch & phân loại tự động').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Kiểm duyệt minh bạch & Hoàn tác 1 chạm').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Kho tri thức nhóm & Kết nối GitHub, Slack, Discord').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Điểm Sức khỏe Dự án, Biểu đồ Vận tốc & Xuất PDF/Excel').length).toBeGreaterThanOrEqual(1)
  })

  it('opens feature-specific video modal with native unmuted video when clicking a feature video card', () => {
    render(<LandingPage />)

    const cards = screen.getAllByTestId('promo-video-card-kanban-realtime')
    fireEvent.click(cards[0])

    expect(screen.getByTestId('promo-video-modal')).toBeInTheDocument()
    expect(screen.getByText(/01 · Kanban & Lịch biểu · 00:18/i)).toBeInTheDocument()
    const modalVideo = screen.getByTestId('promo-video-element') as HTMLVideoElement
    expect(modalVideo).toBeInTheDocument()
    expect(modalVideo.getAttribute('src')).toBe('/videos/kanban-realtime.mp4')
    expect(modalVideo.muted).toBe(false)
  })

  it('renders fallback placeholder in PromoVideoModal when no videoUrl or youtubeEmbedUrl is set', () => {
    render(
      <PromoVideoModal
        video={{ ...HERO_PROMO_VIDEO, videoUrl: undefined, youtubeEmbedUrl: undefined }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText(/Khung phát video đã sẵn sàng/i)).toBeInTheDocument()
  })

  it('autoplays feature video muted on scroll into view and pauses when scrolled out', () => {
    const callbacks: IntersectionObserverCallback[] = []
    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        callbacks.push(cb)
      }
      observe = vi.fn()
      disconnect = vi.fn()
      unobserve = vi.fn()
    }
    const origIO = window.IntersectionObserver
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: MockIntersectionObserver,
    })

    try {
      render(<LandingPage />)

      expect(screen.getAllByTestId('promo-video-play-btn-kanban-realtime').length).toBeGreaterThanOrEqual(1)
      expect(callbacks.length).toBeGreaterThan(0)

      // Trigger scroll into view on the first feature card observer
      callbacks[1](
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
      expect(playSpy).toHaveBeenCalled()

      // Trigger scroll out of view
      callbacks[1](
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
      expect(pauseSpy).toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        writable: true,
        value: origIO,
      })
      playSpy.mockRestore()
      pauseSpy.mockRestore()
    }
  })

  it('filters the Promo Video Library via category Segmented control', () => {
    render(<LandingPage />)

    const filterGroup = screen.getByTestId('landing-video-filter')
    expect(filterGroup).toBeInTheDocument()

    // Filter to Tích hợp -> only 1 video card in gallery (+1 in feature chapters = 2)
    fireEvent.click(screen.getByText('Tích hợp'))
    expect(screen.getAllByTestId('promo-video-card-knowledge-integrations').length).toBe(2)
    expect(screen.getAllByTestId('promo-video-card-kanban-realtime').length).toBe(1)

    // Back to Tất cả -> 2 cards for kanban-realtime (1 chapter + 1 gallery)
    fireEvent.click(screen.getByText('Tất cả'))
    expect(screen.getAllByTestId('promo-video-card-kanban-realtime').length).toBe(2)
  })

  it('renders native video element in PromoVideoModal when videoUrl is set', () => {
    render(
      <PromoVideoModal
        video={{ ...HERO_PROMO_VIDEO, videoUrl: '/videos/demo.mp4' }}
        onClose={vi.fn()}
      />
    )

    const videoEl = screen.getByTestId('promo-video-element') as HTMLVideoElement
    expect(videoEl).toBeInTheDocument()
    expect(videoEl.getAttribute('src')).toBe('/videos/demo.mp4')
  })

  it('renders iframe in PromoVideoModal when safe youtubeEmbedUrl is set', () => {
    render(
      <PromoVideoModal
        video={{
          ...HERO_PROMO_VIDEO,
          videoUrl: undefined,
          youtubeEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        }}
        onClose={vi.fn()}
      />
    )

    const iframeEl = screen.getByTestId('promo-video-iframe') as HTMLIFrameElement
    expect(iframeEl).toBeInTheDocument()
    expect(iframeEl.getAttribute('src')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ')
  })

  it('renders 3-step getting started section, bottom CTA, and footer copyright', () => {
    render(<LandingPage />)

    expect(screen.getByText('Bắt đầu cùng đội ngũ trong 2 phút')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 01')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 02')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 03')).toBeInTheDocument()
    expect(
      screen.getByText(/Sẵn sàng sắp xếp công việc gọn gàng hơn cùng TeamNexus\?/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/© 2026 TeamNexus\. All rights reserved\./i)).toBeInTheDocument()
  })
})
