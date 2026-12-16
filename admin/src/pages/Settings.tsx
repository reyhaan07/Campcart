import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Button, Card, ErrorBox, inputCls, Loadable, PageHeader } from "../components/ui";

export default function Settings() {
  const state = useApi(() => api.get<Record<string, unknown>>("/admin/settings"), []);
  const act = useAction();
  const [percent, setPercent] = useState("");
  const [saved, setSaved] = useState(false);
  const upiAct = useAction();
  const [upiId, setUpiId] = useState("");
  const [payee, setPayee] = useState("CampCart");
  const [upiSaved, setUpiSaved] = useState(false);

  useEffect(() => {
    if (state.data) {
      setPercent(String(Number(state.data.commission_rate_bps ?? 500) / 100));
      setUpiId(String(state.data.admin_upi_id ?? ""));
      setPayee(String(state.data.admin_upi_name ?? "CampCart"));
    }
  }, [state.data]);

  const saveUpi = async () => {
    setUpiSaved(false);
    const id = upiId.trim();
    if (id && !/^[A-Za-z0-9.\-_]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(id)) return upiAct.setError("Enter a UPI ID like name@okaxis, or leave it empty to turn UPI payments off.");
    if (payee.trim().length < 2) return upiAct.setError("Enter the name buyers should see.");
    const r = await upiAct.run(() => api.put("/admin/settings/upi", { upi_id: id, payee_name: payee.trim() }));
    if (r) { setUpiSaved(true); void state.reload(); }
  };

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
          <div className="grid max-w-xl gap-6">
          <Card title="CampCart UPI (buyers pay here)">
            <p className="mb-4 text-sm text-slate-600">
              After a seller accepts a UPI order, the buyer sees a QR code for this UPI ID with the exact amount and order number,
              pays, and enters the 12-digit UPI reference. You confirm each one under Finance → UPI to check. Leave the ID empty to offer cash only.
            </p>
            <label className="block text-sm font-medium text-slate-700">UPI ID
              <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="campcart@okaxis" className={inputCls + " mt-1 block w-full font-mono"} />
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Name shown to buyers
              <input value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={60} className={inputCls + " mt-1 block w-full"} />
            </label>
            <div className="mt-4 flex items-center gap-3">
              <Button busy={upiAct.busy} onClick={saveUpi}>Save UPI</Button>
              {upiSaved && <span className="text-sm text-emerald-700">Saved{upiId.trim() ? "; buyers can now pay by UPI" : "; UPI payments are off"}</span>}
            </div>
            {upiAct.error && <div className="mt-3"><ErrorBox message={upiAct.error} /></div>}
          </Card>
          <Card title="Platform commission">
            <p className="mb-4 text-sm text-slate-600">
              Deducted from the seller's share of every order. On UPI orders CampCart keeps it before paying the seller; on cash orders the seller owes it to CampCart. A change applies to orders placed afterwards; existing orders keep the rate they were placed at. Changes are logged.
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
          </div>
        )}
      </Loadable>
    </>
  );
}
