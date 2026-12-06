import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, useDragControls } from 'framer-motion';
import { useFx } from '../../fx/fx.js';

const DESKTOP = '(min-width: 768px)';
function useDesktop() {
  const [yes, setYes] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(DESKTOP).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(DESKTOP);
    if (!mq) return undefined;
    const on = () => setYes(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return yes;
}

/**
 * A Radix dialog that is a bottom sheet on phones (swipe down to close, when dismissible) and a
 * centred dialog from 768 px. `dismissible` false: Escape, a tap outside and a swipe do nothing.
 *  title and description are for screen readers if `hideTitle`; the sheet header shows `header`.
 */
export function ResponsiveSheet({ open, onOpenChange, title, description, dismissible = true, light = false, className = '', children }) {
  const desktop = useDesktop();
  const { motionOff } = useFx();
  const drag = useDragControls();
  const block = (e) => {
    if (!dismissible) e.preventDefault();
  };
  const y = desktop ? 12 : 80;
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (dismissible || o) && onOpenChange?.(o)}>
      <Dialog.Portal>
        <Dialog.Overlay className={`rsheet__overlay${light ? ' rsheet__overlay--light' : ''}`} />
        <Dialog.Content
          className={`rsheet ${className}`}
          onEscapeKeyDown={block}
          onPointerDownOutside={block}
          onInteractOutside={block}
          aria-describedby={description ? undefined : undefined}
          asChild
        >
          <motion.div
            initial={motionOff ? false : { opacity: 0, y }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: motionOff ? 0 : 0.28, ease: [0.2, 0.9, 0.3, 1] }}
            drag={!desktop && dismissible && !motionOff ? 'y' : false}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 500) onOpenChange?.(false);
            }}
          >
            {!desktop && dismissible && (
              <span className="rsheet__grip" onPointerDown={(e) => drag.start(e)} aria-hidden="true" />
            )}
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            <Dialog.Description className="sr-only">{description ?? title}</Dialog.Description>
            {children}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export const SheetClose = Dialog.Close;
