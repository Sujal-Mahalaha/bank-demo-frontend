"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Plus,
  FileText,
  CheckCircle,
  Clock,
  Loader2,
  Trash2,
  Eye,
  BarChart3,
  CircleHelp,
  ShieldCheck,
  Upload,
} from "lucide-react";

interface Session {
  id: string;
  candidate_name: string;
  status: string;
  steps_completed: number;
  createdAt?: string;
}

interface DashboardProps {
  sessions: Session[];
  sessionsLoading: boolean;
  onCreateSession: (name: string) => void;
  onSelectSession: (session: Session) => void;
  onDeleteSession: (id: string) => void;
  onViewSummary: (session: Session) => void;
  isHistory?: boolean;
}

export default function Dashboard({
  sessions,
  sessionsLoading,
  onCreateSession,
  onSelectSession,
  onDeleteSession,
  onViewSummary,
  isHistory,
}: DashboardProps) {
  const [showNewModal, setShowNewModal] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const totalCount = safeSessions.length;
  const completedCount = safeSessions.filter(
    (s) => s?.status === "completed",
  ).length;
  const inProgressCount = safeSessions.filter(
    (s) => s?.status === "in_progress",
  ).length;

  const displaySessions = isHistory
    ? safeSessions.filter((s) => s?.status === "completed")
    : safeSessions;

  const handleCreate = () => {
    if (!newName.trim()) return;
    setCreating(true);
    onCreateSession(newName.trim());
    setNewName("");
    setShowNewModal(false);
    setCreating(false);
  };

  const handleDelete = (id: string) => {
    setDeletingId(id);
    onDeleteSession(id);
    setDeletingId(null);
  };

  return (
    <div className="flex-1 overflow-hidden">
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-foreground tracking-tight">
                {isHistory ? "Verification History" : "Dashboard"}
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                {isHistory
                  ? "Completed verification sessions"
                  : "Manage candidate document verifications"}
              </p>
            </div>
            {!isHistory && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => setShowHowItWorks(true)}
                  className="gap-2"
                >
                  <CircleHelp className="h-4 w-4" />
                  How It Works
                </Button>
                <Button onClick={() => setShowNewModal(true)} className="gap-2">
                  <Plus className="h-4 w-4" />
                  New Verification
                </Button>
              </div>
            )}
          </div>

          {!isHistory && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card>
                <CardContent className="pt-5 pb-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <BarChart3 className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-2xl font-semibold text-foreground">
                      {totalCount}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Total Sessions
                    </p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-5 pb-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-semibold text-foreground">
                      {completedCount}
                    </p>
                    <p className="text-xs text-muted-foreground">Completed</p>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-5 pb-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                    <Clock className="h-5 w-5 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-2xl font-semibold text-foreground">
                      {inProgressCount}
                    </p>
                    <p className="text-xs text-muted-foreground">In Progress</p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">
                {isHistory ? "Completed Verifications" : "All Sessions"}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {sessionsLoading ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : displaySessions.length === 0 ? (
                <div className="p-10 text-center">
                  <FileText className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">
                    {isHistory
                      ? "No completed verifications yet."
                      : "No sessions yet. Start a new verification."}
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Candidate Name</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Steps</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displaySessions.map((session) => (
                      <TableRow key={session.id}>
                        <TableCell className="font-medium text-sm">
                          {session?.candidate_name ?? "Unknown"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {session?.createdAt
                            ? new Date(session.createdAt).toLocaleDateString()
                            : "-"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              session?.status === "completed"
                                ? "default"
                                : "secondary"
                            }
                            className="text-xs capitalize"
                          >
                            {session?.status ?? "unknown"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {session?.steps_completed ?? 0}/5
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {session?.status === "completed" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onViewSummary(session)}
                              className="gap-1"
                            >
                              <Eye className="h-3 w-3" /> View
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onSelectSession(session)}
                              className="gap-1"
                            >
                              <FileText className="h-3 w-3" /> Continue
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(session.id)}
                            disabled={deletingId === session.id}
                          >
                            {deletingId === session.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3 text-destructive" />
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </ScrollArea>

      <Dialog open={showNewModal} onOpenChange={setShowNewModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start New Verification</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="candidateName">Candidate Name</Label>
            <Input
              id="candidateName"
              placeholder="Enter candidate full name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1.5"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={creating || !newName.trim()}
              className="gap-2"
            >
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Start Verification
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={showHowItWorks} onOpenChange={setShowHowItWorks}>
        <SheetContent
          side="right"
          className="h-screen w-full max-w-2xl rounded-none border-l-2 border-border/80 bg-background p-0 shadow-[0_0_0_1px_hsl(var(--border)/0.2),-24px_0_48px_rgba(0,0,0,0.18)] data-[state=closed]:duration-300 data-[state=open]:duration-500"
        >
          <div className="h-full flex flex-col">
            <div className="border-b border-border/80 px-6 py-5 bg-muted/20">
              <SheetHeader className="space-y-2 text-left">
                <SheetTitle className="flex items-center gap-2 text-xl">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  How This Verification Portal Works
                </SheetTitle>
                <p className="text-sm text-muted-foreground">
                  Follow this quick guide to complete a verification from start
                  to finish.
                </p>
              </SheetHeader>
            </div>

            <ScrollArea className="flex-1 px-6 py-5">
              <div className="space-y-6 pb-4">
                <div className="rounded-xl border border-border/80 bg-primary/[0.04] p-4 shadow-sm">
                  <p className="text-sm font-medium text-foreground">Overview</p>
                  <p className="text-sm text-muted-foreground mt-1 leading-6">
                    This portal helps you verify candidate documents step-by-step using OCR extraction and guided checks, so you can complete assessments faster and with consistent results.
                  </p>
                </div>

                <div className="space-y-4">
                  <h3 className="text-base font-semibold">
                    Step-by-Step Guide
                  </h3>

                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                    <p className="text-sm font-medium">
                      1. Create a new verification
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      From Dashboard, click{" "}
                      <span className="font-medium text-foreground">
                        New Verification
                      </span>
                      , enter candidate name, and start a fresh session.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                    <p className="text-sm font-medium">
                      2. Upload documents for each required step
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      For every step, either upload a PDF from your local system
                      or choose a sample PDF from the dropdown to continue
                      instantly.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                    <p className="text-sm font-medium">
                      3. Process and extract data
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      The AI OCR agents read each document, extract relevant
                      fields, and return structured output including key
                      metadata and summaries.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                    <p className="text-sm font-medium">
                      4. Review verification results
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Inspect extracted fields and any verification outcomes
                      (for example, MOJ verdict) to confirm document validity
                      and consistency.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                    <p className="text-sm font-medium">
                      5. Complete final assessment
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      After all required steps are done, open the summary view
                      to see the complete assessment and finalized decision
                      context for the candidate.
                    </p>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-muted/30 p-4 shadow-sm">
                    <p className="text-sm font-medium flex items-center gap-2">
                      <Upload className="h-4 w-4 text-primary" />
                      Quick Tip for New Users
                    </p>
                    <p className="text-sm text-muted-foreground mt-1">
                      If you do not have real documents yet, use sample PDFs in
                      each step to understand the full workflow end-to-end in a
                      few minutes.
                    </p>
                  </div>
                </div>
              </div>
            </ScrollArea>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
