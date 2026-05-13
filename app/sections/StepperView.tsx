'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Upload, FileText, ChevronLeft, ChevronRight, Check, Loader2, AlertCircle, X, ChevronDown, Info, Sparkles } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { processDocument, type OCRResponse, processFinalAssessment } from '@/lib/backendApi'

interface StepResultData {
  id?: string
  step_number: number
  step_name: string
  uploaded_file_name?: string
  extracted_data?: any
  moj_verdict?: string
  ocr_text?: string // Raw OCR text before agent formatting
}

interface StepperSession {
  id: string
  candidate_name: string
  status: string
  steps_completed: number
}

interface StepperViewProps {
  session: StepperSession
  stepResults: StepResultData[]
  onStepComplete: (stepNumber: number, data: any, fileName: string) => void
  onComplete: () => void
  onBack: () => void
  activeAgentId: string | null
  setActiveAgentId: (id: string | null) => void
  preUploadedFiles: File[]
}

const STEPS = [
  { num: 1, name: 'ATE Forms', agentId: '69bcd148d8fdab318be1b9d4', cta: 'Extract Data' },
  { num: 2, name: 'Interim Report OCR', agentId: '69bcd1499603294532dfb0e2', cta: 'Extract Data' },
  { num: 3, name: 'MOJ Check', agentId: '69bcd149bdfdaf72029703d2', cta: 'Check MOJ' },
  { num: 4, name: 'Prior Experience', agentId: '69bcd149a18b606ca8731716', cta: 'Extract Data' },
  { num: 5, name: 'Service Letter', agentId: '69bcd14910fecd5fe4a52aa7', cta: 'Extract Data' },
  { num: 6, name: 'Final Assessment', agentId: '69c28dd466f4c9e14ba29358', cta: 'Generate Assessment' },
]

// Robust parser that handles all edge cases:
// - Direct JSON object with extracted_fields
// - { text: "```json\n{...}\n```" } wrapper
// - { response: "..." } or { message: "..." } wrapper
// - Raw string with JSON inside markdown code blocks
// - Plain text string
function sanitizeJsonString(str: string): string {
  // Replace raw (unescaped) newlines and tabs inside JSON string values.
  // Walks char-by-char to only escape newlines that are INSIDE quoted strings,
  // leaving structural whitespace untouched.
  let result = ''
  let inString = false
  let escape = false
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (escape) {
      result += ch
      escape = false
      continue
    }
    if (ch === '\\') {
      escape = true
      result += ch
      continue
    }
    if (ch === '"') {
      inString = !inString
      result += ch
      continue
    }
    if (inString) {
      if (ch === '\n') { result += '\\n'; continue }
      if (ch === '\r') { result += '\\r'; continue }
      if (ch === '\t') { result += '\\t'; continue }
    }
    result += ch
  }
  return result
}

function extractJsonFromString(text: string): any | null {
  if (!text || typeof text !== 'string') return null
  let cleaned = text.trim()

  // Strip markdown code fences (```json ... ``` or ``` ... ```)
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlockMatch) {
    cleaned = codeBlockMatch[1].trim()
  }

  cleaned = cleaned.replace(/^\s+|\s+$/g, '')

  // Attempt 1: direct parse
  try { return JSON.parse(cleaned) } catch {}

  // Attempt 2: sanitize raw newlines inside strings, then parse
  try { return JSON.parse(sanitizeJsonString(cleaned)) } catch {}

  // Attempt 3: brace-match to find the outermost JSON object, then sanitize + parse
  let depth = 0, start = -1, end = -1
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '{') { if (depth === 0) start = i; depth++ }
    else if (cleaned[i] === '}') { depth--; if (depth === 0 && start !== -1) { end = i; break } }
  }
  if (start !== -1 && end !== -1) {
    const jsonStr = cleaned.substring(start, end + 1)
    try { return JSON.parse(jsonStr) } catch {}
    try { return JSON.parse(sanitizeJsonString(jsonStr)) } catch (e) {
      console.warn('extractJsonFromString: all parse attempts failed', e)
    }
  }

  return null
}

function deepParseResponse(raw: any): any {
  if (!raw) {
    console.warn('[deepParseResponse] No data provided')
    return { summary: 'No data returned' }
  }

  // If it's a string, try to parse JSON from it
  if (typeof raw === 'string') {
    const parsed = extractJsonFromString(raw)
    if (parsed) {
      console.log('[deepParseResponse] Parsed JSON from string:', parsed)
      return parsed
    }
    console.warn('[deepParseResponse] Could not parse string as JSON, using as summary')
    return { summary: raw }
  }

  // If it's an object, check for common wrapper patterns
  if (typeof raw === 'object' && raw !== null) {
    // Already a well-formed response — return as-is immediately.
    // This covers: MOJ (verdict + extracted_fields), standard (extracted_fields), and any direct data.
    if (Array.isArray(raw.extracted_fields) || raw.verdict !== undefined || raw.is_listed !== undefined) {
      console.log('[deepParseResponse] Found structured response, returning as-is')
      return raw
    }

    // Check for known wrapper keys that contain embedded JSON strings
    // Only check short/structural keys — NOT arbitrary long-text fields like ocr_text or summary
    const wrapperKeys = ['text', 'response', 'message', 'content', 'data']
    for (const key of wrapperKeys) {
      if (typeof raw[key] === 'string' && raw[key].length < 50000) {
        const parsed = extractJsonFromString(raw[key])
        if (parsed && (Array.isArray(parsed.extracted_fields) || parsed.verdict !== undefined)) {
          console.log(`[deepParseResponse] Parsed JSON from wrapper field '${key}'`)
          return parsed
        }
      }
    }

    // Check for { result: ... } wrapper
    if (raw.result) {
      console.log('[deepParseResponse] Found result wrapper, recursing')
      return deepParseResponse(raw.result)
    }

    // If it has an error, pass through
    if (raw.error) {
      console.warn('[deepParseResponse] Found error in response:', raw.error)
      return raw
    }

    // Return as-is if it has meaningful keys
    if (Object.keys(raw).length > 0) {
      console.log('[deepParseResponse] Returning object as-is with keys:', Object.keys(raw))
      return raw
    }
  }

  console.warn('[deepParseResponse] Could not parse response, converting to string')
  return { summary: String(raw) }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-2 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-2 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-3 mb-1">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{line.slice(2)}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{line.replace(/^\d+\.\s/, '')}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{line}</p>
      })}
    </div>
  )
}

export default function StepperView({ session, stepResults, onStepComplete, onComplete, onBack, activeAgentId, setActiveAgentId, preUploadedFiles }: StepperViewProps) {
  const [currentStep, setCurrentStep] = useState(() => {
    const completed = session?.steps_completed ?? 0
    return Math.min(completed + 1, 6)
  })
  const [file, setFile] = useState<File | null>(null)
  const [processing, setProcessing] = useState(false)
  const [processingStepNumber, setProcessingStepNumber] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [localResults, setLocalResults] = useState<Record<number, any>>({})
  const [processingStep, setProcessingStep] = useState<'idle' | 'ocr' | 'agent'>('idle')
  const [ocrData, setOcrData] = useState<OCRResponse | null>(null)
  const [ocrTextByStep, setOcrTextByStep] = useState<Record<number, string>>({}) // Store OCR text for each step
  const [showNextStepHint, setShowNextStepHint] = useState(false)
  const [finalAssessmentHtml, setFinalAssessmentHtml] = useState<string | null>(null)
  const [showAssessmentModal, setShowAssessmentModal] = useState(false)
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState<number | null>(null)
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoAdvanceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Check if current step is the one being processed
  const isCurrentStepProcessing = processing && processingStepNumber === currentStep

  // LocalStorage key for this session's OCR data
  const getStorageKey = () => `ocr_data_${session.id}`

  // Load OCR data from localStorage on mount
  useEffect(() => {
    const storedData = localStorage.getItem(getStorageKey())
    if (storedData) {
      try {
        const parsed = JSON.parse(storedData)
        setOcrTextByStep(parsed.ocrTextByStep || {})
        setLocalResults(parsed.localResults || {})
      } catch (e) {
        console.error('Failed to parse stored OCR data:', e)
      }
    }
  }, [session.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Save OCR data to localStorage whenever it changes
  useEffect(() => {
    if (Object.keys(ocrTextByStep).length > 0 || Object.keys(localResults).length > 0) {
      localStorage.setItem(getStorageKey(), JSON.stringify({
        ocrTextByStep,
        localResults,
      }))
    }
  }, [ocrTextByStep, localResults]) // eslint-disable-line react-hooks/exhaustive-deps

  const safeResults = Array.isArray(stepResults) ? stepResults : []
  const dbResult = safeResults.find((r) => Number(r?.step_number) === currentStep)
  const currentResult = localResults[currentStep]
    ? { extracted_data: localResults[currentStep], step_number: currentStep }
    : dbResult
  const stepConfig = STEPS[currentStep - 1]

  // Auto-set file from pre-uploaded files when changing steps
  useEffect(() => {
    if (preUploadedFiles && preUploadedFiles.length >= currentStep) {
      const preUploadedFile = preUploadedFiles[currentStep - 1]
      if (preUploadedFile) {
        setFile(preUploadedFile)
        setShowNextStepHint(false)
      }
    }
  }, [currentStep, preUploadedFiles])

  // Auto-start extraction when file is set and step not yet processed
  useEffect(() => {
    const stepAlreadyProcessed = safeResults.some((r) => Number(r?.step_number) === currentStep) || !!localResults[currentStep]

    if (file && !processing && !stepAlreadyProcessed && !error) {
      // Small delay to ensure UI is ready
      const timer = setTimeout(() => {
        handleExtract()
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [file, currentStep]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-trigger Final Assessment when step 6 is reached and not yet processed
  useEffect(() => {
    if (currentStep !== 6) return
    const alreadyDone = !!localResults[6] || safeResults.some((r) => Number(r?.step_number) === 6)
    if (!alreadyDone && !processing && !error) {
      const timer = setTimeout(() => {
        handleFinalAssessment()
      }, 800)
      return () => clearTimeout(timer)
    }
  }, [currentStep]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const droppedFile = e.dataTransfer?.files?.[0]
    if (droppedFile && droppedFile.type === 'application/pdf') {
      setFile(droppedFile)
      setError(null)
    } else {
      setError('Please upload a PDF file only.')
    }
  }, [])

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected && selected.type === 'application/pdf') {
      setFile(selected)
      setError(null)
    } else if (selected) {
      setError('Please upload a PDF file only.')
    }
  }

  const handleExtract = async () => {
    if (!file || !stepConfig) return
    setProcessing(true)
    setProcessingStepNumber(currentStep)
    setError(null)
    setOcrData(null)
    setProcessingStep('ocr')
    setActiveAgentId(stepConfig.agentId)

    // Clear current step result to disable "Next Step" button during processing
    setLocalResults((prev) => {
      const updated = { ...prev }
      delete updated[currentStep]
      return updated
    })

    try {
      // Two-step process: OCR extraction + Agent formatting
      const result = await processDocument(
        file,
        currentStep,
        async (ocr) => {
          // OCR completed - show OCR data to user and move to agent processing
          setOcrData(ocr)

          // Extract and store OCR text for display
          const ocrText = Object.values(ocr.data?.data || {})
            .map(page => page.content)
            .join('\n\n')
          setOcrTextByStep(prev => ({ ...prev, [currentStep]: ocrText }))

          setProcessingStep('agent')
          // Small delay to ensure UI updates before agent processing starts
          await new Promise(resolve => setTimeout(resolve, 100))
        }
      )

      if (!result.success) {
        const stepName = result.step === 'ocr' ? 'OCR extraction' : 'Agent processing'
        setError(result.error || `${stepName} failed. Please try again.`)
        setProcessing(false)
        setActiveAgentId(null)
        setProcessingStep('idle')
        return
      }

      // Parse the agent result - ALWAYS run through deepParseResponse for robust parsing
      let parsedData: any
      try {
        console.log('[StepperView] Raw agent result type:', typeof result.agent_result)
        console.log('[StepperView] Raw agent result:', result.agent_result)

        // If it's a string, try direct extraction first before deepParseResponse
        if (typeof result.agent_result === 'string') {
          console.log('[StepperView] Agent result is string, attempting direct JSON extraction')
          const directParse = extractJsonFromString(result.agent_result)
          if (directParse && (directParse.extracted_fields || directParse.verdict !== undefined)) {
            console.log('[StepperView] Direct JSON extraction successful')
            parsedData = directParse
          } else {
            console.log('[StepperView] Direct extraction failed, trying deepParseResponse')
            parsedData = deepParseResponse(result.agent_result)
          }
        } else {
          // If it's an object, still run through deepParseResponse to check for nested strings
          parsedData = deepParseResponse(result.agent_result)
        }

        console.log('[StepperView] Parsed agent data:', parsedData)
        console.log('[StepperView] Has extracted_fields?', Array.isArray(parsedData?.extracted_fields))

        // Validate that we got meaningful data
        if (!parsedData || (typeof parsedData === 'object' && Object.keys(parsedData).length === 0)) {
          throw new Error('Parsed data is empty or invalid')
        }

        // Additional check: if parsedData only has a 'summary' field and summary contains JSON,
        // try to parse the summary
        if (parsedData.summary && !parsedData.extracted_fields && typeof parsedData.summary === 'string') {
          if (parsedData.summary.includes('```json') || parsedData.summary.includes('extracted_fields')) {
            console.log('[StepperView] Summary field contains JSON, attempting to parse')
            const reparsed = extractJsonFromString(parsedData.summary)
            if (reparsed && (reparsed.extracted_fields || reparsed.verdict !== undefined)) {
              console.log('[StepperView] Successfully parsed JSON from summary field')
              parsedData = reparsed
            }
          }
        }

        // Final validation: ensure we have extracted_fields for steps 2-5
        if (currentStep >= 2 && currentStep <= 5) {
          if (!Array.isArray(parsedData?.extracted_fields)) {
            console.error('[StepperView] Missing extracted_fields array for step', currentStep)
            console.error('[StepperView] Parsed data keys:', Object.keys(parsedData))
            // Try one more deep scan of all string fields
            for (const [key, value] of Object.entries(parsedData)) {
              if (typeof value === 'string' && (value.includes('extracted_fields') || value.includes('```json'))) {
                console.log(`[StepperView] Found potential JSON in field '${key}', attempting emergency parse`)
                const emergencyParse = extractJsonFromString(value)
                if (emergencyParse?.extracted_fields) {
                  console.log('[StepperView] Emergency parse successful!')
                  parsedData = emergencyParse
                  break
                }
              }
            }
          }
        }
      } catch (err) {
        console.error('[StepperView] Failed to parse agent result:', err)
        // Last resort: try to extract JSON from string one more time
        if (typeof result.agent_result === 'string') {
          const lastAttempt = extractJsonFromString(result.agent_result)
          if (lastAttempt) {
            console.log('[StepperView] Last attempt parsing succeeded')
            parsedData = lastAttempt
          } else {
            parsedData = { summary: result.agent_result }
          }
        } else {
          parsedData = { summary: JSON.stringify(result.agent_result) }
        }
      }

      // Check if the response contains an error from the agent
      if (parsedData?.error) {
        setError(parsedData.error?.message ?? JSON.stringify(parsedData.error))
        setProcessing(false)
        setActiveAgentId(null)
        setProcessingStep('idle')
        return
      }

      // Ensure we have valid data before storing
      if (!parsedData || (typeof parsedData === 'object' && Object.keys(parsedData).length === 0)) {
        setError('Agent returned empty response')
        setProcessing(false)
        setActiveAgentId(null)
        setProcessingStep('idle')
        return
      }

      // Store locally immediately so the UI shows results right away (include OCR text for display)
      const dataWithOcr = { ...parsedData, ocr_text: ocrTextByStep[currentStep] || '' }
      setLocalResults((prev) => ({ ...prev, [currentStep]: dataWithOcr }))

      // Pass complete data to parent
      onStepComplete(currentStep, dataWithOcr, file.name)

      // Show hint and auto-advance to next step
      setShowNextStepHint(true)

      setFile(null)
      setOcrData(null)
      if (fileInputRef.current) fileInputRef.current.value = ''

      // Auto-advance to next step after a countdown (only for steps 1-5)
      if (currentStep < 6) {
        let countdown = 3
        setAutoAdvanceCountdown(countdown)
        autoAdvanceIntervalRef.current = setInterval(() => {
          countdown -= 1
          setAutoAdvanceCountdown(countdown)
          if (countdown <= 0) {
            clearInterval(autoAdvanceIntervalRef.current!)
            autoAdvanceIntervalRef.current = null
          }
        }, 1000)
        autoAdvanceTimerRef.current = setTimeout(() => {
          setCurrentStep((prev) => Math.min(prev + 1, 6))
          setFile(null)
          setError(null)
          setOcrData(null)
          setProcessingStep('idle')
          setShowNextStepHint(false)
          setAutoAdvanceCountdown(null)
        }, 3000)
      }
    } catch (err: any) {
      setError(err?.message ?? 'An unexpected error occurred.')
    } finally {
      setProcessing(false)
      setProcessingStepNumber(null)
      setActiveAgentId(null)
      setProcessingStep('idle')
    }
  }

  const clearAutoAdvance = () => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current)
      autoAdvanceTimerRef.current = null
    }
    if (autoAdvanceIntervalRef.current) {
      clearInterval(autoAdvanceIntervalRef.current)
      autoAdvanceIntervalRef.current = null
    }
    setAutoAdvanceCountdown(null)
  }

  const handleNext = () => {
    // Don't allow navigation if currently processing
    if (processing) {
      console.warn('[handleNext] Cannot navigate - processing in progress')
      return
    }

    // Don't allow navigation if current step is not completed
    if (!currentResult?.extracted_data) {
      console.warn('[handleNext] Cannot navigate - current step not completed')
      return
    }

    clearAutoAdvance()
    if (currentStep < 6) setCurrentStep(currentStep + 1)
    setFile(null)
    setError(null)
    setOcrData(null)
    setProcessingStep('idle')
    setShowNextStepHint(false)
  }

  const handleFinalAssessment = async () => {
    setProcessing(true)
    setProcessingStepNumber(6)
    setError(null)
    setActiveAgentId(STEPS[5].agentId) // Step 6 agent

    try {
      // Check which steps are completed — use localResults state first, fall back to localStorage
      const storageKey = getStorageKey()
      let storedLocalResults: Record<number, any> = { ...localResults }

      // Merge with any persisted data in localStorage that may not be in state yet
      try {
        const raw = localStorage.getItem(storageKey)
        if (raw) {
          const persisted = JSON.parse(raw)
          if (persisted.localResults) {
            storedLocalResults = { ...persisted.localResults, ...storedLocalResults }
          }
        }
      } catch {}

      // Also merge persisted OCR text
      const mergedOcrText: Record<number, string> = { ...ocrTextByStep }
      try {
        const raw = localStorage.getItem(storageKey)
        if (raw) {
          const persisted = JSON.parse(raw)
          if (persisted.ocrTextByStep) {
            Object.assign(mergedOcrText, persisted.ocrTextByStep)
          }
        }
      } catch {}

      // Find which steps 1-5 are missing
      const missingSteps: number[] = []
      for (let i = 1; i <= 5; i++) {
        if (!storedLocalResults[i]) missingSteps.push(i)
      }

      if (missingSteps.length > 0) {
        setError(`Steps ${missingSteps.join(', ')} not completed. Please complete all steps 1-5 before generating final assessment.`)
        setProcessing(false)
        setActiveAgentId(null)
        return
      }

      // Build OCR data for each step.
      // Use ocr_text if available; fall back to the stringified extracted agent data.
      const ocrDataByStep: Record<number, any> = {}
      for (let i = 1; i <= 5; i++) {
        const stepResult = storedLocalResults[i]
        const ocrText = mergedOcrText[i] || stepResult?.ocr_text || ''

        // Content to send: prefer raw OCR text, fall back to agent extracted data as JSON string
        const content = ocrText || JSON.stringify(stepResult, null, 2)

        ocrDataByStep[i] = {
          status: 'success',
          filename: `step_${i}.pdf`,
          data: {
            status: 'success',
            data: {
              '1': {
                page: 1,
                content,
              },
            },
          },
        }
      }

      const result = await processFinalAssessment(ocrDataByStep)

      if (!result.success) {
        setError(result.error || 'Final assessment failed')
        setProcessing(false)
        setActiveAgentId(null)
        return
      }

      const html = result.html || ''
      setFinalAssessmentHtml(html)
      setShowAssessmentModal(true)

      // Mark step 6 as complete — store HTML so it survives re-renders
      setLocalResults((prev) => ({ ...prev, [6]: { assessment_complete: true, html } }))
      onStepComplete(6, { assessment_complete: true, html }, 'final_assessment')
      setShowNextStepHint(true)
    } catch (err: any) {
      setError(err?.message ?? 'An unexpected error occurred.')
    } finally {
      setProcessing(false)
      setProcessingStepNumber(null)
      setActiveAgentId(null)
    }
  }

  const handlePrev = () => {
    clearAutoAdvance()
    if (currentStep > 1) setCurrentStep(currentStep - 1)
    setFile(null)
    setError(null)
    setOcrData(null)
    setProcessingStep('idle')
    setShowNextStepHint(false)
  }

  // Helper function to flatten nested objects into key-value pairs
  const flattenObject = (obj: any, prefix = ''): { key: string; value: any }[] => {
    const result: { key: string; value: any }[] = []

    Object.entries(obj).forEach(([key, value]) => {
      const fullKey = prefix ? `${prefix}.${key}` : key

      if (value === null || value === undefined) {
        result.push({ key: fullKey, value: 'N/A' })
      } else if (typeof value === 'object' && !Array.isArray(value)) {
        // Recursively flatten nested objects
        result.push(...flattenObject(value, fullKey))
      } else if (Array.isArray(value)) {
        // Handle arrays
        if (value.length === 0) {
          result.push({ key: fullKey, value: '[]' })
        } else if (typeof value[0] === 'object') {
          // Array of objects - will be handled separately
          result.push({ key: fullKey, value: value })
        } else {
          // Array of primitives
          result.push({ key: fullKey, value: value.join(', ') })
        }
      } else {
        // Primitive value
        result.push({ key: fullKey, value: String(value) })
      }
    })

    return result
  }

  // Helper to check if an object has any non-null values
  const hasNonNullValues = (obj: any): boolean => {
    if (!obj || typeof obj !== 'object') return false
    return Object.values(obj).some(val => {
      if (val === null || val === undefined || val === '') return false
      if (typeof val === 'object') return hasNonNullValues(val)
      return true
    })
  }

  // Helper to render nested sections for ATE Forms
  const renderATESection = (title: string, data: any) => {
    if (!data || !hasNonNullValues(data)) return null

    // Handle additional_locations array specially
    if (Array.isArray(data)) {
      const nonEmptyLocations = data.filter(hasNonNullValues)
      if (nonEmptyLocations.length === 0) return null

      return (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">{title}</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  {Object.keys(nonEmptyLocations[0] || {}).map((col, ci) => (
                    <TableHead key={ci} className="text-xs">
                      {col.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {nonEmptyLocations.map((item: any, ri: number) => (
                  <TableRow key={ri}>
                    {Object.values(item).map((val: any, ci: number) => (
                      <TableCell key={ci} className="text-sm whitespace-pre-wrap">
                        {val === null || val === undefined || val === '' ? 'N/A' : String(val)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )
    }

    // Handle nested objects (like title with mr/mrs/miss/ms)
    if (typeof data === 'object' && !Array.isArray(data)) {
      return (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">{title}</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%]">Field</TableHead>
                  <TableHead>Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(data).map(([key, value], i) => {
                  if (value === null || value === undefined) return null
                  return (
                    <TableRow key={i}>
                      <TableCell className="text-xs font-medium">
                        {key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                      </TableCell>
                      <TableCell className="text-sm whitespace-pre-wrap">
                        {typeof value === 'boolean' ? (
                          <Badge variant={value ? 'default' : 'secondary'}>
                            {value ? 'Yes' : 'No'}
                          </Badge>
                        ) : typeof value === 'object' ? (
                          JSON.stringify(value)
                        ) : (
                          String(value)
                        )}
                      </TableCell>
                    </TableRow>
                  )
                }).filter(Boolean)}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )
    }

    return null
  }

  const renderResults = (rawData: any, stepNum: number) => {
    console.log(`[renderResults] Step ${stepNum} - Raw data:`, rawData)

    if (!rawData || (typeof rawData === 'object' && Object.keys(rawData).length === 0)) {
      console.warn(`[renderResults] Step ${stepNum} - No data or empty object`)
      return null
    }

    // Extract OCR text if present
    const ocrText = rawData?.ocr_text || ocrTextByStep[stepNum] || ''

    // Deep-parse to handle { text: "```json..." } and other wrappers from DB
    let data = deepParseResponse(rawData)
    console.log(`[renderResults] Step ${stepNum} - Parsed data:`, data)

    if (!data || (typeof data === 'object' && Object.keys(data).length === 0)) {
      console.warn(`[renderResults] Step ${stepNum} - No parsed data`)
      return null
    }

    // Additional safety check: if data has fields that look like raw JSON strings, try parsing them
    // This catches cases where the entire response is stored as a summary string
    if (typeof data === 'object' && data !== null) {
      for (const [key, value] of Object.entries(data)) {
        if (typeof value === 'string') {
          const val = value.trim()
          // Check for markdown-wrapped JSON OR any string that looks like a JSON object with extracted_fields
          if (val.startsWith('```json') || val.startsWith('```') ||
              (val.startsWith('{') && (val.includes('"extracted_fields"') || val.includes('"verdict"')))) {
            console.log(`[renderResults] Found JSON string in field '${key}', attempting to parse`)
            const parsed = extractJsonFromString(val)
            if (parsed) {
              if (parsed.extracted_fields || parsed.verdict !== undefined) {
                console.log(`[renderResults] Replacing data with parsed content from '${key}' field`)
                data = parsed
                break
              }
            }
          }
        }
      }
    }

    // Special handling for MOJ check - sometimes summary contains JSON string
    if (stepNum === 3) {
      console.log(`[renderResults] Step 3 (MOJ) - Data before special handling:`, data)

      if (typeof data.summary === 'string' && data.summary.includes('{')) {
        try {
          const parsedSummary = extractJsonFromString(data.summary)
          if (parsedSummary && (parsedSummary.verdict || parsedSummary.extracted_fields)) {
            console.log('[renderResults] Step 3 - Parsed JSON from summary field:', parsedSummary)
            // Merge parsed summary data with existing data
            data = { ...data, ...parsedSummary }
          }
        } catch (e) {
          console.warn('[renderResults] Step 3 - Failed to parse summary as JSON:', e)
        }
      }

      // Ensure MOJ verdict fields are present
      if (!data.verdict && !data.is_listed && data.extracted_fields) {
        console.log('[renderResults] Step 3 - Missing verdict fields, checking extracted_fields')
        // Try to extract verdict from extracted_fields if present
        const verdictField = data.extracted_fields.find((f: any) =>
          f.field_name?.toLowerCase().includes('verdict') ||
          f.field_name?.toLowerCase().includes('result')
        )
        if (verdictField) {
          data.verdict = verdictField.field_value
          data.is_listed = verdictField.field_value?.toLowerCase().includes('found') ||
                          verdictField.field_value?.toLowerCase().includes('listed')
          console.log('[renderResults] Step 3 - Extracted verdict from fields:', data.verdict)
        }
      }

      console.log(`[renderResults] Step 3 - Final data after processing:`, data)
    }

    // For step 2 (Interim Report OCR): if summary contains the full JSON (fallback storage path),
    // extract the extracted_fields from it
    if (stepNum === 2 && !Array.isArray(data?.extracted_fields)) {
      const candidate = data?.summary || data?.response || data?.text || data?.message
      if (typeof candidate === 'string' && candidate.includes('extracted_fields')) {
        const parsed = extractJsonFromString(candidate)
        if (parsed?.extracted_fields) {
          console.log('[renderResults] Step 2 - Recovered extracted_fields from string field')
          data = { ...parsed, ocr_text: data?.ocr_text }
        }
      }
      // Also check if the whole rawData was stored as a JSON string in any top-level key
      if (!Array.isArray(data?.extracted_fields)) {
        for (const val of Object.values(data || {})) {
          if (typeof val === 'string' && val.includes('"extracted_fields"')) {
            const parsed = extractJsonFromString(val)
            if (parsed?.extracted_fields) {
              console.log('[renderResults] Step 2 - Recovered extracted_fields from nested string')
              data = { ...parsed, ocr_text: data?.ocr_text }
              break
            }
          }
        }
      }
    }

    // For MOJ (step 3), show verdict badge if present
    const isListed = data?.is_listed === true || data?.is_listed === 'true'
    const hasMojVerdict = stepNum === 3 && (data?.verdict || data?.is_listed !== undefined)

    // Handle extracted_fields array specially (common pattern in responses)
    const hasExtractedFields = Array.isArray(data?.extracted_fields) && data.extracted_fields.length > 0

    // Flatten the entire data structure (excluding extracted_fields, ocr_text, and MOJ-specific fields)
    const dataWithoutSpecialFields = { ...data }
    delete dataWithoutSpecialFields.extracted_fields
    delete dataWithoutSpecialFields.ocr_text

    // For MOJ check (step 3), also exclude verdict, is_listed, and summary from the flattened data
    // since they're displayed separately
    if (stepNum === 3) {
      delete dataWithoutSpecialFields.verdict
      delete dataWithoutSpecialFields.is_listed
      delete dataWithoutSpecialFields.summary
    }

    const flattenedData = flattenObject(dataWithoutSpecialFields)

    // Separate primitive values from arrays
    // Filter out any fields that contain raw JSON strings (starts with ```json or looks like JSON)
    const primitiveFields = flattenedData.filter(item => {
      if (Array.isArray(item.value)) return false

      // Check if value looks like raw JSON that failed to parse
      if (typeof item.value === 'string') {
        const val = item.value.trim()
        // If it looks like markdown-wrapped JSON or raw JSON structure, skip it
        if (val.startsWith('```json') ||
            val.startsWith('```') ||
            (val.startsWith('{') && val.includes('"extracted_fields"')) ||
            (val.startsWith('{') && val.includes('"field_name"'))) {
          console.warn(`[renderResults] Filtering out raw JSON field: ${item.key}`)
          return false
        }
      }

      return true
    })
    const arrayFields = flattenedData.filter(item => Array.isArray(item.value))

    return (
      <div className="space-y-4">
        {/* OCR Text (Before Agent Parsing) */}
        {ocrText && (
          <Collapsible defaultOpen={false}>
            <Card className="bg-muted/30">
              <CollapsibleTrigger asChild>
                <CardHeader className="pb-2 cursor-pointer hover:bg-muted/20 transition-colors">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      📄 Raw OCR Text (Before Agent Formatting)
                    </CardTitle>
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 data-[state=open]:rotate-180" />
                  </div>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="pt-0 pb-3">
                  <div className="rounded-md bg-card border border-border p-3 max-h-[200px] overflow-y-auto">
                    <pre className="text-xs text-foreground whitespace-pre-wrap font-mono leading-relaxed">
                      {ocrText}
                    </pre>
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        )}

        {/* Agent Formatted Response */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              🤖 Agent Formatted Response
            </span>
          </div>

          {hasMojVerdict && (
            <div className="flex items-center gap-3">
              <Badge variant={isListed ? 'destructive' : 'default'} className="text-base px-4 py-1.5">
                {isListed ? 'Items Found' : 'Nothing Listed'}
              </Badge>
              {data?.verdict && <span className="text-sm text-muted-foreground">{data.verdict}</span>}
            </div>
          )}

          {/* Step 1: ATE Forms - Custom Renderer */}
          {stepNum === 1 && (
            <>
              {data?.section_1_company_details && renderATESection('Section 1: Company Details', {
                ...data.section_1_company_details,
                additional_locations: undefined // Handle separately
              })}
              {data?.section_1_company_details?.additional_locations &&
                renderATESection('Additional Locations', data.section_1_company_details.additional_locations)}
              {data?.ate_coordinator_details && renderATESection('ATE Coordinator Details', data.ate_coordinator_details)}
              {data?.section_2_privacy_statement_and_declaration &&
                renderATESection('Section 2: Privacy Statement and Declaration', data.section_2_privacy_statement_and_declaration)}
              {data?.section_2_declaration_agreement &&
                renderATESection('Section 2: Declaration Agreement', data.section_2_declaration_agreement)}
              {data?.section_2_ate_coordinator_signature_and_date &&
                renderATESection('Section 2: ATE Coordinator Signature and Date', data.section_2_ate_coordinator_signature_and_date)}
            </>
          )}

          {/* Step 3: MOJ Check - Smart Renderer */}
          {stepNum === 3 && hasExtractedFields && (() => {
            const fields: Array<{ field_name: string; field_value: string }> = data.extracted_fields

            // Separate convictions from general info fields
            const convictionFields = fields.filter(f => /^Conviction\s+\d+/i.test(f.field_name))
            const noteFields = fields.filter(f => /^Note\s+\d+/i.test(f.field_name))
            const infoFields = fields.filter(f => !(/^Conviction\s+\d+/i.test(f.field_name)) && !(/^Note\s+\d+/i.test(f.field_name)) && !f.field_name.startsWith('Page Number'))

            // Group convictions by number
            const convictionGroups: Record<string, Array<{ field_name: string; field_value: string }>> = {}
            for (const f of convictionFields) {
              const match = f.field_name.match(/^Conviction\s+(\d+)/i)
              if (match) {
                const num = match[1]
                if (!convictionGroups[num]) convictionGroups[num] = []
                convictionGroups[num].push(f)
              }
            }

            return (
              <div className="space-y-3">
                {/* Document Info */}
                {infoFields.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2 bg-muted/30">
                      <CardTitle className="text-sm font-semibold">Document Information</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[40%] text-xs">Field</TableHead>
                            <TableHead className="text-xs">Value</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {infoFields.map((f, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-xs font-medium">{f.field_name}</TableCell>
                              <TableCell className="text-sm whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}

                {/* Convictions */}
                {Object.keys(convictionGroups).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-destructive uppercase tracking-wider">
                      Criminal Convictions ({Object.keys(convictionGroups).length} found)
                    </p>
                    {Object.entries(convictionGroups).map(([num, fields]) => (
                      <Card key={num} className="border-destructive/20">
                        <CardHeader className="pb-2 bg-destructive/5">
                          <CardTitle className="text-sm font-semibold text-destructive">Conviction #{num}</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                          <Table>
                            <TableBody>
                              {fields.map((f, i) => {
                                const subLabel = f.field_name.replace(/^Conviction\s+\d+\s*/i, '')
                                return (
                                  <TableRow key={i}>
                                    <TableCell className="text-xs font-medium w-[40%] text-muted-foreground">{subLabel}</TableCell>
                                    <TableCell className="text-sm whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                                  </TableRow>
                                )
                              })}
                            </TableBody>
                          </Table>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}

                {/* Notes — collapsed by default */}
                {noteFields.length > 0 && (
                  <Collapsible defaultOpen={false}>
                    <Card className="bg-muted/20">
                      <CollapsibleTrigger asChild>
                        <CardHeader className="pb-2 cursor-pointer hover:bg-muted/30 transition-colors">
                          <div className="flex items-center justify-between">
                            <CardTitle className="text-xs font-medium text-muted-foreground">Important Notes ({noteFields.length})</CardTitle>
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          </div>
                        </CardHeader>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <CardContent className="p-0">
                          <Table>
                            <TableBody>
                              {noteFields.map((f, i) => (
                                <TableRow key={i}>
                                  <TableCell className="text-xs font-medium w-[15%] text-muted-foreground align-top pt-3">{f.field_name}</TableCell>
                                  <TableCell className="text-xs whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </CardContent>
                      </CollapsibleContent>
                    </Card>
                  </Collapsible>
                )}
              </div>
            )
          })()}

          {/* Generic Renderer for Steps 2, 4, 5 */}
          {stepNum !== 1 && stepNum !== 3 && (
            <>
              {/* Extracted Fields Table (for steps with extracted_fields) */}
              {hasExtractedFields && (() => {
                // For step 2 (Interim Report OCR), group fields by category/subcategory
                if (stepNum === 2) {
                  // Split into sections: identify category headers, subcategory headers, and regular fields
                  const fields = data.extracted_fields
                  const sections: Array<{ category?: string; subcategory?: string; fields: any[] }> = []
                  let currentCategory = ''
                  let currentSubcategory = ''
                  let currentFields: any[] = []

                  const flushSection = () => {
                    if (currentFields.length > 0) {
                      sections.push({ category: currentCategory, subcategory: currentSubcategory, fields: currentFields })
                      currentFields = []
                    }
                  }

                  fields.forEach((field: any) => {
                    const name = field.field_name || ''
                    if (name === 'Competency Category') {
                      flushSection()
                      currentCategory = field.field_value || ''
                      currentSubcategory = ''
                    } else if (name === 'Competency Sub-category') {
                      flushSection()
                      currentSubcategory = field.field_value || ''
                    } else if (name === 'Section 1 Header' || name === 'Section 2 Header' || name === 'Section 3 Header' || name === 'Section 4 Header' || name === 'Section 5 Header') {
                      flushSection()
                      currentSubcategory = field.field_value || name
                    } else {
                      currentFields.push(field)
                    }
                  })
                  flushSection()

                  return (
                    <div className="space-y-4">
                      {sections.map((section, si) => {
                        if (section.fields.length === 0) return null

                        // Check if this section has "Description" + "Initial" paired fields (competency table)
                        const isCompetencySection = section.fields.some((f: any) =>
                          f.field_name?.includes('Description') || f.field_name?.includes('Initial')
                        )

                        if (isCompetencySection) {
                          // Pair up Description and Initial fields
                          const pairs: Array<{ code: string; description: string; initial: string }> = []
                          for (let i = 0; i < section.fields.length; i++) {
                            const f = section.fields[i]
                            const name = f.field_name || ''
                            if (name.includes('Description')) {
                              const code = name.replace(' Description', '')
                              const nextField = section.fields[i + 1]
                              const initial = (nextField?.field_name?.includes('Initial')) ? (nextField.field_value || '') : ''
                              if (nextField?.field_name?.includes('Initial')) i++
                              pairs.push({ code, description: f.field_value || '', initial })
                            }
                          }

                          return (
                            <Card key={si} className="overflow-hidden">
                              <CardHeader className="pb-2 bg-muted/30">
                                <div className="space-y-0.5">
                                  {section.category && (
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{section.category}</p>
                                  )}
                                  <CardTitle className="text-sm font-semibold">{section.subcategory || 'Competencies'}</CardTitle>
                                </div>
                              </CardHeader>
                              <CardContent className="p-0">
                                <Table>
                                  <TableHeader>
                                    <TableRow className="bg-muted/10">
                                      <TableHead className="w-[100px] text-xs">Code</TableHead>
                                      <TableHead className="text-xs">Description</TableHead>
                                      <TableHead className="w-[80px] text-xs text-center">Initials</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {pairs.map((pair, pi) => (
                                      <TableRow key={pi}>
                                        <TableCell className="text-xs font-mono font-medium text-muted-foreground">{pair.code}</TableCell>
                                        <TableCell className="text-sm">{pair.description}</TableCell>
                                        <TableCell className="text-center">
                                          {pair.initial ? (
                                            <Badge variant="default" className="text-xs font-mono">{pair.initial}</Badge>
                                          ) : (
                                            <span className="text-muted-foreground text-xs">—</span>
                                          )}
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </CardContent>
                            </Card>
                          )
                        }

                        // Regular section - show as key/value table
                        return (
                          <Card key={si} className="overflow-hidden">
                            {section.subcategory && (
                              <CardHeader className="pb-2 bg-muted/30">
                                <CardTitle className="text-sm font-semibold">{section.subcategory}</CardTitle>
                              </CardHeader>
                            )}
                            <CardContent className="p-0">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="w-[40%] text-xs">Field</TableHead>
                                    <TableHead className="text-xs">Value</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {section.fields.map((field: any, fi: number) => (
                                    <TableRow key={fi}>
                                      <TableCell className="text-xs font-medium">{field.field_name || `Field ${fi + 1}`}</TableCell>
                                      <TableCell className="text-sm whitespace-pre-wrap">{field.field_value || 'N/A'}</TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  )
                }

                // Step 4: Prior Experience — smart grouped renderer
                if (stepNum === 4) {
                  const fields: Array<{ field_name: string; field_value: string }> = data.extracted_fields

                  // Group fields by employment block — detect patterns like "Company Name", "Job Title" etc.
                  // Employment starts at a "Company Name" field
                  const employmentGroups: Array<{ title: string; fields: typeof fields }> = []
                  const generalFields: typeof fields = []
                  let currentGroup: typeof fields | null = null

                  // Key field names that signal the start of an employment entry
                  const employmentStartKeys = ['company name', 'employer', 'organization', 'organisation']

                  for (const f of fields) {
                    const nameLower = (f.field_name || '').toLowerCase()
                    if (employmentStartKeys.some(k => nameLower.includes(k))) {
                      currentGroup = [f]
                      employmentGroups.push({ title: f.field_value || 'Employment', fields: currentGroup })
                    } else if (currentGroup) {
                      currentGroup.push(f)
                    } else {
                      generalFields.push(f)
                    }
                  }

                  // If no grouping found, show flat table
                  const hasGroups = employmentGroups.length > 0

                  return (
                    <div className="space-y-3">
                      {/* General fields (before first employment block) */}
                      {generalFields.length > 0 && (
                        <Card>
                          <CardHeader className="pb-2 bg-muted/30">
                            <CardTitle className="text-sm font-semibold">Document Details</CardTitle>
                          </CardHeader>
                          <CardContent className="p-0">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="w-[40%] text-xs">Field</TableHead>
                                  <TableHead className="text-xs">Value</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {generalFields.map((f, i) => (
                                  <TableRow key={i}>
                                    <TableCell className="text-xs font-medium">{f.field_name}</TableCell>
                                    <TableCell className="text-sm whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </CardContent>
                        </Card>
                      )}

                      {/* Employment groups */}
                      {hasGroups && employmentGroups.map((group, gi) => (
                        <Card key={gi} className="overflow-hidden">
                          <CardHeader className="pb-2 bg-muted/30">
                            <div className="flex items-center gap-2">
                              <div className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">{gi + 1}</div>
                              <CardTitle className="text-sm font-semibold">{group.title}</CardTitle>
                            </div>
                          </CardHeader>
                          <CardContent className="p-0">
                            <Table>
                              <TableBody>
                                {group.fields.slice(1).map((f, i) => (
                                  <TableRow key={i}>
                                    <TableCell className="text-xs font-medium w-[35%] text-muted-foreground">{f.field_name}</TableCell>
                                    <TableCell className="text-sm whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </CardContent>
                        </Card>
                      ))}

                      {/* Fallback flat table if no groups were detected */}
                      {!hasGroups && (
                        <Card>
                          <CardHeader className="pb-2 bg-muted/30">
                            <CardTitle className="text-sm font-semibold">Extracted Fields</CardTitle>
                          </CardHeader>
                          <CardContent className="p-0">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="w-[40%] text-xs">Field Name</TableHead>
                                  <TableHead className="text-xs">Value</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {fields.map((f, i) => (
                                  <TableRow key={i}>
                                    <TableCell className="text-xs font-medium">{f.field_name || `Field ${i + 1}`}</TableCell>
                                    <TableCell className="text-sm whitespace-pre-wrap">{f.field_value || 'N/A'}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </CardContent>
                        </Card>
                      )}
                    </div>
                  )
                }

                // Default flat table for step 5
                return (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Extracted Fields</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[40%]">Field Name</TableHead>
                            <TableHead>Field Value</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.extracted_fields.map((field: any, i: number) => (
                            <TableRow key={i}>
                              <TableCell className="text-xs font-medium">
                                {field.field_name || field.name || `Field ${i + 1}`}
                              </TableCell>
                              <TableCell className="text-sm whitespace-pre-wrap">
                                {field.field_value || field.value || 'N/A'}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )
              })()}

              {/* Other Primitive Fields */}
              {primitiveFields.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">Additional Data</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[40%]">Field</TableHead>
                          <TableHead>Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {primitiveFields.map((item, i) => (
                          <TableRow key={i}>
                            <TableCell className="text-xs font-medium">
                              {item.key.replace(/_/g, ' ').replace(/\./g, ' › ').replace(/\b\w/g, (c) => c.toUpperCase())}
                            </TableCell>
                            <TableCell className="text-sm whitespace-pre-wrap">
                              {typeof item.value === 'boolean' ? (
                                <Badge variant={item.value ? 'default' : 'secondary'}>
                                  {item.value ? 'Yes' : 'No'}
                                </Badge>
                              ) : (
                                String(item.value)
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}

              {/* Array Fields (experiences, dates, etc.) */}
              {arrayFields.map((arr, ai) => {
                // Filter out arrays with all null values
                const nonEmptyItems = arr.value.filter(hasNonNullValues)
                if (nonEmptyItems.length === 0) return null

                return (
                  <div key={ai} className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {arr.key.replace(/_/g, ' ').replace(/\./g, ' › ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </p>
                    <Card>
                      <CardContent className="p-0">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              {Object.keys(nonEmptyItems[0] || {}).map((col, ci) => (
                                <TableHead key={ci}>{col.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</TableHead>
                              ))}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {nonEmptyItems.map((item: any, ri: number) => (
                              <TableRow key={ri}>
                                {Object.values(item).map((val: any, ci: number) => (
                                  <TableCell key={ci} className="text-sm whitespace-pre-wrap">
                                    {val === null ? 'N/A' : typeof val === 'object' ? JSON.stringify(val) : String(val)}
                                  </TableCell>
                                ))}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  </div>
                )
              })}
            </>
          )}

          {/* Summary (for all steps) */}
          {data?.summary && typeof data.summary === 'string' && !data.summary.includes('```json') && (() => {
            const summaryText: string = data.summary
            // Detect raw OCR dump: very long text with lots of underscores or blank lines
            const isRawDump = summaryText.length > 800 || (summaryText.split('\n').filter((l: string) => l.trim() === '' || l.trim() === '_').length > 10)

            if (isRawDump) {
              // Show it collapsed in a "Raw OCR Fallback" section
              return (
                <Collapsible defaultOpen={false}>
                  <Card className="bg-muted/20">
                    <CollapsibleTrigger asChild>
                      <CardHeader className="pb-2 cursor-pointer hover:bg-muted/30 transition-colors">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                            Raw Extracted Text (collapsed)
                          </CardTitle>
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </CardHeader>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <CardContent className="pt-0 pb-3">
                        <pre className="text-xs text-foreground whitespace-pre-wrap font-mono leading-relaxed max-h-[200px] overflow-y-auto">
                          {summaryText}
                        </pre>
                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              )
            }

            return (
              <div className="rounded-lg bg-muted/30 p-3">
                <p className="text-[10px] uppercase text-muted-foreground tracking-wider mb-1">Summary</p>
                {renderMarkdown(summaryText)}
              </div>
            )
          })()}
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-hidden flex flex-col">
      <div className="px-6 pt-6 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={onBack} className="gap-1"><ChevronLeft className="h-4 w-4" /> Back</Button>
            <Separator orientation="vertical" className="h-5" />
            <h2 className="text-base font-semibold text-foreground">{session?.candidate_name ?? 'Candidate'}</h2>
          </div>
          <Badge variant="secondary" className="capitalize">{session?.status ?? 'in_progress'}</Badge>
        </div>

        <div className="flex items-center justify-between px-2">
          {STEPS.map((step, i) => {
            const isCompleted = safeResults.some((r) => Number(r?.step_number) === step.num) || !!localResults[step.num]
            const isCurrent = step.num === currentStep

            // Can only navigate to completed steps or current step, and not during processing
            const canNavigate = (isCompleted || isCurrent) && !processing

            const handleStepClick = () => {
              if (!canNavigate) {
                console.warn(`[Stepper] Cannot navigate to step ${step.num} - ${processing ? 'processing in progress' : 'step not completed'}`)
                return
              }
              clearAutoAdvance()
              setCurrentStep(step.num)
              setFile(null)
              setError(null)
              setOcrData(null)
              setProcessingStep('idle')
              setShowNextStepHint(false)
            }

            return (
              <div key={step.num} className="flex items-center flex-1">
                <button
                  onClick={handleStepClick}
                  disabled={!canNavigate}
                  className={`flex flex-col items-center gap-1.5 group ${canNavigate ? 'cursor-pointer hover:opacity-80' : 'cursor-not-allowed opacity-50'}`}
                >
                  <div className="relative">
                    {/* Circular spinner ring for current step */}
                    {isCurrent && (
                      <svg
                        className="absolute inset-0 -m-1 w-10 h-10 animate-spin"
                        viewBox="0 0 40 40"
                        fill="none"
                        style={{ animationDuration: '2s' }}
                      >
                        <circle
                          cx="20" cy="20" r="18"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeDasharray="70 42"
                          className={isCompleted ? 'text-green-400' : 'text-primary'}
                          opacity="0.8"
                        />
                      </svg>
                    )}
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${isCompleted ? 'bg-green-100 text-green-700 border-2 border-green-300' : isCurrent ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                      {isCompleted ? <Check className="h-4 w-4" /> : step.num}
                    </div>
                  </div>
                  <span className={`text-[10px] font-medium ${isCurrent ? 'text-foreground' : 'text-muted-foreground'}`}>{step.name}</span>
                </button>
                {i < STEPS.length - 1 && <div className={`flex-1 h-0.5 mx-2 mt-[-14px] ${isCompleted ? 'bg-green-300' : 'bg-border'}`} />}
              </div>
            )
          })}
        </div>
      </div>

      <Separator />

      <ScrollArea className="flex-1">
        <div className="p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium">
                    {currentStep === 6 ? 'Final Assessment' : `Document Ready - Step ${currentStep}: ${stepConfig?.name ?? ''}`}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {currentStep === 6 ? (
                    // Step 6: Final Assessment UI — auto-generates on arrival
                    <div className="space-y-4">
                      {!currentResult?.extracted_data && !isCurrentStepProcessing && !error && (
                        <div className="border-2 border-blue-200 bg-blue-50 rounded-xl p-6 text-center">
                          <Loader2 className="h-10 w-10 text-blue-600 mx-auto mb-3 animate-spin" />
                          <p className="text-sm font-medium text-blue-700 mb-2">Preparing Assessment...</p>
                          <p className="text-xs text-blue-600">Starting automatically in a moment</p>
                        </div>
                      )}

                      {isCurrentStepProcessing && (
                        <div className="border-2 border-blue-200 bg-blue-50 rounded-xl p-6 text-center">
                          <Loader2 className="h-10 w-10 text-blue-500 mx-auto mb-3 animate-spin" />
                          <p className="text-sm font-medium text-blue-700 mb-1">Generating Assessment</p>
                          <p className="text-xs text-blue-600">Analyzing all documents from steps 1–5...</p>
                        </div>
                      )}

                      {error && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                            <AlertCircle className="h-4 w-4 flex-shrink-0" />
                            <p className="text-sm">{error}</p>
                          </div>
                          <Button onClick={handleFinalAssessment} disabled={isCurrentStepProcessing} className="w-full gap-2">
                            <Sparkles className="h-4 w-4" /> Retry Assessment
                          </Button>
                        </div>
                      )}

                      {currentResult?.extracted_data && (
                        <div className="space-y-3">
                          <div className="border-2 border-green-200 bg-green-50 rounded-xl p-5 text-center">
                            <Check className="h-8 w-8 text-green-600 mx-auto mb-2" />
                            <p className="text-sm font-medium text-green-700">Assessment Generated!</p>
                          </div>
                          <Button onClick={() => {
                            if (!finalAssessmentHtml && currentResult?.extracted_data?.html) {
                              setFinalAssessmentHtml(currentResult.extracted_data.html)
                            }
                            setShowAssessmentModal(true)
                          }} className="w-full gap-2">
                            <FileText className="h-4 w-4" /> View Assessment Report
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    // Steps 1-5: File Upload UI
                    <>
                      {!file ? (
                        <div
                          onDrop={handleDrop}
                          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                          onDragLeave={() => setDragOver(false)}
                          onClick={() => fileInputRef.current?.click()}
                          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}
                        >
                          <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                          <p className="text-sm font-medium text-foreground">Drop PDF here or click to browse</p>
                          <p className="text-xs text-muted-foreground mt-1">Accepts .pdf files only</p>
                        </div>
                      ) : (
                        <div className="border-2 border-green-200 bg-green-50 rounded-xl p-6 text-center">
                          <Check className="h-8 w-8 text-green-600 mx-auto mb-3" />
                          <p className="text-sm font-medium text-green-700">Document Ready</p>
                          <p className="text-xs text-green-600 mt-1">
                            {isCurrentStepProcessing ? 'Processing...' : 'Processing will start automatically'}
                          </p>
                        </div>
                      )}
                      <input ref={fileInputRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={handleFileSelect} />

                      {file && (
                        <div className="mt-3 flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-primary" />
                            <span className="text-sm font-medium truncate max-w-[200px]">{file.name}</span>
                          </div>
                          <Button variant="ghost" size="sm" onClick={() => { setFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      )}

                      {error && (
                        <div className="mt-3 flex items-center gap-2 text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                          <AlertCircle className="h-4 w-4 flex-shrink-0" />
                          <p className="text-sm">{error}</p>
                        </div>
                      )}

                      {!currentResult?.extracted_data && (
                        <Button onClick={handleExtract} disabled={!file || isCurrentStepProcessing} className="w-full mt-4 gap-2">
                          {isCurrentStepProcessing ? <><Loader2 className="h-4 w-4 animate-spin" /> Processing...</> : stepConfig?.cta ?? 'Extract Data'}
                        </Button>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            <div>
              <Card className="h-full">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium">
                    {currentStep === 6 ? 'Assessment Status' : 'Extracted Results'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isCurrentStepProcessing ? (
                    <div className="space-y-3">
                      {currentStep === 6 ? (
                        <div className="flex flex-col items-center justify-center py-8">
                          <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
                          <p className="text-sm font-medium">Generating comprehensive assessment...</p>
                          <p className="text-xs text-muted-foreground mt-1">Analyzing all documents</p>
                        </div>
                      ) : (
                        <>
                          {processingStep === 'ocr' && (
                            <div className="flex flex-col items-center justify-center py-8">
                              <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
                              <p className="text-sm font-medium">Extracting text from PDF...</p>
                              <p className="text-xs text-muted-foreground mt-1">This may take a moment for large documents</p>
                            </div>
                          )}
                          {processingStep === 'agent' && ocrData && (
                            <div className="space-y-3">
                              <div className="rounded-lg bg-green-50 border border-green-200 p-3">
                                <div className="flex items-center gap-2 text-green-700 mb-1">
                                  <Check className="h-4 w-4" />
                                  <p className="text-sm font-medium">OCR Complete</p>
                                </div>
                                <p className="text-xs text-green-600">Extracted {Object.keys(ocrData.data?.data || {}).length} pages</p>
                              </div>
                              <Skeleton className="h-10 w-full" />
                              <Skeleton className="h-10 w-full" />
                              <Skeleton className="h-10 w-3/4" />
                              <div className="flex items-center gap-2 text-sm text-muted-foreground mt-4">
                                <Loader2 className="h-4 w-4 animate-spin" /> Formatting data with AI agent...
                              </div>
                            </div>
                          )}
                          {processingStep === 'idle' && (
                            <div className="space-y-3">
                              <Skeleton className="h-10 w-full" />
                              <Skeleton className="h-10 w-full" />
                              <Skeleton className="h-10 w-3/4" />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ) : currentResult?.extracted_data ? (
                    currentStep === 6 ? (
                      <div className="rounded-lg bg-green-50 border border-green-200 p-6 text-center">
                        <Check className="h-12 w-12 text-green-600 mx-auto mb-3" />
                        <p className="text-sm font-medium text-green-700 mb-2">Assessment Complete!</p>
                        <p className="text-xs text-green-600 mb-4">
                          The final assessment report has been generated successfully.
                        </p>
                        <Button onClick={() => {
                          // Restore HTML from stored result if state was cleared
                          if (!finalAssessmentHtml && currentResult?.extracted_data?.html) {
                            setFinalAssessmentHtml(currentResult.extracted_data.html)
                          }
                          setShowAssessmentModal(true)
                        }} variant="default" size="sm" className="gap-2">
                          <FileText className="h-4 w-4" /> View Report
                        </Button>
                      </div>
                    ) : (
                      renderResults(currentResult.extracted_data, currentStep)
                    )
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p className="text-sm text-muted-foreground">
                        {currentStep === 6
                          ? 'Click "Generate Assessment" to create the final report'
                          : `Upload a document and click "${stepConfig?.cta ?? 'Extract Data'}" to see results here.`}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {showNextStepHint && currentResult?.extracted_data && currentStep < 6 && (
            <Alert className="mt-6 bg-green-50 border-green-200">
              <Info className="h-4 w-4 text-green-600" />
              <AlertDescription className="text-green-700 flex items-center justify-between">
                <span>
                  <span className="font-medium">OCR completed successfully!</span> Automatically advancing to the next step
                  {autoAdvanceCountdown !== null && autoAdvanceCountdown > 0 && (
                    <span> in <span className="font-bold">{autoAdvanceCountdown}s</span></span>
                  )}
                  {autoAdvanceCountdown === 0 && <span>...</span>}
                </span>
                <button
                  onClick={() => {
                    clearAutoAdvance()
                    setShowNextStepHint(false)
                  }}
                  className="text-xs underline text-green-600 hover:text-green-800 ml-4 shrink-0"
                >
                  Stay here
                </button>
              </AlertDescription>
            </Alert>
          )}

          {(() => {
            const allStepsCompleted = STEPS.every((s) =>
              safeResults.some((r) => Number(r?.step_number) === s.num) || !!localResults[s.num]
            )
            const isPrevDisabled = currentStep === 1 || !allStepsCompleted

            return (
          <div className="flex items-center justify-between mt-6">
            <Button
              variant="outline"
              onClick={handlePrev}
              disabled={isPrevDisabled}
              className="gap-1"
              title={!allStepsCompleted ? 'Complete all steps to enable navigation' : undefined}
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </Button>
            {currentStep === 6 ? (
              <Button onClick={onComplete} className="gap-1" disabled={safeResults.length < 6}>
                Complete Verification <Check className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                onClick={handleNext}
                className="gap-1"
                disabled={!currentResult?.extracted_data || processing}
              >
                Next Step <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
            )
          })()}
        </div>
      </ScrollArea>

      {/* Final Assessment Modal */}
      <Dialog open={showAssessmentModal} onOpenChange={setShowAssessmentModal}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-5 pb-3 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-blue-600" />
              Final Assessment Report
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-hidden">
            {finalAssessmentHtml ? (
              // Use iframe with srcdoc so the agent's embedded <style> is fully isolated
              // and doesn't bleed into or get overridden by the app's CSS
              <iframe
                srcDoc={finalAssessmentHtml}
                className="w-full h-full border-0"
                style={{ minHeight: '70vh' }}
                sandbox="allow-scripts allow-same-origin"
                title="Final Assessment Report"
              />
            ) : (
              <div className="flex items-center justify-center py-12">
                <p className="text-sm text-muted-foreground">No assessment data available</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  )
}
