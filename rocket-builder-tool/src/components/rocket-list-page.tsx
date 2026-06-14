import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useOsdkObjects, useOsdkAction } from "@osdk/react/experimental";
import { rocket, $Actions } from "../../.osdk/src";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Rocket, Plus, Trash2, Wrench, Flame, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { SimulationPanel, type SavedSimulation } from "./simulation-panel";
import { AnalysisPanel } from "./analysis-panel";

export function RocketListPage() {
  const navigate = useNavigate();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [activeTab, setActiveTab] = useState("build");
  const [savedSims, setSavedSims] = useState<SavedSimulation[]>([]);

  const { data: rockets, isLoading } = useOsdkObjects(rocket, {
    orderBy: { rocketName: "asc" },
    pageSize: 100,
  });

  const { applyAction: createRocketAction, isPending: isCreating } = useOsdkAction($Actions.createRocket);
  const { applyAction: deleteRocketAction } = useOsdkAction($Actions.deleteRocket);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    const id = crypto.randomUUID();
    await createRocketAction({
      rocketId: id,
      rocketName: newName.trim(),
      rocketDescription: newDesc.trim() || undefined,
    });
    setShowCreate(false);
    setNewName("");
    setNewDesc("");
    navigate(`/rocket/${id}`);
  };

  const handleDelete = async (r: NonNullable<typeof rockets>[number]) => {
    await deleteRocketAction({ rocket: r });
    toast("Rocket deleted");
  };

  return (
    <div className="min-h-screen bg-obsidian">
      {/* Header */}
      <header className="px-6 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Rocket className="h-6 w-6 text-cyan" strokeWidth={1.5} />
            <h1
              className="text-[28px] font-bold tracking-tight text-text-primary"
              style={{ fontFamily: "Outfit, sans-serif" }}
            >
              Launch Lab
            </h1>
          </div>

          {/* Build/Simulate Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="h-9 rounded-lg bg-slate-card">
              <TabsTrigger
                value="build"
                className="gap-1.5 rounded-md px-4 text-xs font-semibold data-[state=active]:bg-cyan/10 data-[state=active]:text-cyan"
              >
                <Wrench className="h-3.5 w-3.5" />
                Build
              </TabsTrigger>
              <TabsTrigger
                value="simulate"
                className="gap-1.5 rounded-md px-4 text-xs font-semibold data-[state=active]:bg-cyan/10 data-[state=active]:text-cyan"
              >
                <Flame className="h-3.5 w-3.5" />
                Simulate
              </TabsTrigger>
              <TabsTrigger
                value="analysis"
                className="gap-1.5 rounded-md px-4 text-xs font-semibold data-[state=active]:bg-cyan/10 data-[state=active]:text-cyan"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Analyze
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </header>

      {/* Tab Content */}
      {activeTab === "build" ? (
        <main className="mx-auto max-w-5xl px-6 py-6">
          {/* New Rocket button */}
          <div className="mb-4">
            <Button
              onClick={() => setShowCreate(true)}
              className="rounded-lg bg-cyan px-4 py-2 text-sm font-semibold text-obsidian hover:bg-cyan/90"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              New rocket
            </Button>
          </div>

          {/* Rocket File List */}
          {isLoading ? (
            <div className="flex items-center justify-center py-24">
              <p className="text-sm text-text-secondary">Loading rockets...</p>
            </div>
          ) : !rockets || rockets.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24">
              <Rocket className="mb-4 h-12 w-12 text-text-secondary/30" strokeWidth={1} />
              <p className="text-sm font-medium text-text-secondary">No rockets yet</p>
              <p className="mt-1 text-sm text-text-secondary/60">Create your first rocket to get started</p>
            </div>
          ) : (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: "#1A1D27",
                border: "1px solid rgba(255,255,255,0.06)",
              }}
            >
              {rockets.map((r, index) => (
                <div
                  key={r.$primaryKey}
                  onClick={() => navigate(`/rocket/${r.rocketId}`)}
                  className="group relative flex cursor-pointer items-start gap-4 px-5 py-4 transition-colors duration-150 hover:bg-[rgba(255,255,255,0.03)]"
                  style={{
                    borderBottom: index < rockets.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none",
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") navigate(`/rocket/${r.rocketId}`);
                  }}
                >
                  {/* Left: Icon + Name + ID */}
                  <div className="flex items-start gap-3 min-w-[200px] shrink-0">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan/8 text-cyan">
                      <Rocket className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0">
                      <h3
                        className="truncate text-sm font-semibold text-text-primary"
                        style={{ fontFamily: "Outfit, sans-serif" }}
                      >
                        {r.rocketName ?? "Untitled"}
                      </h3>
                      <p
                        className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary/60"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {r.rocketId.slice(0, 8)}
                      </p>
                    </div>
                  </div>

                  {/* Right: Description */}
                  <div className="flex-1 min-w-0 pt-0.5">
                    {r.rocketDescription ? (
                      <p className="text-sm leading-relaxed text-text-secondary">{r.rocketDescription}</p>
                    ) : (
                      <p className="text-sm italic text-text-secondary/30">No description</p>
                    )}
                  </div>

                  {/* Delete button (visible on hover) */}
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      handleDelete(r);
                    }}
                    className="ml-2 shrink-0 rounded-lg p-1.5 text-text-secondary/30 opacity-0 transition-all hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
                    aria-label="Delete rocket"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </main>
      ) : activeTab === "simulate" ? (
        <main className="h-[calc(100vh-65px)]">
          <SimulationPanel savedSimulations={savedSims} setSavedSimulations={setSavedSims} />
        </main>
      ) : activeTab === "analysis" ? (
        <main className="flex-1 h-[calc(100vh-65px)]">
          <AnalysisPanel savedSimulations={savedSims} />
        </main>
      ) : null}

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent
          className="sm:max-w-md"
          style={{
            background: "#1A1D27",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-lg text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
              New rocket
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Rocket name
              </Label>
              <Input
                value={newName}
                onChange={e => setNewName(e.target.value)}
                placeholder="e.g. Saturn V Scale Model"
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 focus-visible:ring-cyan"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Description (optional)
              </Label>
              <Textarea
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="Brief description of this rocket build"
                rows={2}
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 focus-visible:ring-cyan"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border-border-subtle text-sm text-text-secondary hover:bg-secondary hover:text-text-primary"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={!newName.trim() || isCreating}
              className="rounded-lg bg-cyan text-sm font-semibold text-obsidian hover:bg-cyan/90"
            >
              {isCreating ? "Creating..." : "Create rocket"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
