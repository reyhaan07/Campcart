import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Button, Card, ErrorBox, inputCls, Loadable, PageHeader } from "../components/ui";

export default function Settings() {
  const state = useApi(() => api.get<Record<string, unknown>>("/admin/settings"), []);
  const act = useAction();
  const [percent, setPercent] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (state.data) setPercent(String(Number(state.data.commission_rate_bps ?? 500) / 100));
  }, [state.data]);

  const save = async () => {
    setSaved(false);
    const bps = Math.round(Number(percent) * 100);
    if (!Number.isFinite(bps) || bps < 0 || bps > 5000) return act.setError("Enter a commission between 0% and 50%.");
    const r = await act.run(() => api.put<Record<string, unknown>>("/admin/settings/commission", { commission_rate_bps: bps }));
    if (r) { state.setData(r); setSaved(true); }
  };

  return (
    <>
      <PageHeader title="Settings" />
      <Loadable state={state}>
        {() => (
          <Card title="Platform commission" className="max-w-xl">
            <p className="mb-4 text-sm text-slate-600">
              Deducted from the seller's share of every order. A change applies to orders placed afterwards; existing orders keep the rate they were placed at. Changes are logged.
            </p>
            <div className="flex items-end gap-3">
              <label className="text-sm font-medium text-slate-700">Rate (%)
                <input type="number" min={0} max={50} step={0.1} value={percent} onChange={(e) => setPercent(e.target.value)} className={inputCls + " mt-1 block w-32"} />
              </label>
              <Button busy={act.busy} onClick={save}>Save</Button>
              {saved && <span className="text-sm text-emerald-700">Saved</span>}
            </div>
            {act.error && <div className="mt-3"><ErrorBox message={act.error} /></div>}
          </Card>
        )}
      </Loadable>
    </>
  );
}
