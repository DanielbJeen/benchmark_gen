"use client"

import { useState, useCallback, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Download, Search, ChevronRight, Database, CheckSquare, X } from "lucide-react"
import { cn } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────

type Method = "multi-doc" | "personas" | "representative"

interface QAPair {
  id: string
  question: string
  answer: string
}

interface DocumentChunk {
  id: string
  filename: string
  snippet: string
  method: Method
  pairs: QAPair[]
}

// ─── Mock data ────────────────────────────────────────────────────────────────

const MOCK_CHUNKS: DocumentChunk[] = [
  {
    id: "doc-1",
    filename: "architecture_overview.pdf",
    snippet: "The system uses a pgvector-backed retrieval pipeline with dual-encoder embeddings…",
    method: "multi-doc",
    pairs: [
      { id: "qa-1a", question: "What embedding approach does the pipeline use?", answer: "A dual-encoder approach backed by pgvector for ANN retrieval." },
      { id: "qa-1b", question: "How does the system handle chunking?", answer: "Documents are split into 512-token chunks with 64-token overlap." },
    ],
  },
  {
    id: "doc-2",
    filename: "security_policy.md",
    snippet: "All data at rest is encrypted via AES-256. Access tokens rotate every 24 hours…",
    method: "personas",
    pairs: [
      { id: "qa-2a", question: "What encryption standard is used for data at rest?", answer: "AES-256 is applied to all stored data." },
    ],
  },
  {
    id: "doc-3",
    filename: "onboarding_guide.txt",
    snippet: "To create your first flow, navigate to the Flows tab and click New Flow…",
    method: "representative",
    pairs: [
      { id: "qa-3a", question: "How do I create a new flow?", answer: "Navigate to the Flows tab and click 'New Flow'." },
      { id: "qa-3b", question: "Where is the onboarding checklist?", answer: "The onboarding checklist is accessible from the Dashboard welcome card." },
      { id: "qa-3c", question: "Can I import existing flows?", answer: "Yes, use the Import button in the Flows tab to upload a JSON export." },
    ],
  },
  {
    id: "doc-4",
    filename: "api_reference.pdf",
    snippet: "POST /api/generate accepts a JSON body with source_path and num_questions fields…",
    method: "multi-doc",
    pairs: [
      { id: "qa-4a", question: "What fields does /api/generate require?", answer: "source_path (string) and num_questions (integer)." },
      { id: "qa-4b", question: "What does the generate endpoint return?", answer: "A JSON object containing questions, answers, and source traceability metadata." },
    ],
  },
  {
    id: "doc-5",
    filename: "product_changelog.md",
    snippet: "v2.4.0 — Added multi-document contradiction discovery and gap analysis features…",
    method: "personas",
    pairs: [
      { id: "qa-5a", question: "What was added in v2.4.0?", answer: "Multi-document contradiction discovery and gap analysis were introduced." },
    ],
  },
]

// ─── Method Badge ─────────────────────────────────────────────────────────────

function MethodBadge({ method }: { method: Method }) {
  const config: Record<Method, { label: string; classes: string }> = {
    "multi-doc":      { label: "Multi-Doc",      classes: "bg-purple-100 text-purple-700 border-purple-200" },
    "personas":       { label: "Personas",        classes: "bg-emerald-100 text-emerald-700 border-emerald-200" },
    "representative": { label: "Representative",  classes: "bg-sky-100 text-sky-700 border-sky-200" },
  }
  const { label, classes } = config[method]
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide", classes)}>
      {label}
    </span>
  )
}

// ─── Inline editable cell ─────────────────────────────────────────────────────

function EditableCell({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (v: string) => void
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  if (editing) {
    return (
      <textarea
        autoFocus
        value={draft}
        rows={3}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { onChange(draft); setEditing(false) }}
        className={cn(
          "w-full resize-none rounded border-2 border-amber-400 bg-amber-50 px-2 py-1 text-sm",
          "focus:outline-none focus:ring-0 transition-colors",
          className
        )}
      />
    )
  }

  return (
    <span
      onClick={() => setEditing(true)}
      title="Click to edit"
      className={cn(
        "block cursor-text rounded px-1 py-0.5 text-sm transition-colors hover:bg-amber-50 hover:ring-1 hover:ring-amber-300",
        className
      )}
    >
      {value}
    </span>
  )
}

// ─── Main Explorer ─────────────────────────────────────────────────────────────

export default function Explorer() {
  const [chunks, setChunks] = useState<DocumentChunk[]>(MOCK_CHUNKS)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState("")

  useEffect(() => {
    try {
      const stored = localStorage.getItem("evalstream_generated_qa")
      if (stored) {
        const results = JSON.parse(stored)
        if (Array.isArray(results) && results.length > 0) {
          const docMap = new Map<string, DocumentChunk>()
          
          results.forEach((res: any, idx: number) => {
            const primaryDoc = res.documents?.[0] || "unknown_document.txt"
            if (!docMap.has(primaryDoc)) {
              let methodVal: Method = "representative"
              if (res.method === "personas (config)") methodVal = "personas"
              else if (res.method === "multi-doc") methodVal = "multi-doc"
              else if (res.method === "template") methodVal = "representative"

              docMap.set(primaryDoc, {
                id: `gen-doc-${idx}`,
                filename: primaryDoc,
                snippet: "Extracted from source document...",
                method: methodVal,
                pairs: []
              })
            }
            const chunk = docMap.get(primaryDoc)!
            chunk.pairs.push({
              id: `gen-qa-${idx}`,
              question: res.question,
              answer: res.answer
            })
          })
          
          setChunks(Array.from(docMap.values()))
        }
      }
    } catch (e) {
      console.error("Failed to parse generated QA from localStorage", e)
    }
  }, [])

  // ── expand / collapse ──
  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  // ── selection ──
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }
  const clearSelection = () => setSelectedIds(new Set())

  // ── inline edit helpers ──
  const updateChunkSnippet = useCallback((chunkId: string, value: string) => {
    setChunks((prev) => prev.map((c) => c.id === chunkId ? { ...c, snippet: value } : c))
  }, [])

  const updateQA = useCallback((chunkId: string, pairId: string, field: "question" | "answer", value: string) => {
    setChunks((prev) =>
      prev.map((c) =>
        c.id === chunkId
          ? { ...c, pairs: c.pairs.map((p) => p.id === pairId ? { ...p, [field]: value } : p) }
          : c
      )
    )
  }, [])

  // ── filter ──
  const filtered = chunks.filter((c) => {
    const q = search.toLowerCase()
    if (!q) return true
    return (
      c.filename.toLowerCase().includes(q) ||
      c.snippet.toLowerCase().includes(q) ||
      c.pairs.some((p) => p.question.toLowerCase().includes(q) || p.answer.toLowerCase().includes(q))
    )
  })

  const selectedCount = selectedIds.size

  return (
    <div className="flex flex-col gap-6 h-full">
      {/* Page header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Data Explorer</h2>
          <p className="text-muted-foreground text-sm mt-0.5">Q&amp;A Master Repository — verify and edit before committing to database.</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2 self-start">
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {/* Main card */}
      <Card className="flex flex-col flex-1 overflow-hidden min-h-[500px]">
        <CardHeader className="py-3 px-4 border-b">
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search documents, questions…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>
            <span className="text-xs text-muted-foreground ml-auto">
              {filtered.length} source{filtered.length !== 1 && "s"} · {filtered.reduce((a, c) => a + c.pairs.length, 0)} Q&amp;A pairs
            </span>
          </div>
        </CardHeader>

        <CardContent className="p-0 flex-1 overflow-auto">
          {/* Column header row */}
          <div className="grid grid-cols-[2rem_1fr_7rem] gap-0 px-4 py-2 border-b bg-muted/30 text-xs font-medium text-muted-foreground uppercase tracking-wider sticky top-0 z-10">
            <div />
            <div>Source / Q&amp;A</div>
            <div className="text-center">Method</div>
          </div>

          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 text-muted-foreground text-sm gap-2">
              <Search className="h-8 w-8 opacity-30" />
              No results for "{search}"
            </div>
          )}

          {filtered.map((chunk) => {
            const isExpanded = expandedIds.has(chunk.id)
            const isChecked = selectedIds.has(chunk.id)

            return (
              <div key={chunk.id} className="border-b last:border-b-0">
                {/* ── Level 1: Document row ── */}
                <div
                  className={cn(
                    "grid grid-cols-[2rem_1fr_7rem] gap-0 px-4 py-3 items-start",
                    "transition-colors hover:bg-muted/20",
                    isChecked && "bg-primary/5"
                  )}
                >
                  {/* Checkbox */}
                  <div className="flex items-center pt-0.5">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(chunk.id)}
                      className="h-4 w-4 rounded accent-primary cursor-pointer"
                      aria-label={`Select ${chunk.filename}`}
                    />
                  </div>

                  {/* Content */}
                  <div className="flex flex-col gap-1 min-w-0">
                    <button
                      onClick={() => toggleExpand(chunk.id)}
                      className="flex items-center gap-1.5 text-left group w-fit"
                    >
                      <ChevronRight
                        className={cn(
                          "h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 shrink-0",
                          isExpanded && "rotate-90"
                        )}
                      />
                      <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                        {chunk.filename}
                      </span>
                      <span className="text-xs text-muted-foreground">({chunk.pairs.length} pairs)</span>
                    </button>

                    <div className="pl-5">
                      <EditableCell
                        value={chunk.snippet}
                        onChange={(v) => updateChunkSnippet(chunk.id, v)}
                        className="text-muted-foreground leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Badge */}
                  <div className="flex justify-center pt-1">
                    <MethodBadge method={chunk.method} />
                  </div>
                </div>

                {/* ── Level 2: Q&A child rows ── */}
                {isExpanded && (
                  <div className="bg-muted/10">
                    {chunk.pairs.map((pair, idx) => {
                      const pairKey = `${chunk.id}::${pair.id}`
                      const isPairChecked = selectedIds.has(pairKey)

                      return (
                        <div
                          key={pair.id}
                          className={cn(
                            "grid grid-cols-[2rem_1fr_7rem] gap-0 px-4 py-3 border-t border-border/50 items-start",
                            "transition-colors hover:bg-muted/20",
                            isPairChecked && "bg-primary/5"
                          )}
                        >
                          {/* Checkbox */}
                          <div className="flex items-center pt-0.5">
                            <input
                              type="checkbox"
                              checked={isPairChecked}
                              onChange={() => toggleSelect(pairKey)}
                              className="h-4 w-4 rounded accent-primary cursor-pointer"
                              aria-label={`Select Q&A pair ${idx + 1}`}
                            />
                          </div>

                          {/* Q + A */}
                          <div className="pl-5 flex flex-col gap-2">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Q</span>
                              <EditableCell
                                value={pair.question}
                                onChange={(v) => updateQA(chunk.id, pair.id, "question", v)}
                                className="font-medium"
                              />
                            </div>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">A</span>
                              <EditableCell
                                value={pair.answer}
                                onChange={(v) => updateQA(chunk.id, pair.id, "answer", v)}
                                className="text-muted-foreground"
                              />
                            </div>
                          </div>

                          <div />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* ── Floating action bar ── */}
      {selectedCount > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border bg-background shadow-xl px-5 py-3 animate-in slide-in-from-bottom-4 duration-200">
          <CheckSquare className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">{selectedCount} row{selectedCount !== 1 && "s"} selected</span>
          <div className="w-px h-5 bg-border" />
          <Button
            size="sm"
            className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground"
            onClick={() => {
              alert(`Committing ${selectedCount} row(s) to database…`)
              clearSelection()
            }}
          >
            <Database className="h-3.5 w-3.5" />
            Commit to DB
          </Button>
          <button
            onClick={clearSelection}
            className="text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Clear selection"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
