"use client"

import { Home, Database, Users, Settings, PanelLeftClose, PanelLeftOpen, Activity, Rocket } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

const items = [
  {
    title: "Dashboard",
    url: "/",
    icon: Home,
  },
  {
    title: "Command Center",
    url: "/command-center",
    icon: Rocket,
  },
  {
    title: "Data Explorer",
    url: "/explorer",
    icon: Database,
  },
  {
    title: "Persona Manager",
    url: "/personas",
    icon: Users,
  },
  {
    title: "Configuration",
    url: "/configuration",
    icon: Settings,
  },
  {
    title: "Live Stream",
    url: "/live-stream",
    icon: Activity,
  },
]

/** Logo mark shown in the sidebar header */
function SidebarLogo() {
  const { state } = useSidebar()
  const isCollapsed = state === "collapsed"

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 px-2 py-3 transition-all duration-200",
        isCollapsed && "justify-center px-0"
      )}
    >
      {/* Icon mark — always visible */}
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary shadow-sm">
        <span className="text-xs font-bold text-primary-foreground">ES</span>
      </div>
      {/* Full name — hidden when collapsed */}
      <span
        className={cn(
          "truncate text-sm font-semibold tracking-tight text-sidebar-foreground transition-[opacity,width] duration-200",
          isCollapsed ? "w-0 overflow-hidden opacity-0" : "w-auto opacity-100"
        )}
      >
        EvalStream
      </span>
    </div>
  )
}

/** Bottom toggle button */
function SidebarToggleButton() {
  const { toggleSidebar, state } = useSidebar()
  const isCollapsed = state === "collapsed"

  return (
    <button
      onClick={toggleSidebar}
      title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
      className={cn(
        "flex w-full items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground/70",
        "transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        isCollapsed && "justify-center"
      )}
    >
      {isCollapsed ? (
        <PanelLeftOpen className="h-4 w-4 shrink-0" />
      ) : (
        <PanelLeftClose className="h-4 w-4 shrink-0" />
      )}
      <span
        className={cn(
          "truncate transition-[opacity,width] duration-200",
          isCollapsed ? "w-0 overflow-hidden opacity-0" : "w-auto opacity-100"
        )}
      >
        Collapse
      </span>
    </button>
  )
}

export function AppSidebar() {
  const pathname = usePathname()

  return (
    <Sidebar collapsible="icon">
      {/* Header with logo */}
      <SidebarHeader>
        <SidebarLogo />
      </SidebarHeader>

      <SidebarSeparator />

      {/* Nav items */}
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const isActive = pathname === item.url
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      isActive={isActive}
                      tooltip={item.title}
                      render={<Link href={item.url} />}
                      className={cn(
                        isActive &&
                          "bg-primary/10 text-primary font-medium hover:bg-primary/15 hover:text-primary"
                      )}
                    >
                      <item.icon
                        className={cn(isActive && "text-primary")}
                      />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer toggle button */}
      <SidebarSeparator />
      <SidebarFooter>
        <SidebarToggleButton />
      </SidebarFooter>
    </Sidebar>
  )
}
