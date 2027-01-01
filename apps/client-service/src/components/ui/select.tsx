"use client"

import * as React from "react"
import { Select as BaseSelect } from "@base-ui/react/select"
import { Check, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

export interface SelectProps {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  name?: string
  required?: boolean
  children: React.ReactNode
}

function SelectItem({
  value,
  children,
  className,
  disabled,
  ...props
}: React.ComponentProps<"div"> & {
  value: string
  disabled?: boolean
}) {
  return (
    <BaseSelect.Item
      data-slot="select-item"
      value={value}
      disabled={disabled}
      className={cn(
        "relative flex w-full cursor-pointer select-none items-center justify-between rounded-lg px-2.5 py-1.5 text-xs outline-none transition-colors",
        "hover:bg-accent hover:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground",
        "data-[selected]:bg-primary/10 data-[selected]:text-primary data-[selected]:font-semibold",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className
      )}
      {...(props as any)}
    >
      <BaseSelect.ItemText className="truncate">{children}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator className="shrink-0 ml-2 text-primary">
        <Check className="size-3.5" />
      </BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  )
}

function collectSelectItems(
  node: React.ReactNode,
  acc: Record<string, React.ReactNode> = {}
): Record<string, React.ReactNode> {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement<Record<string, any>>(child)) return
    if (child.type === SelectItem && typeof child.props?.value === "string") {
      acc[child.props.value] = child.props.children
      return
    }
    if (child.props?.children) {
      collectSelectItems(child.props.children, acc)
    }
  })
  return acc
}

function Select({
  value,
  defaultValue,
  onValueChange,
  open,
  onOpenChange,
  disabled,
  name,
  required,
  children,
}: SelectProps) {
  const items = React.useMemo(() => collectSelectItems(children), [children])
  const normalizedValue = value === undefined ? undefined : value === "" ? null : value
  const normalizedDefault =
    defaultValue === undefined ? undefined : defaultValue === "" ? null : defaultValue

  return (
    <BaseSelect.Root
      items={items}
      value={normalizedValue}
      defaultValue={normalizedDefault}
      onValueChange={(nextValue) => {
        if (nextValue !== null && nextValue !== undefined) {
          onValueChange?.(String(nextValue))
        }
      }}
      open={open}
      onOpenChange={(nextOpen) => onOpenChange?.(nextOpen)}
      disabled={disabled}
      name={name}
      required={required}
    >
      {children}
    </BaseSelect.Root>
  )
}

function SelectGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <BaseSelect.Group data-slot="select-group" className={cn("p-1", className)} {...(props as any)} />
}

function SelectValue({
  placeholder,
  children,
  className,
}: {
  placeholder?: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <BaseSelect.Value
      data-slot="select-value"
      placeholder={placeholder}
      className={cn(
        "block truncate text-left text-foreground data-[placeholder]:text-muted-foreground",
        className
      )}
    >
      {children}
    </BaseSelect.Value>
  )
}

const SelectTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<"button"> & { asChild?: boolean }
>(({ className, children, asChild, ...props }, ref) => {
  if (asChild && React.isValidElement(children)) {
    return (
      <BaseSelect.Trigger
        ref={ref}
        render={children}
        className={cn(className)}
        {...(props as any)}
      />
    )
  }

  return (
    <BaseSelect.Trigger
      ref={ref}
      className={cn(
        "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 py-2 text-xs shadow-xs transition-[color,box-shadow] outline-none select-none cursor-pointer",
        "focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring",
        "hover:bg-accent/40 hover:border-input",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "data-[popup-open]:border-ring data-[popup-open]:ring-1 data-[popup-open]:ring-ring",
        "[&[data-popup-open]>svg]:rotate-180 [&[data-popup-open]>svg]:text-foreground",
        className
      )}
      {...(props as any)}
    >
      {children}
      <BaseSelect.Icon className="shrink-0 text-muted-foreground transition-transform duration-200">
        <ChevronDown className="size-4" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  )
})
SelectTrigger.displayName = "SelectTrigger"

function SelectContent({
  className,
  position = "popper",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  position?: "popper" | "item-aligned"
}) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
        sideOffset={4}
        alignItemWithTrigger={position === "item-aligned"}
        className="z-[60] outline-none"
      >
        <BaseSelect.Popup
          data-slot="select-content"
          className={cn(
            "max-h-64 min-w-[var(--anchor-width)] overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl transition-all outline-none",
            "animate-in fade-in-0 zoom-in-95",
            className
          )}
          {...(props as any)}
        >
          <BaseSelect.List>{children}</BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  )
}

function SelectLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="select-label"
      className={cn("px-2 py-1.5 text-xs font-semibold text-muted-foreground", className)}
      {...props}
    />
  )
}

function SelectSeparator({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <BaseSelect.Separator
      data-slot="select-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...(props as any)}
    />
  )
}

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
}
