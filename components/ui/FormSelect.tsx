"use client";

import { Children, isValidElement, useId, useLayoutEffect, useRef, useState, type ReactNode, type SelectHTMLAttributes } from "react";
import Select, { type SelectOption } from "./Select";

// Compatibility adapter for existing JSX option lists, native change handlers
// and HTML forms. Only Select provides the interactive UI; the visually hidden
// native field preserves form submission, reset, disabled and required semantics.
type Props = Pick<SelectHTMLAttributes<HTMLSelectElement>, "id" | "name" | "value" | "defaultValue" | "onChange" | "disabled" | "required" | "className" | "aria-label"> & { children?: ReactNode };
type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode };
function optionText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(optionText).join("");
  return isValidElement<{ children?: ReactNode }>(node) ? optionText(node.props.children) : "";
}
export function readSelectOptions(children: ReactNode): SelectOption[] {
  const result: SelectOption[] = [];
  Children.forEach(children, child => {
    if (!isValidElement<OptionProps>(child)) return;
    if (child.type === "option") {
      const label = optionText(child.props.children).trim();
      result.push({ value: String(child.props.value ?? label), label, disabled: child.props.disabled });
    } else if (child.props.children) result.push(...readSelectOptions(child.props.children));
  });
  return result;
}
function initialValue(options: SelectOption[], value: Props["value"]) {
  const wanted = value == null ? undefined : String(value);
  return options.find(option => option.value === wanted)?.value ?? options.find(option => !option.disabled)?.value ?? "";
}

export default function FormSelect({ id, name, value, defaultValue, onChange, disabled, required, className = "", children, "aria-label": explicitLabel }: Props) {
  const generated = useId();
  const nativeId = `${generated}-field`;
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const options = readSelectOptions(children);
  const [current, setCurrent] = useState(() => initialValue(options, value ?? defaultValue));
  const [label, setLabel] = useState(explicitLabel ?? name ?? "Select option");
  const [invalid, setInvalid] = useState(false);
  const controlled = useRef(value);

  // Read the browser's actual value (including its fallback for unavailable
  // options). This also keeps dynamically replaced option lists in sync.
  // Read browser form values and surrounding label text after every commit.
  // This intentionally includes label/option DOM changes outside this component.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    controlled.current = value;
    const field = selectRef.current;
    if (!field) return;
    setCurrent(field.value);
    if (field.validity.valid && invalid) setInvalid(false);
    if (explicitLabel) { setLabel(explicitLabel); return; }
    const trigger = triggerRef.current;
    const labels = trigger?.labels;
    const text = Array.from(labels ?? []).map(node => {
      const copy = node.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[data-form-select]").forEach(el => el.remove());
      return copy.textContent?.trim() ?? "";
    }).filter(Boolean).join(" ");
    setLabel(text || name || "Select option");
  });
  useLayoutEffect(() => {
    const form = selectRef.current?.form;
    if (!form) return;
    let frame = 0;
    const reset = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const field = selectRef.current;
      if (field) {
        if (controlled.current !== undefined && Array.from(field.options).some(option => option.value === String(controlled.current))) field.value = String(controlled.current);
        setCurrent(field.value);
      }
      setInvalid(false);
    }); };
    form.addEventListener("reset", reset);
    return () => { form.removeEventListener("reset", reset); cancelAnimationFrame(frame); };
  }, []);

  function change(next: string) {
    const field = selectRef.current;
    if (!field || disabled || field.matches(":disabled") || !options.some(o => o.value === next && !o.disabled)) return;
    field.value = next;
    // React's native select change event is the existing public interface.
    // Do not construct a fake event or call the consumer twice.
    field.dispatchEvent(new Event("change", { bubbles: true }));
    setCurrent(field.value);
    setInvalid(!field.validity.valid);
  }
  const displayValue = value === undefined ? current : initialValue(options, value);
  // Retain the former field’s external sizing in flex/grid layouts.
  const layoutClasses = className.split(/\s+/).filter(token => /(?:^|:)(?:!?w-|min-w-|max-w-|flex-|shrink-|grow-|m[trblxy]?-|self-)/.test(token)).join(" ");
  const triggerClasses = className.split(/\s+/).filter(token => !layoutClasses.split(" ").includes(token)).join(" ");
  return <span data-form-select className={`relative block min-w-0 ${layoutClasses || ""}`}>
    <Select id={id} ariaLabel={label} value={displayValue} options={options} onChange={change} disabled={disabled} required={required}
      invalid={invalid} triggerRef={triggerRef} hideLabel preserveTriggerStyle buttonClassName={triggerClasses} />
    <select ref={selectRef} id={nativeId} name={name} value={value} defaultValue={defaultValue} disabled={disabled} required={required}
      aria-hidden="true" tabIndex={-1} className="sr-only pointer-events-none"
      onChange={event => { setCurrent(event.target.value); setInvalid(!event.target.validity.valid); onChange?.(event); }}
      onInvalid={event => { event.preventDefault(); setInvalid(true); triggerRef.current?.focus(); }}>
      {children}
    </select>
    {invalid && <span role="alert" className="mt-1 block text-xs text-red-700">Select an option.</span>}
  </span>;
}

