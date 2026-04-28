"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { Upload, Zap, FileText, X, ChevronDown, ChevronUp } from "lucide-react"

// ─── Types ────────────────────────────────────────────────────────────────────

type Method = "personas" | "multi-doc" | "representative"

interface PersonaNode {
  id: string
  label: string
  weight: number
  prompt: string
  x: number
  y: number
  expanded: boolean
}

// ─── Drag-to-move hook ────────────────────────────────────────────────────────

function useDraggableNode(
  nodeId: string,
  onMove: (id: string, dx: number, dy: number) => void
) {
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      dragging.current = true
      last.current = { x: e.clientX, y: e.clientY }

      const onMouseMove = (ev: MouseEvent) => {
        if (!dragging.current) return
        onMove(nodeId, ev.clientX - last.current.x, ev.clientY - last.current.y)
        last.current = { x: ev.clientX, y: ev.clientY }
      }
      const onMouseUp = () => {
        dragging.current = false
        window.removeEventListener("mousemove", onMouseMove)
        window.removeEventListener("mouseup", onMouseUp)
      }

      window.addEventListener("mousemove", onMouseMove)
      window.addEventListener("mouseup", onMouseUp)
    },
    [nodeId, onMove]
  )

  return { onMouseDown }
}

// ─── Persona Node Component ───────────────────────────────────────────────────

function DraggablePersonaNode({
  node,
  index,
  onMove,
  onUpdate,
}: {
  node: PersonaNode
  index: number
  onMove: (id: string, dx: number, dy: number) => void
  onUpdate: (id: string, patch: Partial<PersonaNode>) => void
}) {
  const { onMouseDown } = useDraggableNode(node.id, onMove)
  const COLORS = ["border-blue-400", "border-purple-400", "border-amber-400", "border-emerald-400", "border-rose-400"]
  const DOT_COLORS = ["bg-blue-400", "bg-purple-400", "bg-amber-400", "bg-emerald-400", "bg-rose-400"]

  return (
    <div
      style={{ left: node.x, top: node.y, position: "absolute" }}
      className={cn(
        "w-72 rounded-xl border-2 bg-white shadow-lg select-none",
        COLORS[index % COLORS.length]
      )}
    >
      {/* Drag handle */}
      <div
        onMouseDown={onMouseDown}
        className="flex items-center gap-2 px-4 py-2.5 cursor-grab active:cursor-grabbing border-b bg-muted/30 rounded-t-xl"
      >
        <span className={cn("h-2.5 w-2.5 rounded-full", DOT_COLORS[index % DOT_COLORS.length])} />
        <span className="text-sm font-semibold flex-1 truncate">{node.label}</span>
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => onUpdate(node.id, { expanded: !node.expanded })}
          className="text-muted-foreground hover:text-foreground transition-colors"
        >
          {node.expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {/* Body */}
      <div className="px-4 py-3 space-y-3">
        {/* Weight */}
        <div className="flex items-center gap-3">
          <Label className="text-xs w-16 shrink-0">Weight</Label>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={node.weight * 100}
            onChange={(e) => onUpdate(node.id, { weight: Number(e.target.value) / 100 })}
            className="flex-1 h-1.5 accent-primary"
          />
          <span className="text-xs font-mono w-10 text-right tabular-nums">
            {node.weight.toFixed(2)}
          </span>
        </div>

        {/* Prompt editor — shown when expanded */}
        {node.expanded && (
          <div className="space-y-1">
            <Label className="text-xs">Prompt</Label>
            <textarea
              rows={4}
              value={node.prompt}
              onChange={(e) => onUpdate(node.id, { prompt: e.target.value })}
              className="w-full rounded-md border border-input bg-muted/30 px-2 py-1.5 text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Main Command Center Page ──────────────────────────────────────────────────

const ACCEPTED_TYPES = [".pdf", ".md", ".txt"]

export default function CommandCenter() {
  // Drop zone
  const [files, setFiles] = useState<File[]>([])
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  // Config bar
  const [parser] = useState("PyMuPDF")
  const [embedding] = useState("nomic-embed-text")
  const [model] = useState("Ollama 3.2")

  // Methods
  const [methods, setMethods] = useState<Set<Method>>(new Set(["personas", "multi-doc"]))

  const toggleMethod = (m: Method) =>
    setMethods((prev) => {
      const next = new Set(prev)
      next.has(m) ? next.delete(m) : next.add(m)
      return next
    })

  // Persona nodes
  const [nodes, setNodes] = useState<PersonaNode[]>([
    { id: "n1", label: "AI Solutions Engineer", weight: 0.15, prompt: "You are an expert AI engineer…", x: 20, y: 20, expanded: false },
    { id: "n2", label: "Security Analyst", weight: 0.25, prompt: "You are a security professional…", x: 320, y: 20, expanded: false },
    { id: "n3", label: "QA Specialist", weight: 0.20, prompt: "You are a QA tester…", x: 20, y: 180, expanded: false },
    { id: "n4", label: "Customer Success", weight: 0.20, prompt: "You are a customer success manager…", x: 320, y: 180, expanded: false },
    { id: "n5", label: "C-Level Executive", weight: 0.20, prompt: "You are a C-Suite executive…", x: 620, y: 20, expanded: false },
  ])

  const moveNode = useCallback((id: string, dx: number, dy: number) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, x: n.x + dx, y: n.y + dy } : n))
    )
  }, [])

  const updateNode = useCallback((id: string, patch: Partial<PersonaNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)))
  }, [])

  // Ignition state
  const [igniting, setIgniting] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  const handleFiles = (newFiles: FileList | null) => {
    if (!newFiles) return
    const valid = Array.from(newFiles).filter((f) =>
      ACCEPTED_TYPES.some((ext) => f.name.toLowerCase().endsWith(ext))
    )
    setFiles((prev) => [...prev, ...valid])
    setResult(null)
  }

  const handleIgnite = async () => {
    if (files.length === 0) {
      alert("Please upload at least one document first.")
      return
    }
    setIgniting(true)
    setResult(null)
    try {
      const formData = new FormData()
      files.forEach((file) => formData.append("files", file))
      formData.append("num_questions", "10")

      const res = await fetch("http://localhost:5000/generate", {
        method: "POST",
        body: formData,
      })
      const data = await res.json()
      
      if (res.ok) {
        setResult(`✅ Generated ${data.total_generated ?? "?"} Q&A pairs. Redirecting...`)
        if (data.results) {
          localStorage.setItem("evalstream_generated_qa", JSON.stringify(data.results))
        }
        setTimeout(() => {
          router.push("/explorer")
        }, 1000)
      } else {
        setResult(`❌ ${data.error}`)
      }
    } catch {
      setResult("❌ Could not reach the backend.")
    } finally {
      setIgniting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Command Center</h2>
        <p className="text-muted-foreground text-sm mt-0.5">
          Upload your corpus, configure generation parameters, and ignite the pipeline.
        </p>
      </div>

      {/* ── Drop Zone ── */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files) }}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "relative flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed",
          "py-14 cursor-pointer transition-all duration-200",
          dragOver
            ? "border-primary bg-primary/5 scale-[1.01]"
            : "border-border hover:border-primary/50 hover:bg-muted/30"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className={cn("rounded-full p-4 bg-muted transition-colors", dragOver && "bg-primary/10")}>
          <Upload className={cn("h-8 w-8 text-muted-foreground transition-colors", dragOver && "text-primary")} />
        </div>
        <div className="text-center">
          <p className="text-base font-medium">
            {dragOver ? "Drop to add files" : "Drop files here or click to browse"}
          </p>
          <p className="text-sm text-muted-foreground mt-0.5">PDF, Markdown, TXT</p>
        </div>

        {/* Status badge */}
        <div className={cn(
          "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border",
          files.length > 0
            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
            : "bg-muted border-border text-muted-foreground"
        )}>
          <span className={cn("h-1.5 w-1.5 rounded-full", files.length > 0 ? "bg-emerald-500" : "bg-muted-foreground")} />
          {files.length > 0 ? `${files.length} file(s) — Ready to Parse` : "No files loaded"}
        </div>
      </div>

      {/* Uploaded file list */}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <div key={i} className="flex items-center gap-1.5 rounded-lg border bg-muted/30 px-3 py-1.5 text-sm">
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="max-w-[200px] truncate">{f.name}</span>
              <button
                onClick={(e) => { e.stopPropagation(); setFiles((prev) => prev.filter((_, j) => j !== i)) }}
                className="text-muted-foreground hover:text-destructive transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Simple Config Bar ── */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/20 px-5 py-3">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Config</span>
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Parser:</span>
          <span className="font-mono font-medium">{parser}</span>
        </div>
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Embedding:</span>
          <span className="font-mono font-medium">{embedding}</span>
        </div> 
        <div className="w-px h-4 bg-border" />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Model:</span>
          <span className="font-mono font-medium">{model}</span>
        </div>
      </div>

      {/* ── Method Toggle Chips ── */}
      <div className="space-y-2">
        <Label className="text-sm font-medium">Generation Methods</Label>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "personas" as Method, label: "Personas", color: "emerald" },
              { key: "multi-doc" as Method, label: "Multi-Doc", color: "purple" },
              { key: "representative" as Method, label: "Representative Q&A", color: "sky" },
            ] as const
          ).map(({ key, label, color }) => {
            const active = methods.has(key)
            return (
              <button
                key={key}
                onClick={() => toggleMethod(key)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-150",
                  active
                    ? color === "emerald"
                      ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                      : color === "purple"
                      ? "bg-purple-100 border-purple-300 text-purple-700"
                      : "bg-sky-100 border-sky-300 text-sky-700"
                    : "bg-muted border-border text-muted-foreground hover:border-foreground/30"
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Persona Playground ── */}
      <div className="space-y-2">
        <Label className="text-sm font-medium">Persona Playground</Label>
        <p className="text-xs text-muted-foreground">Drag nodes to rearrange. Expand to edit prompt &amp; weight.</p>
        <div className="relative rounded-2xl border bg-muted/10 overflow-hidden" style={{ height: 380 }}>
          {nodes.map((node, i) => (
            <DraggablePersonaNode
              key={node.id}
              node={node}
              index={i}
              onMove={moveNode}
              onUpdate={updateNode}
            />
          ))}
        </div>
      </div>

      {/* ── Ignition Button ── */}
      <div className="flex flex-col items-center gap-3 pt-2">
        {result && (
          <div className={cn(
            "rounded-lg border px-4 py-2 text-sm font-medium",
            result.startsWith("✅") ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-destructive/10 border-destructive/20 text-destructive"
          )}>
            {result}
          </div>
        )}
        <Button
          size="lg"
          disabled={igniting || files.length === 0}
          onClick={handleIgnite}
          className={cn(
            "w-full max-w-sm h-14 text-lg font-bold gap-3 rounded-xl transition-all duration-200",
            "bg-gradient-to-r from-primary to-purple-500 hover:from-primary/90 hover:to-purple-500/90",
            "shadow-lg hover:shadow-primary/25 hover:scale-[1.02]",
            igniting && "animate-pulse"
          )}
        >
          <Zap className="h-5 w-5" />
          {igniting ? "Generating…" : "Ignite Pipeline"}
        </Button>
        {files.length === 0 && (
          <p className="text-xs text-muted-foreground">Upload a document to enable ignition</p>
        )}
      </div>
    </div>
  )
}
