import { useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { IconInfo } from './icons.jsx';

/**
 * An info icon with the longer detail behind it (a Radix tooltip). Opens on hover or focus, and on
 * a tap (touch screens have no hover); Escape closes it.
 */
export function InfoTip({ text, label = 'More detail' }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger asChild>
        <button type="button" className="info__btn" aria-label={label} onClick={() => setOpen((o) => !o)}>
          <IconInfo size={16} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip tip--info" side="bottom" sideOffset={6} collisionPadding={8}>
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
