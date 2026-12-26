"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui/card";

interface BrandRow {
  id: string;
  brandName: string;
  preferredTone: string;
  supportedLanguages: string[];
  allowedActions: string[];
  reminderEnabled: boolean;
  reminderDelayMinutes: number;
}

const ALL_LANGS = ["en", "hi", "hinglish", "ta"];
const ALL_ACTIONS = ["reattempt", "address_update", "prepaid", "rto"];

export default function BrandsPage() {
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/brands")
      .then((r) => r.json())
      .then((d) => setBrands(d.items || []))
      .finally(() => setLoading(false));
  }, []);

  function updateLocal(id: string, patch: Partial<BrandRow>) {
    setBrands((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function toggleItem(id: string, field: "supportedLanguages" | "allowedActions", value: string) {
    const b = brands.find((x) => x.id === id);
    if (!b) return;
    const set = new Set(b[field]);
    if (set.has(value)) {
      if (set.size <= 1) return;
      set.delete(value);
    } else {
      set.add(value);
    }
    updateLocal(id, { [field]: [...set] });
  }

  async function saveBrand(b: BrandRow) {
    setSavingId(b.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/brands/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredTone: b.preferredTone,
          supportedLanguages: b.supportedLanguages,
          allowedActions: b.allowedActions,
          reminderEnabled: b.reminderEnabled,
          reminderDelayMinutes: Number(b.reminderDelayMinutes),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed to save");
      setNotice(`Saved settings for ${b.brandName}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">Brand Settings</h1>
        <p className="text-xs text-[#475569] mt-0.5">
          Configure tone, supported languages, allowed automated recovery actions, and reminders per brand.
        </p>
      </div>

      {notice && (
        <div className="rounded-md border border-[#15803D]/30 bg-green-50 px-3.5 py-2 text-xs text-[#15803D]">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-[#475569] py-8 text-center">Loading brands...</div>
      ) : brands.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-[#475569]">
            No brands yet. Import the pilot dataset or run{" "}
            <code className="font-mono bg-[#F1F5F9] px-1.5 py-0.5 rounded">npm run db:seed</code>.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {brands.map((b) => (
            <Card key={b.id}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>{b.brandName}</CardTitle>
                <Button size="sm" disabled={savingId === b.id} onClick={() => saveBrand(b)}>
                  <Save className="h-3.5 w-3.5" />
                  {savingId === b.id ? "Saving..." : "Save"}
                </Button>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[#475569] font-medium">Communication Tone</label>
                    <select
                      value={b.preferredTone}
                      onChange={(e) => updateLocal(b.id, { preferredTone: e.target.value })}
                      className="w-full h-8 rounded-md border border-[#E2E8F0] bg-white px-2 text-xs text-[#172B4D]"
                    >
                      <option value="polite_concise">Polite and Concise</option>
                      <option value="warm_friendly">Warm and Friendly</option>
                      <option value="formal_enterprise">Formal Enterprise</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[#475569] font-medium">Reminder Delay (min)</label>
                    <Input
                      type="number"
                      min={5}
                      max={1440}
                      value={b.reminderDelayMinutes}
                      onChange={(e) =>
                        updateLocal(b.id, { reminderDelayMinutes: Number(e.target.value) || 30 })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[#475569] font-medium">Supported Languages</div>
                  <div className="flex flex-wrap gap-2">
                    {ALL_LANGS.map((lang) => (
                      <label
                        key={lang}
                        className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] px-2.5 py-1 cursor-pointer bg-[#F8FAFC] text-[#172B4D]"
                      >
                        <input
                          type="checkbox"
                          checked={b.supportedLanguages.includes(lang)}
                          onChange={() => toggleItem(b.id, "supportedLanguages", lang)}
                        />
                        <span>{lang.toUpperCase()}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[#475569] font-medium">Allowed Recovery Actions</div>
                  <div className="flex flex-wrap gap-2">
                    {ALL_ACTIONS.map((act) => (
                      <label
                        key={act}
                        className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] px-2.5 py-1 cursor-pointer bg-[#F8FAFC] text-[#172B4D]"
                      >
                        <input
                          type="checkbox"
                          checked={b.allowedActions.includes(act)}
                          onChange={() => toggleItem(b.id, "allowedActions", act)}
                        />
                        <span>{act.replace(/_/g, " ")}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={b.reminderEnabled}
                    onChange={(e) => updateLocal(b.id, { reminderEnabled: e.target.checked })}
                  />
                  <span className="text-[#172B4D] font-medium">
                    Enable single polite follow-up reminder
                  </span>
                </label>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
