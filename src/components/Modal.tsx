import { useCallback, useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  /** id elemen judul, dipakai untuk aria-labelledby */
  titleId: string;
  onClose: () => void;
  children: ReactNode;
  /** kelas lebar/panel tambahan (default max-w-md) */
  panelClassName?: string;
  /** klik backdrop menutup modal (default true) */
  closeOnBackdrop?: boolean;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal aksesibel reusable:
 * - memindahkan fokus ke dalam panel saat dibuka
 * - menjebak fokus (Tab / Shift+Tab) di dalam panel
 * - menutup dengan tombol Escape
 * - mengembalikan fokus ke elemen pemicu saat ditutup
 */
export function Modal({
  titleId,
  onClose,
  children,
  panelClassName = 'max-w-md',
  closeOnBackdrop = true,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  const getFocusable = useCallback(() => {
    const root = panelRef.current;
    if (!root) return [] as HTMLElement[];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }, []);

  useEffect(() => {
    previousActiveElement.current = document.activeElement as HTMLElement | null;
    // Fokuskan elemen interaktif pertama di dalam panel setelah render.
    const id = window.setTimeout(() => {
      const focusables = getFocusable();
      (focusables[0] ?? panelRef.current)?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = getFocusable();
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    // Cegah scroll latar belakang selama modal terbuka.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.clearTimeout(id);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousActiveElement.current?.focus?.();
    };
  }, [getFocusable, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-white border border-slate-200 rounded-xl w-full focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
