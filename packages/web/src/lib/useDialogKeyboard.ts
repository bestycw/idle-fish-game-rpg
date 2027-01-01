import { useEffect, useRef } from 'react';

const dialogStack: symbol[] = [];

/** 弹窗键盘约束：Esc 关闭、Tab 留在最上层弹窗、关闭后归还焦点。 */
export function useDialogKeyboard(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const token = Symbol('dialog');
    dialogStack.push(token);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const topDialog = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'))
        .filter((element) => element.getClientRects().length > 0)
        .at(-1);
    const focusable = (dialog: HTMLElement) =>
      Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
      )).filter((element) => element.getClientRects().length > 0);
    const frame = requestAnimationFrame(() => {
      if (dialogStack.at(-1) !== token) return;
      const dialog = topDialog();
      if (!dialog) return;
      if (dialog.hasAttribute('tabindex')) {
        dialog.focus({ preventScroll: true });
      } else {
        focusable(dialog)[0]?.focus({ preventScroll: true });
      }
    });
    const onKey = (event: KeyboardEvent) => {
      if (dialogStack.at(-1) !== token) return;
      const dialog = topDialog();
      if (!dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const elements = focusable(dialog);
      const first = elements[0];
      const last = elements.at(-1);
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      const index = dialogStack.indexOf(token);
      if (index !== -1) dialogStack.splice(index, 1);
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
}
