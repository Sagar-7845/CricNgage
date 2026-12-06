import * as RadixSwitch from '@radix-ui/react-switch';

/** A labelled Radix switch. `hideLabel` keeps the label for screen readers only. */
export function Switch({ checked, onCheckedChange, label, id, hideLabel = false }) {
  return (
    <span className="switch">
      <RadixSwitch.Root id={id} className="switch__track" checked={checked} onCheckedChange={onCheckedChange}>
        <RadixSwitch.Thumb className="switch__thumb" />
      </RadixSwitch.Root>
      <label className={hideLabel ? 'sr-only' : 'switch__label'} htmlFor={id}>{label}</label>
    </span>
  );
}
