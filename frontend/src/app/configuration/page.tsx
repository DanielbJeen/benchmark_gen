"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Save, Settings2, SlidersHorizontal, Server } from "lucide-react"
import { cn } from "@/lib/utils"

interface EmbeddingModel {
  id: string
  label: string
  description: string
  enabled: boolean
}

interface BenchmarkMetric {
  id: string
  label: string
  description: string
  enabled: boolean
}

interface ThresholdField {
  id: string
  label: string
  op: ">" | "<"
  value: string
}

export default function Configuration() {
  const [dirty, setDirty] = useState(false)

  const [models, setModels] = useState<EmbeddingModel[]>([
    { id: "oai-small", label: "text-embedding-3-small (OpenAI)", description: "Standard 1536-dimensional embeddings.", enabled: true },
    { id: "cohere-en", label: "Cohere English v3.0", description: "Optimised for English semantic search.", enabled: true },
    { id: "amazon-titan", label: "Amazon Titan Embeddings v2", description: "AWS managed embedding model.", enabled: false },
    { id: "bge-m3", label: "BGE-M3", description: "Multi-lingual, multi-granularity retrieval.", enabled: false },
  ])

  const [metrics, setMetrics] = useState<BenchmarkMetric[]>([
    { id: "hallucination", label: "Hallucination Check", description: "Run a secondary LLM to verify facts against context.", enabled: true },
    { id: "faithfulness", label: "Faithfulness Metric", description: "Evaluate if the answer is derived purely from context.", enabled: true },
    { id: "relevancy", label: "Answer Relevancy", description: "Measure how well the answer addresses the question.", enabled: false },
  ])

  const [thresholds, setThresholds] = useState<ThresholdField[]>([
    { id: "cosine", label: "Cosine Similarity Pass Target", op: ">", value: "0.85" },
    { id: "latency", label: "Max Latency (seconds)", op: "<", value: "2.5" },
    { id: "ragas", label: "Minimum RAGAS Score", op: ">", value: "0.75" },
  ])

  const [webhookUrl, setWebhookUrl] = useState("http://localhost:5000/api/webhook/langflow")
  const [apiKey, setApiKey] = useState("")

  const markDirty = () => setDirty(true)

  const toggleModel = (id: string) => {
    setModels((prev) => prev.map((m) => m.id === id ? { ...m, enabled: !m.enabled } : m))
    markDirty()
  }

  const toggleMetric = (id: string) => {
    setMetrics((prev) => prev.map((m) => m.id === id ? { ...m, enabled: !m.enabled } : m))
    markDirty()
  }

  const updateThreshold = (id: string, value: string) => {
    setThresholds((prev) => prev.map((t) => t.id === id ? { ...t, value } : t))
    markDirty()
  }

  return (
    <div className="flex flex-col gap-6 h-full">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Configuration</h2>
          <p className="text-muted-foreground text-sm mt-0.5">System Architecture &amp; Benchmark Settings</p>
        </div>
        <Button
          size="sm"
          className={cn("gap-2", dirty && "ring-2 ring-amber-400")}
          onClick={() => setDirty(false)}
        >
          <Save className="h-4 w-4" />
          {dirty ? "Save Changes" : "Save Configuration"}
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* System Architecture */}
        <Card className={cn(dirty && "ring-1 ring-amber-200")}>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5 text-muted-foreground" />
              <CardTitle>System Architecture</CardTitle>
            </div>
            <CardDescription>Configure embedding models and Langflow connections.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Embedding models */}
            <div className="space-y-3">
              <h3 className="text-sm font-medium flex items-center gap-1.5">
                <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                Embedding Models to Benchmark
              </h3>
              <div className="space-y-2">
                {models.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 hover:bg-muted/30 transition-colors"
                  >
                    <div className="space-y-0.5">
                      <Label className={cn("text-sm", m.enabled ? "text-foreground" : "text-muted-foreground")}>
                        {m.label}
                      </Label>
                      <p className="text-xs text-muted-foreground">{m.description}</p>
                    </div>
                    <Switch
                      checked={m.enabled}
                      onCheckedChange={() => toggleModel(m.id)}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Langflow connection */}
            <div className="space-y-3 pt-4 border-t">
              <h3 className="text-sm font-medium">Langflow Connection</h3>
              <div className="space-y-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="webhook-url">Webhook URL</Label>
                  <Input
                    id="webhook-url"
                    value={webhookUrl}
                    onChange={(e) => { setWebhookUrl(e.target.value); markDirty() }}
                    className={cn("font-mono text-sm", dirty && "border-amber-300 focus-visible:ring-amber-400")}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="api-key">API Key (Optional)</Label>
                  <Input
                    id="api-key"
                    type="password"
                    value={apiKey}
                    onChange={(e) => { setApiKey(e.target.value); markDirty() }}
                    placeholder="sk-…"
                    className={cn("font-mono text-sm", dirty && "border-amber-300 focus-visible:ring-amber-400")}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Benchmark Controls */}
        <Card className={cn(dirty && "ring-1 ring-amber-200")}>
          <CardHeader>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-5 w-5 text-muted-foreground" />
              <CardTitle>Benchmark Controls</CardTitle>
            </div>
            <CardDescription>Set the rules and thresholds for evaluation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Metric toggles */}
            <div className="space-y-3">
              {metrics.map((m) => (
                <div key={m.id} className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-sm">{m.label}</Label>
                    <p className="text-xs text-muted-foreground">{m.description}</p>
                  </div>
                  <Switch
                    checked={m.enabled}
                    onCheckedChange={() => toggleMetric(m.id)}
                  />
                </div>
              ))}
            </div>

            {/* Thresholds */}
            <div className="space-y-3 pt-4 border-t">
              <h3 className="text-sm font-medium">Thresholds</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {thresholds.map((t) => (
                  <div key={t.id} className="space-y-1.5">
                    <Label htmlFor={t.id} className="text-xs">{t.label}</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground font-mono">{t.op}</span>
                      <Input
                        id={t.id}
                        type="number"
                        step="0.01"
                        value={t.value}
                        onChange={(e) => updateThreshold(t.id, e.target.value)}
                        className={cn(
                          "font-mono text-sm",
                          dirty && "border-amber-300 focus-visible:ring-amber-400"
                        )}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
