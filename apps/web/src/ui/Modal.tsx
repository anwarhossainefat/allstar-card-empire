import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  children: ReactNode;
  /** If given, Escape and the backdrop close the modal. */
  onClose?: () => void;
}

/** A centered dialog on a dimmed backdrop. Focus moves into it when it opens. */
export function Modal({ title, children, onClose }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Another dialog is already open (someone is changing their name while a round ends).
    if (document.activeElement?.closest('[role="dialog"]')) return;
    const box = ref.current;
    const first = box?.querySelector<HTMLElement>('button, a, input');
    // On a touch screen, focusing a text box would bring up the keyboard over the dialog.
    const keyboard =
      first?.matches('.text-input') && window.matchMedia('(pointer: coarse)').matches;
    (keyboard ? box : first)?.focus();
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={ref}
        className="modal"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
