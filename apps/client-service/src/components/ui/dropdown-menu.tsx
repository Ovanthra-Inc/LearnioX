"use client"

import * as React from "react"
import { Menu } from "@base-ui/react/menu"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"

function DropdownMenu({
  open,
  defaultOpen,
  onOpenChange,
  className,
  children,
}: {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  children: React.ReactNode
}) {
  const root = (
    <Menu.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(nextOpen) => onOpenChange?.(nextOpen)}
    >
      {children}
    </Menu.Root>
  )

  return className ? <div className={cn("inline-block text-left", className)}>{root}</div> : root
}

function DropdownMenuTrigger({
  asChild,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean }) {
  if (asChild && React.isValidElement<Record<string, any>>(children)) {
    return (
      <Menu.Trigger
        render={(triggerProps, state) =>
          React.cloneElement(
            children,
            mergeProps(children.props, triggerProps, {
              className: cn(children.props.className, className),
              "data-state": state.open ? "open" : "closed",
            }) as Record<string, any>
          )
        }
        {...(props as any)}
      />
    )
  }

  return (
    <Menu.Trigger
      className={cn("w-full", className)}
      {...(props as any)}
    >
      {children}
    </Menu.Trigger>
  )
}

function DropdownMenuContent({
  className,
  side = "bottom",
  align = "start",
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "end" | "center"
  sideOffset?: number
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className="z-[60] outline-none"
      >
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "min-w-[12rem] overflow-hidden rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-2xl opacity-100 transition-all animate-in fade-in-0 zoom-in-95 outline-none",
            className
          )}
          {...(props as any)}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  )
}

function DropdownMenuGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <Menu.Group data-slot="dropdown-menu-group" className={className} {...(props as any)} />
}

const menuItemClasses =
  "relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-xs outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"

function DropdownMenuItem({
  asChild,
  className,
  inset,
  onClick,
  children,
  ...props
}: React.ComponentProps<"div"> & { inset?: boolean; asChild?: boolean; disabled?: boolean }) {
  if (asChild && React.isValidElement<Record<string, any>>(children)) {
    return (
      <Menu.Item
        data-slot="dropdown-menu-item"
        render={children}
        onClick={onClick as any}
        className={cn(menuItemClasses, inset && "pl-8", className)}
        {...(props as any)}
      />
    )
  }

  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      onClick={onClick as any}
      className={cn(menuItemClasses, inset && "pl-8", className)}
      {...(props as any)}
    >
      {children}
    </Menu.Item>
  )
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<"div"> & { inset?: boolean }) {
  return (
    <div
      data-slot="dropdown-menu-label"
      className={cn("px-2 py-1.5 text-xs font-semibold text-foreground", inset && "pl-8", className)}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <Menu.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...(props as any)}
    />
  )
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn("ml-auto text-[10px] tracking-widest text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
}
