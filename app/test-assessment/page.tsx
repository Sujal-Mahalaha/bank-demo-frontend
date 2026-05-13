'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Sparkles, Eye, Trash2 } from 'lucide-react'

export default function TestAssessmentPage() {
  const [html, setHtml] = useState('')
  const [preview, setPreview] = useState(false)

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="border-b bg-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 text-blue-600" />
          <div>
            <h1 className="text-base font-semibold">Final Assessment — HTML Preview</h1>
            <p className="text-xs text-muted-foreground">Dev tool: paste API response HTML and preview instantly</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {html && (
            <Button size="sm" variant="ghost" onClick={() => { setHtml(''); setPreview(false) }} className="gap-1 text-xs">
              <Trash2 className="h-3 w-3" /> Clear
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => setPreview(true)}
            disabled={!html.trim()}
            className="gap-1"
          >
            <Eye className="h-4 w-4" /> Preview
          </Button>
        </div>
      </div>

      {!preview ? (
        <div className="p-6 max-w-4xl mx-auto">
          <p className="text-sm text-muted-foreground mb-3">
            Paste the <code className="bg-slate-100 px-1 rounded text-xs">result.response</code> HTML string from the step 6 API response below:
          </p>
          <Textarea
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            placeholder={'<div>\n<style>...</style>\n...\n</div>'}
            className="font-mono text-xs min-h-[60vh] resize-none"
          />
          <p className="text-xs text-muted-foreground mt-2">
            Tip: copy the value of <code className="bg-slate-100 px-1 rounded">result.response</code> from the API JSON — the full HTML string including the opening <code className="bg-slate-100 px-1 rounded">&lt;div&gt;</code> tag.
          </p>
        </div>
      ) : (
        <div className="flex flex-col" style={{ height: 'calc(100vh - 65px)' }}>
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <p className="text-xs text-amber-700 font-medium">Previewing pasted HTML — rendered in isolated iframe</p>
            <Button size="sm" variant="ghost" className="text-xs h-7" onClick={() => setPreview(false)}>
              ← Back to editor
            </Button>
          </div>
          <iframe
            srcDoc={html}
            className="flex-1 w-full border-0"
            sandbox="allow-scripts allow-same-origin"
            title="Assessment Preview"
          />
        </div>
      )}
    </div>
  )
}
