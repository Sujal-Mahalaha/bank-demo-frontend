'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ArrowLeft, CheckCircle, XCircle, FileText, ChevronDown } from 'lucide-react'

interface StepResultData {
  id?: string
  step_number: number
  step_name: string
  uploaded_file_name?: string
  extracted_data?: any
  moj_verdict?: string
  ocr_text?: string
}

interface SummarySession {
  id: string
  candidate_name: string
  status: string
  steps_completed: number
  createdAt?: string
}

interface SummaryViewProps {
  session: SummarySession
  stepResults: StepResultData[]
  onBack: () => void
}

const STEP_NAMES = ['ATE Forms', 'Education', 'MOJ Check', 'Prior Experience', 'Service Letter']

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

function extractJsonFromString(text: string): any | null {
  if (!text || typeof text !== 'string') return null
  let cleaned = text.trim()
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlockMatch) cleaned = codeBlockMatch[1].trim()
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
  if (jsonMatch) {
    try { return JSON.parse(jsonMatch[0]) } catch { return null }
  }
  return null
}

function deepParseSummary(raw: any): any {
  if (!raw) return null
  if (typeof raw === 'string') return extractJsonFromString(raw) ?? { summary: raw }
  if (typeof raw === 'object' && raw !== null) {
    if (Array.isArray(raw.extracted_fields)) return raw
    if (typeof raw.text === 'string') { const p = extractJsonFromString(raw.text); if (p) return p }
    if (typeof raw.response === 'string') { const p = extractJsonFromString(raw.response); if (p) return p }
    if (typeof raw.message === 'string') { const p = extractJsonFromString(raw.message); if (p) return p }
    if (raw.result) return deepParseSummary(raw.result)
    for (const val of Object.values(raw)) {
      if (typeof val === 'string' && val.includes('extracted_fields')) { const p = extractJsonFromString(val); if (p) return p }
    }
    if (Object.keys(raw).length > 0) return raw
  }
  return { summary: String(raw) }
}

// Helper to check if an object has any non-null values
function hasNonNullValues(obj: any): boolean {
  if (!obj || typeof obj !== 'object') return false
  return Object.values(obj).some(val => {
    if (val === null || val === undefined || val === '') return false
    if (typeof val === 'object') return hasNonNullValues(val)
    return true
  })
}

// Helper to render nested sections for ATE Forms
function renderATESectionSummary(title: string, data: any) {
  if (!data || !hasNonNullValues(data)) return null

  // Handle additional_locations array specially
  if (Array.isArray(data)) {
    const nonEmptyLocations = data.filter(hasNonNullValues)
    if (nonEmptyLocations.length === 0) return null

    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <div className="rounded-lg border border-border">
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
        </div>
      </div>
    )
  }

  // Handle nested objects
  if (typeof data === 'object' && !Array.isArray(data)) {
    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <div className="rounded-lg border border-border">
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
        </div>
      </div>
    )
  }

  return null
}

function renderStepContent(step: StepResultData) {
  const rawData = step?.extracted_data
  if (!rawData || Object.keys(rawData).length === 0) {
    return <p className="text-sm text-muted-foreground">No data extracted for this step.</p>
  }

  // Extract OCR text if present
  const ocrText = rawData?.ocr_text || step?.ocr_text || ''

  const data = deepParseSummary(rawData)
  if (!data || Object.keys(data).length === 0) {
    return <p className="text-sm text-muted-foreground">No data extracted for this step.</p>
  }

  const isListed = data?.is_listed === true || data?.is_listed === 'true'
  const isMoj = Number(step.step_number) === 3 && (data?.verdict || data?.is_listed !== undefined)
  const stepNum = Number(step.step_number)

  const extractedFields = Array.isArray(data?.extracted_fields) ? data.extracted_fields : []

  const topLevelFields: { label: string; value: string }[] = []
  Object.entries(data).forEach(([key, value]) => {
    // Skip special fields that are displayed separately
    if (key === 'extracted_fields' || key === 'summary' || key === 'ocr_text') return
    // For MOJ check (step 3), also skip verdict and is_listed since they're shown as badges
    if (isMoj && (key === 'verdict' || key === 'is_listed')) return
    // For ATE Forms (step 1), skip the nested sections as they're rendered separately
    if (stepNum === 1 && (key === 'section_1_company_details' || key === 'ate_coordinator_details' ||
        key === 'section_2_privacy_statement_and_declaration' || key === 'section_2_declaration_agreement' ||
        key === 'section_2_ate_coordinator_signature_and_date')) return

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      topLevelFields.push({
        label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        value: String(value),
      })
    }
  })

  const nestedArrays: { title: string; items: any[] }[] = []
  Object.entries(data).forEach(([key, value]) => {
    if (key === 'extracted_fields' || !Array.isArray(value) || value.length === 0) return
    // For step 1, skip additional_locations as it's handled in renderATESectionSummary
    if (stepNum === 1 && key === 'additional_locations') return
    nestedArrays.push({
      title: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      items: value,
    })
  })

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
        {ocrText && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              🤖 Agent Formatted Response
            </span>
          </div>
        )}

        {isMoj && (
          <div className="flex items-center gap-3">
            <Badge variant={isListed ? 'destructive' : 'default'} className="text-sm px-3 py-1">
              {isListed ? 'Items Found' : 'Nothing Listed'}
            </Badge>
            {data?.verdict && <span className="text-sm text-muted-foreground">{data.verdict}</span>}
          </div>
        )}

        {/* Step 1: ATE Forms - Custom Renderer */}
        {stepNum === 1 && (
          <>
            {data?.section_1_company_details && renderATESectionSummary('Section 1: Company Details', {
              ...data.section_1_company_details,
              additional_locations: undefined // Handle separately
            })}
            {data?.section_1_company_details?.additional_locations &&
              renderATESectionSummary('Additional Locations', data.section_1_company_details.additional_locations)}
            {data?.ate_coordinator_details && renderATESectionSummary('ATE Coordinator Details', data.ate_coordinator_details)}
            {data?.section_2_privacy_statement_and_declaration &&
              renderATESectionSummary('Section 2: Privacy Statement and Declaration', data.section_2_privacy_statement_and_declaration)}
            {data?.section_2_declaration_agreement &&
              renderATESectionSummary('Section 2: Declaration Agreement', data.section_2_declaration_agreement)}
            {data?.section_2_ate_coordinator_signature_and_date &&
              renderATESectionSummary('Section 2: ATE Coordinator Signature and Date', data.section_2_ate_coordinator_signature_and_date)}
          </>
        )}

        {/* Step 3: MOJ Check - Show extracted fields */}
        {stepNum === 3 && extractedFields.length > 0 && (
          <div className="rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40%]">Field Name</TableHead>
                  <TableHead>Field Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {extractedFields.map((f: any, i: number) => (
                  <TableRow key={i}>
                    <TableCell className="text-xs font-medium">{f?.field_name ?? f?.name ?? f?.key ?? '-'}</TableCell>
                    <TableCell className="text-sm whitespace-pre-wrap">{f?.field_value ?? f?.value ?? '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Generic Renderer for Steps 2, 4, 5 */}
        {stepNum !== 1 && stepNum !== 3 && (
          <>
            {topLevelFields.length > 0 && (
              <div className="rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40%]">Field</TableHead>
                      <TableHead>Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topLevelFields.map((f, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs font-medium">{f.label}</TableCell>
                        <TableCell className="text-sm whitespace-pre-wrap">{f.value}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {extractedFields.length > 0 && (
              <div className="rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40%]">Field Name</TableHead>
                      <TableHead>Field Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {extractedFields.map((f: any, i: number) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs font-medium">{f?.field_name ?? f?.name ?? f?.key ?? '-'}</TableCell>
                        <TableCell className="text-sm whitespace-pre-wrap">{f?.field_value ?? f?.value ?? '-'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {nestedArrays.map((arr, ai) => {
              // Filter out arrays with all null values
              const nonEmptyItems = arr.items.filter(hasNonNullValues)
              if (nonEmptyItems.length === 0) return null

              return (
                <div key={ai}>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">{arr.title}</p>
                  <div className="rounded-lg border border-border">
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
                              <TableCell key={ci} className="text-sm whitespace-pre-wrap">{typeof val === 'object' ? JSON.stringify(val) : String(val ?? '-')}</TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )
            })}
          </>
        )}

        {data?.summary && <div className="pt-2">{renderMarkdown(data.summary)}</div>}
      </div>
    </div>
  )
}

export default function SummaryView({ session, stepResults, onBack }: SummaryViewProps) {
  const safeResults = Array.isArray(stepResults) ? stepResults : []

  return (
    <div className="flex-1 overflow-hidden">
      <ScrollArea className="h-full">
        <div className="p-6 space-y-6 max-w-4xl mx-auto">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={onBack} className="gap-1">
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg">{session?.candidate_name ?? 'Unknown Candidate'}</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    Created: {session?.createdAt ? new Date(session.createdAt).toLocaleDateString() : '-'}
                  </p>
                </div>
                <Badge variant={session?.status === 'completed' ? 'default' : 'secondary'} className="capitalize">
                  {session?.status ?? 'unknown'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Steps completed: {session?.steps_completed ?? 0} / 5</p>
            </CardContent>
          </Card>

          <Accordion type="multiple" className="space-y-2" defaultValue={STEP_NAMES.map((_, i) => `step-${i + 1}`)}>
            {STEP_NAMES.map((name, i) => {
              const stepNum = i + 1
              const result = safeResults.find((r) => Number(r?.step_number) === stepNum)
              const hasData = result && result?.extracted_data && Object.keys(result.extracted_data).length > 0
              return (
                <AccordionItem key={stepNum} value={`step-${stepNum}`} className="border rounded-lg px-4">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-3">
                      <div className={`h-6 w-6 rounded-full flex items-center justify-center text-xs font-medium ${hasData ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'}`}>
                        {hasData ? <CheckCircle className="h-3.5 w-3.5" /> : stepNum}
                      </div>
                      <span className="text-sm font-medium">Step {stepNum}: {name}</span>
                      {stepNum === 3 && result?.moj_verdict && (
                        <Badge variant={result.extracted_data?.is_listed ? 'destructive' : 'default'} className="text-xs ml-2">
                          {result.moj_verdict}
                        </Badge>
                      )}
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="pb-4">
                    {result?.uploaded_file_name && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
                        <FileText className="h-3 w-3" /> {result.uploaded_file_name}
                      </div>
                    )}
                    {result ? renderStepContent(result) : (
                      <p className="text-sm text-muted-foreground">This step has not been completed.</p>
                    )}
                  </AccordionContent>
                </AccordionItem>
              )
            })}
          </Accordion>
        </div>
      </ScrollArea>
    </div>
  )
}
