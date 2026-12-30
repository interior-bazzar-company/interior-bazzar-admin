import { useState } from "react";
import AdminOpsService from "../../../api/modules/adminOps";
import type { DealPaymentLinkRow } from "../../../api/modules/adminOps";
import { Alert, Button, DateInput, FormField, Input, ModalShell, Notice, SelectInput, Textarea } from "../../ui";
import { inr } from "../../ui/format";
import { errMessage } from "../../../api/apiService";
import { call } from "./api";

const MODES = [
  { v: "Bank transfer", l: "Bank transfer (NEFT/RTGS/IMPS)" },
  { v: "UPI", l: "UPI" },
  { v: "Cash", l: "Cash" },
  { v: "Cheque", l: "Cheque" },
  { v: "Other", l: "Other offline" },
];

export default function MarkPaidOfflineModal({
  link,
  onClose,
  onSuccess,
}: {
  link: DealPaymentLinkRow;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const defaultRupees = (link.amountPaise / 100).toFixed(link.amountPaise % 100 ? 2 : 0);
  const today = new Date().toISOString().slice(0, 10);

  const [amountRupees, setAmountRupees] = useState(defaultRupees);
  const [mode, setMode] = useState("Bank transfer");
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);
  const [dealRef, setDealRef] = useState(link.dealRef || "");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const parsedPaise = Math.round(Number(amountRupees || 0) * 100);
  const changed = parsedPaise > 0 && parsedPaise !== link.amountPaise;

  const submit = async () => {
    setErr(null);
    if (!Number.isFinite(parsedPaise) || parsedPaise <= 0) {
      setErr("Enter a valid paid amount greater than ₹0.");
      return;
    }
    setBusy(true);
    try {
      const res = await call(AdminOpsService.markPaymentLinkPaid(link.id, {
        amountPaise: parsedPaise,
        paymentMode: mode,
        paymentReference: reference.trim() || undefined,
        paymentDate: paymentDate || undefined,
        notes: notes.trim() || undefined,
        dealRef: !link.dealRef && dealRef.trim() ? dealRef.trim() : undefined,
      }));
      const rzpNote = res.razorpayCancelled ? " Open Razorpay link cancelled." : "";
      onSuccess(`Marked paid offline (${inr(parsedPaise)} via ${mode}).${rzpNote}`);
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      ico="cash"
      tone="success"
      title="Mark payment link paid offline"
      sub={`${link.plinkId} · Link amount ${inr(link.amountPaise)}`}
      onClose={onClose}
      actions={
        <div className="flex items-center gap-2">
          <Button color="secondary" isDisabled={busy} onClick={onClose}>Cancel</Button>
          <Button color="primary" isLoading={busy} onClick={() => void submit()}>
            Confirm paid offline
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Notice tone="info">
          Marks this link as <b>Paid</b>, attempts to cancel the live Razorpay link so the client cannot pay twice,
          updates the invoice &amp; ledger, and records the actual amount paid below.
        </Notice>
        {err ? <Alert tone="bad">{err}</Alert> : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Actual amount paid (₹)" req hint={`Original link: ${inr(link.amountPaise)}`}>
            <Input
              type="number"
              value={amountRupees}
              onChange={setAmountRupees}
              ph="e.g. 25000"
            />
          </FormField>
          <FormField label="Payment mode" req>
            <SelectInput value={mode} onChange={setMode} options={MODES} />
          </FormField>
        </div>

        {changed ? (
          <Alert tone="warn">
            Amount paid ({inr(parsedPaise)}) differs from the link amount ({inr(link.amountPaise)}).
            The ledger and any auto-created invoice will record <b>{inr(parsedPaise)}</b>.
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Reference / UTR (optional)">
            <Input value={reference} onChange={setReference} ph="e.g. UTR123456789" />
          </FormField>
          <FormField label="Payment date">
            <DateInput value={paymentDate} onChange={setPaymentDate} />
          </FormField>
        </div>

        {!link.dealRef ? (
          <FormField label="Link to Deal ref (optional)" hint="Attach so this payment counts in Deal totals.">
            <Input value={dealRef} onChange={setDealRef} ph="e.g. DL-2593" />
          </FormField>
        ) : null}

        <FormField label="Notes (optional)">
          <Textarea rows={2} value={notes} onChange={setNotes} ph="Who confirmed receipt, bank account, etc." />
        </FormField>
      </div>
    </ModalShell>
  );
}
