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

interface PayoutQr { upi_id: string; payee_name: string; amount_paise: number; uri: string; qr: string }

/** Pay the seller: a UPI QR for their payout UPI ID and the exact amount, to scan with the admin's phone. */
function PayoutQrBox({ sellerId, upiId, paise }: { sellerId: string; upiId: string | null | undefined; paise: number }) {
  const [qr, setQr] = useState<PayoutQr | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setQr(null); setError(null);
    if (!upiId || !(paise > 0)) return;
    let alive = true;
    const t = setTimeout(() => {
      api.get<PayoutQr>(`/admin/sellers/${sellerId}/payout-qr`, { amount_paise: paise })
        .then((d) => { if (alive) setQr(d); })
        .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "Couldn't make the QR code"); });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [sellerId, upiId, paise]);

  if (!upiId) {
    return <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">This seller hasn't added a UPI ID for payouts yet. Ask them to add it in the app: Account → Seller dashboard → <b>Payout UPI ID</b>.</p>;
  }
  return (
    <div className="mb-3 flex items-center gap-4 rounded-lg border border-slate-200 p-3">
      {qr ? <img src={qr.qr} alt={`UPI QR to pay ${money(qr.amount_paise)} to ${qr.upi_id}`} className="h-36 w-36" />
        : <div className="flex h-36 w-36 items-center justify-center rounded bg-slate-100 text-xs text-slate-500">{error ?? (paise > 0 ? "Making QR…" : "Enter an amount")}</div>}
      <div className="text-sm text-slate-700">
        <p className="font-medium">Pay {paise > 0 ? money(paise) : "the seller"} by UPI</p>
        <p className="mt-1 font-mono text-xs">{upiId}</p>
        {qr && <p className="text-xs text-slate-500">{qr.payee_name}</p>}
        <p className="mt-2 text-xs text-slate-500">Scan with your phone's UPI app (GPay, PhonePe, Paytm). After paying, enter the UTR below and press Record.</p>
      </div>
    </div>
  );
}

/** Record money moving between CampCart and a seller. Defaults to clearing the current balance. */
export function SettlementDialog({ seller, onClose, onDone }: {
  seller: { seller_id: string; store_name: string; balance: Balance; payout_upi_id?: string | null } | null; onClose: () => void; onDone: () => void;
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
      expected_balance_paise: seller!.balance.balance_paise,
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
      {seller && direction === "to_seller" && method === "upi" && (
        <PayoutQrBox sellerId={seller.seller_id} upiId={seller.payout_upi_id} paise={Math.round(Number(amount) * 100)} />
      )}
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
