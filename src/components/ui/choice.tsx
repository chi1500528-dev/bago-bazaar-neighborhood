import { Children, isValidElement, type ReactNode, type ComponentProps } from "react";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./select";

// Keep option lists at their call sites. Radix reserves the empty string for clearing.
export function Choice({
  children,
  value,
  onValueChange,
  disabled,
  ...trigger
}: Pick<
  ComponentProps<typeof SelectTrigger>,
  "aria-label" | "aria-labelledby" | "className" | "id" | "disabled"
> & {
  children: ReactNode;
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
}) {
  const options = Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{ value?: string | number; children: ReactNode; disabled?: boolean }>(child)
    )
      return [];
    const { value, children: label, disabled } = child.props;
    return [{ key: "v:" + String(value ?? label), label, disabled }];
  });
  const current = "v:" + String(value ?? "");
  return (
    <Select
      disabled={!!disabled}
      value={current}
      onValueChange={(next) => onValueChange(next.slice(2))}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>{options.find((x) => x.key === current)?.label ?? "—"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((x) => (
          <SelectItem key={x.key} value={x.key} disabled={!!x.disabled}>
            {x.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
