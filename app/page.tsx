"use client";

import React, { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Upload, FileText, X, AlertCircle } from "lucide-react";
import SidebarNav, { type ViewMode } from "./sections/Sidebar";
import Dashboard from "./sections/Dashboard";
import StepperView from "./sections/StepperView";
import SummaryView from "./sections/SummaryView";

// ---- THEME ----
const THEME_VARS: React.CSSProperties & Record<string, string> = {
  "--background": "0 0% 100%",
  "--foreground": "222 47% 11%",
  "--card": "0 0% 98%",
  "--card-foreground": "222 47% 11%",
  "--primary": "222 47% 11%",
  "--primary-foreground": "210 40% 98%",
  "--secondary": "210 40% 96%",
  "--secondary-foreground": "222 47% 11%",
  "--accent": "210 40% 92%",
  "--accent-foreground": "222 47% 11%",
  "--destructive": "0 84% 60%",
  "--muted": "210 40% 94%",
  "--muted-foreground": "215 16% 47%",
  "--border": "214 32% 91%",
  "--input": "214 32% 85%",
  "--ring": "222 47% 11%",
  "--radius": "0.875rem",
  "--sidebar-background": "210 40% 97%",
};

// ---- ERROR BOUNDARY ----
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: "" };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">
              {this.state.error}
            </p>
            <button
              onClick={() => this.setState({ hasError: false, error: "" })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---- TYPES ----
interface Session {
  id: string;
  candidate_name: string;
  status: string;
  steps_completed: number;
  step_results?: any;
  createdAt: string;
}

interface StepResultData {
  id?: string;
  step_number: number;
  step_name: string;
  uploaded_file_name?: string;
  extracted_data?: any;
  moj_verdict?: string;
  ocr_text?: string;
}

const STEP_NAMES = [
  "ATE Forms",
  "Interim Report OCR",
  "MOJ Check",
  "Prior Experience",
  "Service Letter",
  "Final Assessment",
];

interface SamplePdfOption {
  id: string;
  label: string;
  fileName: string;
  url: string;
}

interface BulkUploadStepConfig {
  label: string;
  samples: SamplePdfOption[];
}

const BULK_UPLOAD_STEPS: BulkUploadStepConfig[] = [
  {
    label: "ATE Forms",
    samples: [
      {
        id: "ate-1",
        label: "ATE Form 1",
        fileName: "ate-1.pdf",
        url: "/samples/ate-forms/ate-1.pdf",
      },
      {
        id: "ate-2",
        label: "ATE Form 2",
        fileName: "ate-2.pdf",
        url: "/samples/ate-forms/ate-2.pdf",
      },
    ],
  },
  {
    label: "Interim Report OCR",
    samples: [
      {
        id: "mir-1",
        label: "Mentor Interim Report 1",
        fileName: "mir-1.pdf",
        url: "/samples/interim-report/mir-1.pdf",
      },
      {
        id: "mir-2",
        label: "Mentor Interim Report 2",
        fileName: "mir-2.pdf",
        url: "/samples/interim-report/mir-2.pdf",
      },
    ],
  },
  {
    label: "MOJ Check",
    samples: [
      {
        id: "moj-multiple-names-no-convictions-2",
        label: "MOJ Multiple Names No Convictions",
        fileName: "moj-multiple-names-no-convictions-2.pdf",
        url: "/samples/moj-check/moj-multiple-names-no-convictions-2.pdf",
      },
      {
        id: "moj-one-name-no-convictions-1",
        label: "MOJ One Name No Convictions 1",
        fileName: "moj-one-name-no-convictions-1.pdf",
        url: "/samples/moj-check/moj-one-name-no-convictions-1.pdf",
      },
      {
        id: "moj-one-name-no-convictions-2",
        label: "MOJ One Name No Convictions 2",
        fileName: "moj-one-name-no-convictions-2.pdf",
        url: "/samples/moj-check/moj-one-name-no-convictions-2.pdf",
      },
      {
        id: "moj-with-convictions-2",
        label: "MOJ With Convictions",
        fileName: "moj-with-convictions-2.pdf",
        url: "/samples/moj-check/moj-with-convictions-2.pdf",
      },
    ],
  },
  {
    label: "Prior Experience",
    samples: [
      {
        id: "rpe-1",
        label: "Recognition of Prior Experience",
        fileName: "rpe-1.pdf",
        url: "/samples/prior-experience/rpe-1.pdf",
      },
    ],
  },
  {
    label: "Service Letter",
    samples: [
      {
        id: "service-letter-1",
        label: "Service Letter 1",
        fileName: "service-letter-1.pdf",
        url: "/samples/service-letter/service-letter-1.pdf",
      },
      {
        id: "service-letter-2",
        label: "Service Letter 2",
        fileName: "service-letter-2.pdf",
        url: "/samples/service-letter/service-letter-2.pdf",
      },
    ],
  },
];

const createEmptyFiles = () => Array<File | null>(BULK_UPLOAD_STEPS.length).fill(null);
const createEmptySampleSelections = () => BULK_UPLOAD_STEPS.map(() => "");

const isPdfFile = (file: File) =>
  file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

// Generate unique IDs for in-memory sessions
let sessionCounter = 1;
const generateSessionId = () => `session-${sessionCounter++}-${Date.now()}`;

// ---- SAMPLE DATA ----
const SAMPLE_SESSIONS: Session[] = [
  {
    id: "sample-1",
    candidate_name: "Sarah Mitchell",
    status: "completed",
    steps_completed: 6,
    createdAt: "2026-03-15T10:30:00Z",
  },
  {
    id: "sample-2",
    candidate_name: "James Robertson",
    status: "in_progress",
    steps_completed: 3,
    createdAt: "2026-03-18T14:00:00Z",
  },
  {
    id: "sample-3",
    candidate_name: "Priya Sharma",
    status: "in_progress",
    steps_completed: 1,
    createdAt: "2026-03-19T09:00:00Z",
  },
];

const SAMPLE_STEP_RESULTS: StepResultData[] = [
  {
    step_number: 1,
    step_name: "ATE Forms",
    uploaded_file_name: "ate_form_sarah.pdf",
    extracted_data: {
      candidate_name: "Sarah Mitchell",
      form_number: "ATE-2026-0451",
      extracted_fields: [
        { field_name: "Employee ID", field_value: "EMP-78421" },
        { field_name: "Department", field_value: "Customer Operations" },
        { field_name: "Supervisor", field_value: "Mark Thompson" },
      ],
      summary:
        "ATE form for Sarah Mitchell extracted successfully. All compliance fields are complete.",
    },
  },
  {
    step_number: 2,
    step_name: "Education",
    uploaded_file_name: "education_sarah.pdf",
    extracted_data: {
      candidate_name: "Sarah Mitchell",
      mentor_name: "Dr. Rebecca Taylor",
      institution: "University of Auckland",
      qualification: "Bachelor of Commerce",
      dates: [
        { date_type: "Start Date", date_value: "2018-02-15" },
        { date_type: "Completion Date", date_value: "2021-11-20" },
      ],
      additional_fields: [{ field_name: "GPA", field_value: "3.7" }],
      summary:
        "Education verification complete. Bachelor of Commerce from University of Auckland confirmed.",
    },
  },
  {
    step_number: 3,
    step_name: "MOJ Check",
    uploaded_file_name: "moj_sarah.pdf",
    moj_verdict: "Nothing Listed",
    extracted_data: {
      candidate_name: "Sarah Mitchell",
      verdict: "Nothing Listed",
      is_listed: false,
      document_date: "2026-03-10",
      listed_items: [],
      summary:
        "Ministry of Justice check completed. No criminal convictions or pending charges found for Sarah Mitchell.",
    },
  },
  {
    step_number: 4,
    step_name: "Prior Experience",
    uploaded_file_name: "experience_sarah.pdf",
    extracted_data: {
      candidate_name: "Sarah Mitchell",
      experiences: [
        {
          company: "Bank Demo (CA)",
          role: "Customer Service Representative",
          start_date: "2022-01-15",
          end_date: "2025-12-31",
          duration: "3 years 11 months",
          responsibilities:
            "Handling customer inquiries, processing transactions, compliance checks",
        },
        {
          company: "Westpac NZ",
          role: "Junior Teller",
          start_date: "2021-12-01",
          end_date: "2022-01-10",
          duration: "1 month",
          responsibilities: "Basic teller duties, cash handling",
        },
      ],
      additional_fields: [],
      summary:
        "Prior experience verified. Total 4+ years in banking/finance sector.",
    },
  },
  {
    step_number: 5,
    step_name: "Service Letter",
    uploaded_file_name: "service_letter_sarah.pdf",
    extracted_data: {
      candidate_name: "Sarah Mitchell",
      company: "Bank Demo (CA)",
      designation: "Senior Customer Service Representative",
      joining_date: "2022-01-15",
      leaving_date: "2025-12-31",
      service_period: "3 years 11 months",
      additional_fields: [
        { field_name: "Reason for Leaving", field_value: "Career advancement" },
      ],
      summary:
        "Service letter from Bank Demo (CA) confirmed. Sarah Mitchell served from Jan 2022 to Dec 2025.",
    },
  },
];

// ---- MAIN APP (In-Memory, No Database) ----
function AppContent() {
  const [currentView, setCurrentView] = useState<ViewMode>("dashboard");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionsLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [stepResults, setStepResults] = useState<
    Record<string, StepResultData[]>
  >({}); // sessionId -> results
  const [sessionFiles, setSessionFiles] = useState<Record<string, File[]>>({}); // sessionId -> [file1, file2, file3, file4, file5]
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);
  const [summarySession, setSummarySession] = useState<Session | null>(null);
  const [summaryResults, setSummaryResults] = useState<StepResultData[]>([]);
  const [showSample, setShowSample] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);

  const handleCreateSession = (name: string) => {
    setApiError(null);
    const newSession: Session = {
      id: generateSessionId(),
      candidate_name: name,
      status: "in_progress",
      steps_completed: 0,
      createdAt: new Date().toISOString(),
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveSession(newSession);
    setShowUploadModal(true); // Show upload modal instead of going directly to verification
  };

  const handleFilesUploaded = (files: File[]) => {
    if (!activeSession) return;
    setSessionFiles((prev) => ({ ...prev, [activeSession.id]: files }));
    setShowUploadModal(false);
    setCurrentView("verification");
  };

  const handleSelectSession = (session: Session) => {
    setActiveSession(session);
    setCurrentView("verification");
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    setStepResults((prev) => {
      const updated = { ...prev };
      delete updated[id];
      return updated;
    });
  };

  const handleViewSummary = (session: Session) => {
    setSummarySession(session);
    setSummaryResults(stepResults[session.id] || []);
    setCurrentView("summary");
  };

  const handleStepComplete = (
    stepNumber: number,
    data: any,
    fileName: string,
  ) => {
    if (!activeSession) return;
    setApiError(null);

    const mojVerdict =
      stepNumber === 3
        ? (data?.verdict ??
          (data?.is_listed ? "Items Found" : "Nothing Listed"))
        : undefined;
    const newStepResult: StepResultData = {
      id: `step-${activeSession.id}-${stepNumber}`,
      step_number: stepNumber,
      step_name: STEP_NAMES[stepNumber - 1],
      uploaded_file_name: fileName,
      extracted_data: data,
      moj_verdict: mojVerdict,
    };

    // Update step results for this session
    setStepResults((prev) => {
      const sessionResults = prev[activeSession.id] || [];
      const filtered = sessionResults.filter(
        (r) => r.step_number !== stepNumber,
      );
      return {
        ...prev,
        [activeSession.id]: [...filtered, newStepResult].sort(
          (a, b) => a.step_number - b.step_number,
        ),
      };
    });

    // Update session steps_completed
    const newStepsCompleted = Math.max(
      activeSession.steps_completed,
      stepNumber,
    );
    setActiveSession((prev) =>
      prev ? { ...prev, steps_completed: newStepsCompleted } : prev,
    );
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, steps_completed: newStepsCompleted }
          : s,
      ),
    );
  };

  const handleCompleteVerification = () => {
    if (!activeSession) return;
    const completedSession = {
      ...activeSession,
      status: "completed",
      steps_completed: 6,
    };
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? completedSession : s)),
    );
    handleViewSummary(completedSession);
  };

  const displaySessions = showSample ? SAMPLE_SESSIONS : sessions;
  const currentSessionResults = activeSession
    ? stepResults[activeSession.id] || []
    : [];
  const displayStepResults =
    showSample && activeSession?.id?.startsWith("sample")
      ? SAMPLE_STEP_RESULTS
      : currentSessionResults;

  return (
    <div
      style={THEME_VARS}
      className="min-h-screen bg-background text-foreground font-sans"
    >
      <div className="flex h-screen overflow-hidden">
        <SidebarNav
          currentView={currentView}
          onViewChange={(v) => {
            setCurrentView(v);
            setApiError(null);
          }}
          activeSessionName={activeSession?.candidate_name}
        />

        <div className="flex-1 flex flex-col overflow-hidden">
          <header className="h-14 border-b border-border flex items-center justify-between px-6 bg-card shrink-0">
            <div className="flex items-center gap-3">
              <h1 className="text-sm font-semibold text-foreground">
                Bank Demo (CA)
              </h1>
              {activeAgentId && (
                <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                  Agent processing...
                </span>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Switch
                  id="sampleToggle"
                  checked={showSample}
                  onCheckedChange={setShowSample}
                />
                <Label
                  htmlFor="sampleToggle"
                  className="text-xs text-muted-foreground cursor-pointer"
                >
                  Sample Data
                </Label>
              </div>
            </div>
          </header>

          {apiError && (
            <div className="mx-6 mt-3 bg-destructive/10 text-destructive text-sm rounded-lg px-4 py-2 flex items-center justify-between">
              <span>{apiError}</span>
              <button
                onClick={() => setApiError(null)}
                className="text-xs underline ml-4"
              >
                Dismiss
              </button>
            </div>
          )}

          {currentView === "dashboard" && (
            <Dashboard
              sessions={displaySessions}
              sessionsLoading={showSample ? false : sessionsLoading}
              onCreateSession={handleCreateSession}
              onSelectSession={handleSelectSession}
              onDeleteSession={handleDeleteSession}
              onViewSummary={handleViewSummary}
            />
          )}

          {currentView === "history" && (
            <Dashboard
              sessions={displaySessions}
              sessionsLoading={showSample ? false : sessionsLoading}
              onCreateSession={handleCreateSession}
              onSelectSession={handleSelectSession}
              onDeleteSession={handleDeleteSession}
              onViewSummary={handleViewSummary}
              isHistory
            />
          )}

          {currentView === "verification" && activeSession && (
            <StepperView
              session={activeSession}
              stepResults={displayStepResults}
              onStepComplete={handleStepComplete}
              onComplete={handleCompleteVerification}
              onBack={() => {
                setCurrentView("dashboard");
                setActiveSession(null);
              }}
              activeAgentId={activeAgentId}
              setActiveAgentId={setActiveAgentId}
              preUploadedFiles={sessionFiles[activeSession.id] || []}
            />
          )}

          {currentView === "verification" && !activeSession && (
            <div className="flex-1 flex items-center justify-center">
              <p className="text-sm text-muted-foreground">
                Select a session from the dashboard or start a new verification.
              </p>
            </div>
          )}

          {currentView === "summary" && summarySession && (
            <SummaryView
              session={summarySession}
              stepResults={
                showSample && summarySession.id?.startsWith("sample")
                  ? SAMPLE_STEP_RESULTS
                  : summaryResults
              }
              onBack={() => {
                setCurrentView("dashboard");
                setSummarySession(null);
              }}
            />
          )}
        </div>
      </div>

      {/* Bulk File Upload Modal */}
      <BulkUploadModal
        open={showUploadModal}
        onClose={() => {
          setShowUploadModal(false);
          // If user cancels without uploading files, remove the session
          if (activeSession && !sessionFiles[activeSession.id]) {
            setSessions((prev) =>
              prev.filter((s) => s.id !== activeSession.id),
            );
          }
          setActiveSession(null);
        }}
        onFilesUploaded={handleFilesUploaded}
        candidateName={activeSession?.candidate_name ?? ""}
      />
    </div>
  );
}

// Bulk Upload Modal Component
function BulkUploadModal({
  open,
  onClose,
  onFilesUploaded,
  candidateName,
}: {
  open: boolean;
  onClose: () => void;
  onFilesUploaded: (files: File[]) => void;
  candidateName: string;
}) {
  const [files, setFiles] = useState<(File | null)[]>(() => createEmptyFiles());
  const [selectedSamples, setSelectedSamples] = useState<string[]>(() =>
    createEmptySampleSelections(),
  );
  const [loadingSampleIndex, setLoadingSampleIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setFiles(createEmptyFiles());
      setSelectedSamples(createEmptySampleSelections());
      setLoadingSampleIndex(null);
      setError(null);
    }
  }, [open]);

  const updateStepFile = (
    stepIndex: number,
    file: File | null,
    sampleId = "",
  ) => {
    if (file && !isPdfFile(file)) {
      setError(`Step ${stepIndex + 1}: Please upload a PDF file only`);
      return;
    }

    const newFiles = [...files];
    newFiles[stepIndex] = file;
    setFiles(newFiles);

    const newSelections = [...selectedSamples];
    newSelections[stepIndex] = sampleId;
    setSelectedSamples(newSelections);
    setError(null);
  };

  const handleLocalFileSelect = (stepIndex: number, file: File | null) => {
    updateStepFile(stepIndex, file, "");
  };

  const handleSampleSelect = async (stepIndex: number, sampleId: string) => {
    if (!sampleId) {
      updateStepFile(stepIndex, null, "");
      return;
    }

    const sample = BULK_UPLOAD_STEPS[stepIndex]?.samples.find(
      (item) => item.id === sampleId,
    );

    if (!sample) {
      setError(`Step ${stepIndex + 1}: Sample PDF not found`);
      return;
    }

    setLoadingSampleIndex(stepIndex);
    setError(null);

    try {
      const response = await fetch(sample.url);
      if (!response.ok) {
        throw new Error(`Unable to load ${sample.label}`);
      }

      const blob = await response.blob();
      const file = new File([blob], sample.fileName, {
        type: "application/pdf",
      });

      updateStepFile(stepIndex, file, sample.id);
    } catch (sampleError) {
      setError(
        sampleError instanceof Error
          ? `Step ${stepIndex + 1}: ${sampleError.message}`
          : `Step ${stepIndex + 1}: Failed to load sample PDF`,
      );
    } finally {
      setLoadingSampleIndex(null);
    }
  };

  const handleSubmit = () => {
    const allFilesPresent = files.every((f) => f !== null);
    if (!allFilesPresent) {
      setError("Please upload all 5 documents before proceeding");
      return;
    }
    onFilesUploaded(files as File[]);
    setFiles(createEmptyFiles());
    setSelectedSamples(createEmptySampleSelections());
    setLoadingSampleIndex(null);
    setError(null);
  };

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload All Documents</DialogTitle>
          <DialogDescription>
            Upload all 5 documents for{" "}
            <span className="font-medium text-foreground">{candidateName}</span>
            . The system will process them sequentially.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 mt-4">
          {BULK_UPLOAD_STEPS.map((step, index) => (
            <Card key={index}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <p className="text-sm font-medium mb-2">
                      Step {index + 1}: {step.label}
                    </p>
                    <p className="text-xs text-muted-foreground mb-3">
                      Upload from your device or choose a sample PDF for this step.
                    </p>
                    <div className="space-y-3">
                      <Select
                        value={selectedSamples[index]}
                        onValueChange={(value) => {
                          void handleSampleSelect(index, value);
                        }}
                        disabled={loadingSampleIndex === index}
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              loadingSampleIndex === index
                                ? "Loading sample PDF..."
                                : "Choose a sample PDF"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {step.samples.map((sample) => (
                            <SelectItem key={sample.id} value={sample.id}>
                              {sample.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <div className="relative">
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={(e) =>
                            handleLocalFileSelect(
                              index,
                              e.target.files?.[0] || null,
                            )
                          }
                          className="hidden"
                          id={`file-input-${index}`}
                        />
                        <label
                          htmlFor={`file-input-${index}`}
                          className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-border rounded-lg cursor-pointer hover:border-primary/50 transition-colors"
                        >
                          <Upload className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm text-muted-foreground">
                            {files[index]
                              ? files[index]!.name
                              : "Click to upload PDF from device"}
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                  {files[index] && (
                    <div className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-primary" />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateStepFile(index, null, "")}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {error && (
          <div className="flex items-center gap-2 text-destructive bg-destructive/10 rounded-lg px-3 py-2 mt-3">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 mt-6">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!files.every((f) => f !== null)}
          >
            Start Verification
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Page() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
