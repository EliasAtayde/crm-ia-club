"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface AppShellProps {
  sidebarCollapsed: boolean;
  children: ReactNode;
}

/**
 * Casca do app. No desktop (lg+, 1024px), barra lateral fixa; no celular e tablet em
 * pé, a barra some e vira uma gaveta aberta pelo botão de menu do topo — sem
 * isso a barra de 240px ocupava mais da metade da tela do celular.
 */
export function AppShell({ sidebarCollapsed, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  // Fecha a gaveta ao trocar de página (inclusive pelo voltar do navegador).
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen w-full bg-background">
      <Sidebar collapsed={sidebarCollapsed} />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] p-0 lg:hidden">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar collapsed={false} variant="mobile" onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
      <div
        className={cn(
          "flex min-h-screen min-w-0 flex-1 flex-col transition-[margin] duration-200",
          sidebarCollapsed ? "lg:ml-16" : "lg:ml-60",
        )}
      >
        <TopBar onOpenMenu={() => setMobileOpen(true)} />
        <main className="min-w-0 flex-1 overflow-auto p-3 md:p-6">{children}</main>
      </div>
    </div>
  );
}
