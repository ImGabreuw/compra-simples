import type { ComponentProps } from "react"
import { X } from "lucide-react"
import { Dialog } from "radix-ui"
import { cn } from "../../lib/utils.ts"
import { Button } from "./button.tsx"

// Adapted from the shadcn/ui Sidebar mobile Sheet and menu components (MIT).
const Sidebar = Dialog.Root
const SidebarTrigger = Dialog.Trigger
const SidebarClose = Dialog.Close

function SidebarContent({ title, children }: ComponentProps<"div"> & { title: string }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/45" />
      <Dialog.Content data-slot="sidebar" data-side="right" aria-describedby={undefined}
        className="settings-sidebar fixed inset-y-0 right-0 z-50 flex w-72 max-w-[calc(100%-2rem)] flex-col border-l border-border bg-card text-foreground shadow-xl outline-none">
        <div data-slot="sidebar-header" className="flex min-h-16 items-center justify-between gap-2 border-b border-border px-4">
          <Dialog.Title className="font-semibold tracking-tight">{title}</Dialog.Title>
          <SidebarClose asChild>
            <Button variant="ghost" size="icon" aria-label="Fechar opções">
              <X aria-hidden="true" className="size-5" />
            </Button>
          </SidebarClose>
        </div>
        <div data-slot="sidebar-content" className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-3">
          {children}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  )
}

function SidebarMenu({ className, ...props }: ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu" data-sidebar="menu" className={cn("flex w-full min-w-0 flex-col gap-1", className)} {...props} />
}

function SidebarMenuItem({ className, ...props }: ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-item" data-sidebar="menu-item" className={cn("group/menu-item relative", className)} {...props} />
}

function SidebarMenuButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button type="button" data-slot="sidebar-menu-button" data-sidebar="menu-button"
      className={cn("peer/menu-button flex min-h-12 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&>svg]:size-5 [&>svg]:shrink-0", className)}
      {...props}
    />
  )
}

export { Sidebar, SidebarClose, SidebarContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarTrigger }
