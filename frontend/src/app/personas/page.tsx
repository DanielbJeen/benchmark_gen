"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { AlertCircle, Save, Plus, Clock } from "lucide-react"
import { cn } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────

interface Persona {
  id: string
  name: string
  probability: number
  description: string
  prompt: string
  last_modified: string
  dirty?: boolean
}

// ─── Fallback data ─────────────────────────────────────────────────────────────

const FALLBACK: Persona[] = [
  {
    id: "1",
    name: "AI Solutions Engineer",
    probability: 0.15,
    description: "Highly technical — RAG pipelines, vector DBs, backend architecture.",
    prompt: "You are an expert AI engineer evaluating a new system. Ask questions about architecture, latency, and vector search optimization. Feel free to reference pgvector internals.",
    last_modified: new Date().toISOString(),
  },
  {
    id: "2",
    name: "Security Analyst",
    probability: 0.25,
    description: "Defense professional — data privacy, threat modeling, tracking.",
    prompt: "You are a security professional. Emphasize data privacy, authentication, threat modelling, and invisible watermarking when formulating questions.",
    last_modified: new Date().toISOString(),
  },
  {
    id: "3",
    name: "QA Specialist",
    probability: 0.20,
    description: "Edge-case hunter — bugs, failure modes, UI/UX limits.",
    prompt: "You are a QA tester. Focus on potential failure points, edge cases, and UI/UX limitations that need addressing in your questions.",
    last_modified: new Date().toISOString(),
  },
  {
    id: "4",
    name: "Customer Success",
    probability: 0.20,
    description: "User-facing — clear, empathetic, digestible answers.",
    prompt: "You are a customer success manager. Keep tone empathetic and provide clear, step-by-step troubleshooting that can be passed on to frustrated clients.",
    last_modified: new Date().toISOString(),
  },
  {
    id: "5",
    name: "C-Level Executive",
    probability: 0.20,
    description: "Decision maker — bottom-line summaries, ROI, no jargon.",
    prompt: "You are a C-Suite executive. Be highly concise, focus on business impact and ROI, and eliminate all technical terminology.",
    last_modified: new Date().toISOString(),
  },
]

const SEGMENT_COLORS = [
  "bg-blue-500",
  "bg-purple-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-rose-500",
  "bg-cyan-500",
]

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
  } catch {
    return iso
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PersonaManager() {
  const [personas, setPersonas] = useState<Persona[]>(FALLBACK)
  const [loading, setLoading] = useState(true)

  // Fetch from API on mount, fall back to mock data
  useEffect(() => {
    fetch("http://localhost:5000/api/personas")
      .then((r) => r.json())
      .then((data: Array<{ persona_id: string; name: string; params: { probability: number; description: string; system_prompt: string }; last_modified: string }>) => {
        if (Array.isArray(data) && data.length > 0) {
          setPersonas(
            data.map((p) => ({
              id: p.persona_id,
              name: p.name,
              probability: p.params.probability,
              description: p.params.description,
              prompt: p.params.system_prompt,
              last_modified: p.last_modified,
            }))
          )
        }
      })
      .catch(() => { /* keep fallback */ })
      .finally(() => setLoading(false))
  }, [])

  const totalProbability = personas.reduce((acc, p) => acc + p.probability, 0)
  const isBalanced = Math.abs(totalProbability - 1.0) < 0.001

  const updatePersona = (id: string, patch: Partial<Persona>) => {
    setPersonas((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch, dirty: true } : p))
    )
  }

  const removePersona = (id: string) => {
    setPersonas((prev) => prev.filter((p) => p.id !== id))
  }

  const addPersona = () => {
    const newId = `new-${Date.now()}`
    setPersonas((prev) => [
      ...prev,
      {
        id: newId,
        name: "New Persona",
        probability: 0.0,
        description: "Describe this persona…",
        prompt: "You are…",
        last_modified: new Date().toISOString(),
        dirty: true,
      },
    ])
  }

  return (
    <div className="flex flex-col gap-6 h-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Persona Manager</h2>
          <p className="text-muted-foreground text-sm mt-0.5">
            Manage the Stochastic Persona Generator — weights must sum to 1.0.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2" onClick={addPersona}>
            <Plus className="h-4 w-4" />
            Add Persona
          </Button>
          <Button
            size="sm"
            className="gap-2"
            disabled={!isBalanced}
            onClick={() => {
              setPersonas((prev) => prev.map((p) => ({ ...p, dirty: false, last_modified: new Date().toISOString() })))
            }}
          >
            <Save className="h-4 w-4" />
            Save &amp; Deploy
          </Button>
        </div>
      </div>

      {/* Probability Balance Bar */}
      <Card className={cn("border-2 transition-colors", isBalanced ? "border-border" : "border-destructive")}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Probability Balance</CardTitle>
            {isBalanced ? (
              <span className="text-emerald-600 text-sm font-medium">✓ Balanced (1.0)</span>
            ) : (
              <div className="flex items-center gap-1.5 text-destructive text-sm font-medium">
                <AlertCircle className="h-4 w-4" />
                Must equal 1.0 — current: {totalProbability.toFixed(2)}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="h-3 w-full bg-muted rounded-full overflow-hidden flex gap-px">
            {personas.map((p, i) => (
              <div
                key={p.id}
                className={cn("h-full transition-all duration-300", SEGMENT_COLORS[i % SEGMENT_COLORS.length])}
                style={{ width: `${Math.max(0, p.probability * 100)}%` }}
                title={`${p.name}: ${(p.probability * 100).toFixed(0)}%`}
              />
            ))}
          </div>
          {/* Legend */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
            {personas.map((p, i) => (
              <div key={p.id} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("h-2 w-2 rounded-full", SEGMENT_COLORS[i % SEGMENT_COLORS.length])} />
                {p.name} ({(p.probability * 100).toFixed(0)}%)
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Persona Cards */}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {personas.map((persona, index) => (
          <Card
            key={persona.id}
            className={cn(
              "flex flex-col transition-shadow",
              persona.dirty && "ring-2 ring-amber-400 shadow-amber-100 shadow-md"
            )}
          >
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div
                  className={cn(
                    "h-1.5 w-1.5 rounded-full mt-2 shrink-0",
                    SEGMENT_COLORS[index % SEGMENT_COLORS.length]
                  )}
                />
                <Input
                  value={persona.name}
                  onChange={(e) => updatePersona(persona.id, { name: e.target.value })}
                  className={cn(
                    "flex-1 font-semibold text-base h-8 bg-transparent border-transparent hover:border-input focus:border-input",
                    persona.dirty && "focus:border-amber-400"
                  )}
                />
              </div>
              <Input
                value={persona.description}
                onChange={(e) => updatePersona(persona.id, { description: e.target.value })}
                placeholder="Describe this persona…"
                className={cn(
                  "h-8 text-sm bg-transparent border-transparent hover:border-input focus:border-input text-muted-foreground",
                  persona.dirty && "focus:border-amber-400"
                )}
              />
            </CardHeader>

            <CardContent className="flex-1 space-y-5">
              {/* Weight slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm">Weight (Probability)</Label>
                  <span className="text-sm font-mono font-medium tabular-nums">
                    {persona.probability.toFixed(2)}
                  </span>
                </div>
                <Slider
                  value={[persona.probability * 100]}
                  min={0}
                  max={100}
                  step={1}
                  onValueChange={(val) => updatePersona(persona.id, { probability: (val as number) / 100 })}
                  className="my-1"
                />
              </div>

              {/* Prompt editor */}
              <div className="space-y-1.5">
                <Label className="text-sm">System Prompt</Label>
                <textarea
                  value={persona.prompt}
                  onChange={(e) => updatePersona(persona.id, { prompt: e.target.value })}
                  rows={5}
                  className={cn(
                    "flex w-full rounded-md border bg-muted/30 px-3 py-2 text-sm font-mono",
                    "ring-offset-background placeholder:text-muted-foreground resize-none",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    "transition-colors",
                    persona.dirty
                      ? "border-amber-400 focus-visible:ring-amber-400"
                      : "border-input"
                  )}
                />
              </div>
            </CardContent>

            <CardFooter className="bg-muted/20 py-2.5 px-4 border-t flex items-center justify-between">
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                <span>{formatDate(persona.last_modified)}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 text-xs"
                onClick={() => removePersona(persona.id)}
              >
                Remove
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  )
}
