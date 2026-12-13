import React, { useEffect } from 'react'

export interface AiPopupShellProps {
  onClose: () => void
  children: React.ReactNode
}

/**
 * Windows 11-inspired bottom-up rise modal shell with Light-Violet Glass translucency.
 * Hosts `UnifiedAgentChatPanel` in `popup` variant.
 */
export const AiPopupShell: React.FC<AiPopupShellProps> = ({ onClose, children }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <>
      <div
        data-testid="ai-popup-backdrop"
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 990,
          background: 'rgba(15, 23, 42, 0.14)',
          backdropFilter: 'blur(2px)',
          WebkitBackdropFilter: 'blur(2px)',
        }}
      />

      <div
        role="dialog"
        aria-label="Trợ lý AI TeamNexus"
        data-testid="ai-popup-shell"
        style={{
          position: 'fixed',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1000,
          width: 'min(760px, calc(100vw - 32px))',
          height: 'min(78vh, 680px)',
          borderRadius: 18,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--tn-violet-glass-popup-bg)',
          backdropFilter: 'blur(24px) saturate(165%)',
          WebkitBackdropFilter: 'blur(24px) saturate(165%)',
          border: '1px solid rgba(139, 92, 246, 0.34)',
          boxShadow: 'var(--tn-violet-popup-shadow)',
          animation: 'tnAiPopupRise 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {children}
      </div>
    </>
  )
}
