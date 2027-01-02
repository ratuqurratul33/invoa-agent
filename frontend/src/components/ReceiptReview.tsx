import { useState, type FormEvent } from "react";
import { useApp } from "../data/demoStore";
import { type ReceiptDraft, reviseReceipt, finishReceipt } from "../data/imports";
import { formatRupiah } from "../utils/format";

export function ReceiptReview({draft, onReview, close, busy, setBusy}: {
  draft: ReceiptDraft;
  onReview: (draft: ReceiptDraft) => void;
  close: () => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const { remote, cashAccounts, ingredients, partners, notify } = useApp();
  const [dirty,setDirty] = useState(false);
  const [error,setError] = useState("");
  const impact = draft.impact;
  if (!remote) return null;
  const {api,refresh} = remote;
  async function revise(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const amount = Math.round(Number(f.get("quantity")) * 1000);
    if (!Number.isSafeInteger(amount) || amount <= 0) return setError("Jumlah tidak valid.");
    const number = String(f.get("receipt_number")).trim();
    setBusy(true); setError("");
    try {
      const next = await reviseReceipt(api,draft,{
        ingredient_id:f.get("ingredient_id"),supplier_id:f.get("supplier_id"),
        receipt_date:f.get("receipt_date"),cash_account_id:f.get("cash_account_id"),
        quantity_scaled:amount,unit:f.get("unit"),total_price_rp:Number(f.get("total_price_rp")),
        ...(number ? {receipt_number:number} : {}),
      });
      onReview(next);
    } catch(e) { setError(e instanceof Error ? e.message : "Koreksi gagal."); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (busy || dirty || !impact || draft.needs_correction) return;
    setBusy(true); setError("");
    try {
      await finishReceipt(api,draft,"confirm");
      close(); notify("success","Pembelian bon tersimpan"); await refresh();
    } catch(e) { setError(e instanceof Error ? e.message : "Konfirmasi gagal."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={revise} onChange={()=>setDirty(true)} className="space-y-3">
    <h3 className="font-bold">Periksa bon · versi {draft.version}</h3>
    <p className="text-sm">{draft.supplier_name} · {draft.ingredient_name} · {formatRupiah(draft.total_price_rp)}</p>
    <fieldset disabled={busy} className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
      <label>Nomor bon<input className="invoa-input" name="receipt_number" required={!!draft.receipt_number} defaultValue={draft.receipt_number ?? ""}/></label>
      <label>Tanggal<input className="invoa-input" type="date" name="receipt_date" required defaultValue={draft.receipt_date ?? ""}/></label>
      <label>Pemasok<select className="invoa-input" name="supplier_id" required defaultValue={draft.supplier_id ?? ""}>
        <option value="">Pilih pemasok</option>
        {partners.filter(p=>p.active && p.role!=="customer").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <label>Bahan<select className="invoa-input" name="ingredient_id" required defaultValue={draft.ingredient_id ?? ""}>
        <option value="">Pilih bahan</option>
        {ingredients.filter(i=>i.active).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
      </select></label>
      <label>Jumlah<input className="invoa-input" type="number" name="quantity" min="0.001" step="0.001" required defaultValue={draft.quantity_scaled/1000}/></label>
      <label>Satuan<select className="invoa-input" name="unit" required defaultValue={draft.unit}>
        {["g","kg","ml","l","pcs"].map(u=><option key={u}>{u}</option>)}
      </select></label>
      <label>Total (Rp)<input className="invoa-input" name="total_price_rp" type="number" min="1" required defaultValue={draft.total_price_rp}/></label>
      <label>Akun kas<select className="invoa-input" name="cash_account_id" required defaultValue={draft.cash_account_id}>
        {cashAccounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select></label>
    </fieldset>
    {!!draft.total_discrepancy_rp && <p>Selisih total bon {formatRupiah(draft.total_discrepancy_rp)}</p>}
    {draft.needs_correction && <p role="alert">Periksa {draft.uncertain_fields.join(", ")}</p>}
    {draft.warnings.map((w,i)=><p key={i}>{w}</p>)}
    {!dirty && impact && <div className="invoa-card-alt p-3 text-sm">
      <p>Kas {formatRupiah(impact.cash_before_rp)} → {formatRupiah(impact.cash_after_rp)}</p>
      <p>Stok {impact.stock_before_base_scaled/1000} → {impact.stock_after_base_scaled/1000} {draft.base_unit}. Harga dasar HPP tetap.</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    <button className="invoa-btn invoa-btn-secondary" disabled={busy} type="submit">Periksa ulang</button>
    <button type="button" className="invoa-btn invoa-btn-primary" disabled={busy||dirty||draft.needs_correction||!impact||impact.cash_after_rp<0} onClick={confirm}>Konfirmasi pembelian</button>
  </form>;
}
