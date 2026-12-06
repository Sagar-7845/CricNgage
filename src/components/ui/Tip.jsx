import * as Tooltip from '@radix-ui/react-tooltip';

/** Wrap the app once so tooltips share their open delay. */
export const TipProvider = ({ children }) => <Tooltip.Provider delayDuration={250} skipDelayDuration={300}>{children}</Tooltip.Provider>;

/** A Radix tooltip around one focusable child. */
export function Tip({ content, children, side = 'bottom' }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>
          {content}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
