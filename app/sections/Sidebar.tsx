"use client";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { LayoutDashboard, FileSearch, History, Shield } from "lucide-react";

export type ViewMode = "dashboard" | "verification" | "history" | "summary";

interface SidebarProps {
  currentView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  activeSessionName?: string;
}

export default function SidebarNav({
  currentView,
  onViewChange,
  activeSessionName,
}: SidebarProps) {
  const navItems = [
    { id: "dashboard" as ViewMode, label: "Dashboard", icon: LayoutDashboard },
    {
      id: "verification" as ViewMode,
      label: "Active Verification",
      icon: FileSearch,
    },
    { id: "history" as ViewMode, label: "History", icon: History },
  ];

  return (
    <div className="w-64 h-full bg-card border-r border-border flex flex-col">
      <div className="p-5 flex items-center gap-2">
        <Shield className="h-6 w-6 text-primary" />
        <div>
          <h1 className="text-sm font-semibold text-foreground tracking-tight">
            Bank Demo (CA)
          </h1>
          <p className="text-[10px] text-muted-foreground">
            Document Verification
          </p>
        </div>
      </div>
      <Separator />
      <ScrollArea className="flex-1 py-4">
        <nav className="px-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              currentView === item.id ||
              (item.id === "verification" && currentView === "summary");
            return (
              <Button
                key={item.id}
                variant={isActive ? "secondary" : "ghost"}
                className={`w-full justify-start gap-2 text-sm font-medium ${isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => onViewChange(item.id)}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Button>
            );
          })}
        </nav>
        {activeSessionName && (
          <div className="px-4 mt-6">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-2">
              Active Session
            </p>
            <div className="rounded-lg bg-secondary/60 px-3 py-2">
              <p className="text-xs font-medium text-foreground truncate">
                {activeSessionName}
              </p>
            </div>
          </div>
        )}
      </ScrollArea>
      <Separator />
      <div className="p-4">
        <div className="rounded-lg bg-secondary/40 p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-1">
            Agents
          </p>
          <div className="space-y-1">
            {[
              "ATE Forms OCR",
              "Interim Report OCR",
              "MOJ Check",
              "Prior Experience",
              "Service Letter",
              "Final Assessment",
            ].map((name, i) => (
              <p key={i} className="text-[11px] text-muted-foreground">
                {i + 1}. {name}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
