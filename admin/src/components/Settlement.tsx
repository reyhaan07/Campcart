import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useAction } from "../hooks/useApi";
import { money } from "../lib/format";
import { Button, ErrorBox, inputCls, Modal } from "./ui";

export interface Balance {
  upi_earnings_paise: number; cash_commission_paise: number; paid_to_seller_paise: number; collected_from_seller_paise: number;
  balance_paise: number; owed_to_seller_paise: number; owed_by_seller_paise: number;
}

/** One line explaining who owes whom. */
export function BalanceText({ b }: { b: Balance }) {
  if (b.balance_paise > 0) return <span className="font-medium text-amber-700">CampCart owes the seller {money(b.balance_paise)}</span>;
  if (b.balance_paise < 0) return <span className="font-medium text-red-700">Seller owes CampCart {money(-b.balance_paise)}</span>;
  return <span className="text-emerald-700">Settled</span>;
}

/** Record money moving between CampCart and a seller. Defaults to clearing the current balance. */
export function SettlementDialog({ seller, onClose, onDone }: {
  seller: { seller_id: string; store_name: string; balance: Balance } | null; onClose: () => void; onDone: () => void;
}) {
  const act = useAction();
  const [direction, setDirection] = useState<"to_seller" | "from_seller">("to_seller");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("upi");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!seller) return;
    const b = seller.balance.balance_paise;
    setDirection(b < 0 ? "from_seller" : "to_seller");
    setAmount(b ? String(Math.abs(b) / 100) : "");
    setMethod("upi"); setReference(""); setNote(""); act.setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seller]);

  const submit = async () => {
    const paise = Math.round(Number(amount) * 100);
    if (!Number.isFinite(paise) || paise <= 0) return act.setError("Enter an amount greater than ₹0.");
    if (method !== "cash" && reference.trim().length < 4) return act.setError("Enter the UPI / bank reference number.");
    const ok = await act.run(() => api.post(`/admin/sellers/${seller!.seller_id}/settlements`, {
      direction, amount_paise: paise, method, reference: reference.trim() || null, note: note.trim() || null,
    }));
    if (ok) onDone();
  };

  return (
    <Modal open={!!seller} title={`Record settlement · ${seller?.store_name ?? ""}`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button busy={act.busy} onClick={submit}>Record</Button></>}>
      {seller && <p className="mb-3 text-sm text-slate-600">Current balance: <BalanceText b={seller.balance} />. Send or collect the money first, then record it here. The seller is notified.</p>}
      <fieldset className="mb-3">
        <legend className="text-sm font-medium text-slate-700">Direction</legend>
        <div className="mt-1 flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={direction === "to_seller"} onChange={() => setDirection("to_seller")} /> CampCart paid the seller</label>
          <label className="flex items-center gap-2"><input type="radio" checked={direction === "from_seller"} onChange={() => setDirection("from_seller")} /> Seller paid commission</label>
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-slate-700">Amount (₹)
          <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls + " mt-1 w-full"} />
        </label>
        <label className="text-sm font-medium text-slate-700">Method
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls + " mt-1 w-full"}>
            <option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="cash">Cash</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block text-sm font-medium text-slate-700">Reference {method !== "cash" && <span className="text-red-600">*</span>}
        <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} className={inputCls + " mt-1 w-full font-mono"} placeholder="UPI / UTR number" />
      </label>
      <label className="mt-3 block text-sm font-medium text-slate-700">Note
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={inputCls + " mt-1 w-full"} />
      </label>
      {act.error && <div className="mt-3"><ErrorBox message={act.error} /></div>}
    </Modal>
  );
}
