import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConfirmModal({
  isOpen,
  title = 'Xác nhận thao tác',
  message,
  confirmText = 'Xác nhận',
  cancelText = 'Hủy bỏ',
  confirmVariant = 'primary', // 'primary' | 'success' | 'danger' | 'warning'
  onConfirm,
  onCancel,
  busy = false,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
      );
      if (!focusable.length) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [isOpen, onCancel, busy]);

  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (confirmVariant) {
      case 'danger':
        return {
          icon: '⚠️',
          iconBg: '#fee2e2',
          iconColor: '#dc2626',
          btnBg: '#dc2626',
          btnHover: '#b91c1c',
        };
      case 'success':
        return {
          icon: '✓',
          iconBg: '#dcfce7',
          iconColor: '#16a34a',
          btnBg: '#16a34a',
          btnHover: '#15803d',
        };
      case 'warning':
        return {
          icon: '!',
          iconBg: '#fef3c7',
          iconColor: '#d97706',
          btnBg: '#d97706',
          btnHover: '#b45309',
        };
      default:
        return {
          icon: '?',
          iconBg: '#e0f2fe',
          iconColor: '#0284c7',
          btnBg: '#0284c7',
          btnHover: '#0369a1',
        };
    }
  };

  const v = getVariantStyles();

  return (
    <AnimatePresence>
      <div
        className="modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) onCancel();
        }}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '16px',
        }}
      >
        <motion.div
          animate={{ opacity: 1, scale: 1, y: 0 }}
          aria-labelledby="confirm-modal-title"
          aria-modal="true"
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          ref={dialogRef}
          role="dialog"
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            maxWidth: '480px',
            width: '100%',
            overflow: 'hidden',
            outline: 'none',
          }}
          tabIndex={-1}
          transition={{ duration: 0.2 }}
        >
          <div style={{ padding: '24px' }}>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: v.iconBg,
                  color: v.iconColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {v.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3
                  id="confirm-modal-title"
                  style={{
                    margin: '0 0 8px 0',
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    color: '#0f172a',
                    lineHeight: 1.3,
                  }}
                >
                  {title}
                </h3>
                <div
                  style={{
                    fontSize: '0.9rem',
                    color: '#475569',
                    lineHeight: 1.5,
                  }}
                >
                  {message}
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '16px 24px',
              background: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '12px',
            }}
          >
            <button
              disabled={busy}
              onClick={onCancel}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: busy ? 'not-allowed' : 'pointer',
                transition: 'all 0.15s ease',
              }}
              type="button"
            >
              {cancelText}
            </button>
            <button
              disabled={busy}
              onClick={onConfirm}
              style={{
                padding: '9px 20px',
                borderRadius: '8px',
                border: 'none',
                background: v.btnBg,
                color: '#ffffff',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: busy ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
                transition: 'all 0.15s ease',
              }}
              type="button"
            >
              {busy ? 'Đang xử lý...' : confirmText}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default ConfirmModal;
