"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Play, Wifi, WifiOff, Loader2 } from "lucide-react"

export function AppHeader() {
  const [isConnected] = useState(true) // Mock state for now
  const [isRunning, setIsRunning] = useState(false)

  const handleRunFlow = async () => {
    try {
      setIsRunning(true)
      const response = await fetch("/api/trigger-run", {
        method: "POST",
      })
      if (!response.ok) {
        throw new Error("Failed to run flow")
      }
      const data = await response.json()
      console.log("Run completed:", data)
      // Note: In a real app, we'd trigger a context refresh or emit an event here
      alert("Flow completed successfully! Run ID: " + data.run_id)
    } catch (error) {
      console.error(error)
      alert("Error triggering flow.")
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b px-6 justify-between bg-background">
      <div className="flex items-center gap-4">
        <h1 className="text-xl font-semibold tracking-tight">EvalStream Workbench</h1>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {isConnected ? (
            <>
              <Wifi className="h-4 w-4 text-emerald-500" />
              <span>Connected to Langflow</span>
            </>
          ) : (
            <>
              <WifiOff className="h-4 w-4 text-destructive" />
              <span>Disconnected</span>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-4">
        <Button 
          size="sm" 
          onClick={handleRunFlow}
          disabled={isRunning}
          className="gap-2 bg-emerald-500 hover:bg-emerald-600 text-white"
        >
          {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {isRunning ? "Running..." : "Run Flow"}
        </Button>
      </div>
    </header>
  )
}
