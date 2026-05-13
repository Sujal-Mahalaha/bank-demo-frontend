/**
 * Backend API Client for OCR + Agent Processing
 *
 * Two-step workflow (both are synchronous - wait for results):
 * 1. POST /ocr/extract - Upload file and get OCR text (waits for completion)
 * 2. POST /agent/{agent-name}/process - Process OCR data with specific agent (waits for completion)
 *
 * No status polling needed - APIs return results directly when ready
 */

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'

// Agent name mapping (step number -> agent endpoint name)
const AGENT_ENDPOINTS: Record<number, string> = {
  1: 'ate-forms',
  2: 'education',
  3: 'moj-check',
  4: 'prior-experience',
  5: 'service-letter',
}

// OCR data keys for final assessment
const OCR_DATA_KEYS: Record<number, string> = {
  1: 'ate-form-ocr',
  2: 'interim-report-ocr',
  3: 'moj-check-ocr',
  4: 'prior-experience-ocr',
  5: 'service-letter-ocr',
}

export interface OCRResponse {
  status: 'success' | 'error'
  filename: string
  data: {
    status: 'success' | 'error'
    data: Record<string, {
      page: number
      content: string
    }>
  }
  error?: string
}

export interface AgentProcessResponse {
  status: 'success' | 'error'
  agent: {
    id: string
    name: string
    type: string
  }
  result: {
    response: any
    session_id: string
  }
  message: string
  error?: string
}

export interface ProcessDocumentResult {
  success: boolean
  ocr_data?: OCRResponse
  agent_result?: any
  error?: string
  step?: 'ocr' | 'agent'
}

/**
 * Step 1: Extract text from PDF using OCR
 * This is a synchronous call - waits for OCR to complete before returning
 */
export async function extractOCR(file: File): Promise<{ success: boolean; data?: OCRResponse; error?: string }> {
  try {
    const formData = new FormData()
    formData.append('file', file)

    const response = await fetch(`${BACKEND_URL}/ocr/extract`, {
      method: 'POST',
      body: formData,
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: errorData.detail || errorData.error || `OCR extraction failed: ${response.statusText}`,
      }
    }

    const data = await response.json()

    if (data.status === 'error') {
      return {
        success: false,
        error: data.error || 'OCR extraction failed',
      }
    }

    return {
      success: true,
      data,
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Failed to connect to OCR service',
    }
  }
}

/**
 * Step 2: Process OCR data with specific agent
 * This is a synchronous call - waits for agent processing to complete before returning
 */
export async function processWithAgent(
  stepNumber: number,
  ocrData: OCRResponse
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const agentName = AGENT_ENDPOINTS[stepNumber]
    if (!agentName) {
      return {
        success: false,
        error: `Invalid step number: ${stepNumber}`,
      }
    }

    const response = await fetch(`${BACKEND_URL}/agent/${agentName}/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ocr_data: ocrData,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: errorData.detail || errorData.error || `Agent processing failed: ${response.statusText}`,
      }
    }

    const data = await response.json()

    if (data.status === 'error') {
      return {
        success: false,
        error: data.error || 'Agent processing failed',
      }
    }

    // Extract the actual result from the response
    // The response is in data.result.response and may be wrapped in markdown code blocks
    let result = data.result?.response || data.result || data

    // If it's a string, aggressively try to parse it as JSON.
    // The agent response may be: plain JSON, ```json fenced JSON, or JSON with
    // raw (unescaped) newlines inside string values (which is technically invalid JSON).
    if (typeof result === 'string') {
      const raw = result.trim()
      let parsed: any = null

      // Helper: sanitize raw newlines/tabs that appear INSIDE JSON string values.
      // Walks char-by-char and only escapes control characters inside quoted strings.
      const sanitize = (s: string): string => {
        let out = '', inStr = false, esc = false
        for (let i = 0; i < s.length; i++) {
          const c = s[i]
          if (esc) { out += c; esc = false; continue }
          if (c === '\\') { esc = true; out += c; continue }
          if (c === '"') { inStr = !inStr; out += c; continue }
          if (inStr) {
            if (c === '\n') { out += '\\n'; continue }
            if (c === '\r') { out += '\\r'; continue }
            if (c === '\t') { out += '\\t'; continue }
          }
          out += c
        }
        return out
      }

      // Strip markdown code fences if present
      const stripped = (() => {
        const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
        return m ? m[1].trim() : raw
      })()

      // Attempt 1: direct parse of stripped string
      try { parsed = JSON.parse(stripped) } catch {}
      // Attempt 2: sanitize then parse
      if (!parsed) { try { parsed = JSON.parse(sanitize(stripped)) } catch {} }
      // Attempt 3: brace-match the outermost object then sanitize + parse
      if (!parsed) {
        let depth = 0, start = -1, end = -1
        for (let i = 0; i < stripped.length; i++) {
          if (stripped[i] === '{') { if (depth === 0) start = i; depth++ }
          else if (stripped[i] === '}') { depth--; if (depth === 0 && start !== -1) { end = i; break } }
        }
        if (start !== -1 && end !== -1) {
          const substr = stripped.substring(start, end + 1)
          try { parsed = JSON.parse(substr) } catch {}
          if (!parsed) { try { parsed = JSON.parse(sanitize(substr)) } catch {} }
        }
      }

      if (parsed) {
        result = parsed
      } else {
        console.warn('[backendApi] All JSON parse attempts failed — keeping raw string for StepperView fallback')
      }
    }

    return {
      success: true,
      data: result,
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Failed to connect to agent service',
    }
  }
}

/**
 * Complete two-step workflow: OCR + Agent Processing
 * Both steps are synchronous - function waits for complete results
 * OCR can take time for large PDFs, agent processing happens after OCR completes
 */
export async function processDocument(
  file: File,
  stepNumber: number,
  onOCRComplete?: (ocrData: OCRResponse) => void | Promise<void>
): Promise<ProcessDocumentResult> {
  // Step 1: Extract OCR
  const ocrResult = await extractOCR(file)

  if (!ocrResult.success || !ocrResult.data) {
    return {
      success: false,
      error: ocrResult.error || 'OCR extraction failed',
      step: 'ocr',
    }
  }

  // Notify caller that OCR is complete (so they can show the OCR data)
  if (onOCRComplete) {
    await onOCRComplete(ocrResult.data)
  }

  // Step 2: Process with agent
  const agentResult = await processWithAgent(stepNumber, ocrResult.data)

  if (!agentResult.success) {
    return {
      success: false,
      ocr_data: ocrResult.data,
      error: agentResult.error || 'Agent processing failed',
      step: 'agent',
    }
  }

  return {
    success: true,
    ocr_data: ocrResult.data,
    agent_result: agentResult.data,
  }
}

/**
 * Final Assessment: Process all OCR data with final assessment agent
 * Takes OCR data from all 5 steps and generates comprehensive assessment
 */
export async function processFinalAssessment(
  allOcrData: Record<number, OCRResponse>
): Promise<{ success: boolean; html?: string; error?: string }> {
  try {
    // Format OCR data with the correct keys
    const formattedOcrData: Record<string, any> = {}
    Object.entries(allOcrData).forEach(([stepNum, ocrData]) => {
      const key = OCR_DATA_KEYS[parseInt(stepNum)]
      if (key) {
        formattedOcrData[key] = ocrData
      }
    })

    const response = await fetch(`${BACKEND_URL}/agent/final-assessment/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ocr_data: formattedOcrData,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error: errorData.detail || errorData.error || `Final assessment failed: ${response.statusText}`,
      }
    }

    const data = await response.json()

    if (data.status === 'error') {
      return {
        success: false,
        error: data.error || 'Final assessment failed',
      }
    }

    // Extract HTML from response
    const html = data.result?.response || ''

    return {
      success: true,
      html,
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Failed to connect to final assessment service',
    }
  }
}
