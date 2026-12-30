/* =====================================================================
   INVOICE — the builder body and the pieces the detail page borrows.

   The same two-column builder the quotation has (Quotations/Form.tsx
   BuilderBody): numbered steps down the left, one summary rail on the right
   carrying the only Save on the page. What an invoice adds is step 3 —
   the payment details and the proof of it. Issue does not need them: it
   numbers and freezes the invoice and records no payment; the money is
   logged with Record payment, which writes the deal ledger.
   ===================================================================== */
import { useRef, useState } from "react";
import AdminOpsService from "../../../api/modules/adminOps";
import type { InvoiceSaveInput } from "../../../api/modules/adminOps";
import { CommonService } from "../../../api/modules/common";
import {
  Alert, Button, Card, DateInput, FieldRow, FormField, FormSection, Icon, IconButton, Input, PageHeader, Pill,
  SectionHead, SelectInput, Table, Textarea, Timeline,
} from "../../ui";
import { BuilderLayout, BuilderSummary, FeatureFold, StepHead } from "../Quotations/bits";
import { inr, fmtDate } from "../../ui/format";
import { useNav } from "../../shell/AdminShell";
import { useShell } from "../../shell/ShellContext";
import { AppExceptions, SERVICE_MESSAGE, errMessage } from "../../../api/apiService";
import { usePlanCatalogue } from "../Quotations/api";
import { DEFAULT_INVOICE_TERMS, STATES, planLabel } from "../Quotations/helpers";
import { OptionalTermsPicker } from "../Quotations/bits";
import { call, paiseToRupees, rupeesToPaise } from "./api";
import type { InvoiceRow } from "./api";
import { addonsOf, blockersOf, planItemOf } from "./helpers";

/* The five the prototype offers. Free text server-side, so the list is a
   convenience, not a constraint — an unknown stored mode still shows. */
const PAY_MODES = ["NEFT", "IMPS", "UPI", "RTGS", "Cheque"];

/* What the remark usually is, one click away. Free text underneath for
   everything else -- the server only insists that it is not empty. */
const REMARK_PRESETS = ["Slot booking", "Installment 1", "Installment 2",
  "Installment 3", "Installment 4", "Installment 5"];

/* ============================================================== the body === */
export function BuilderBody({ inv, onSaved, detail }: { inv: InvoiceRow; onSaved: () => void; detail: string }) {
  const plan = planItemOf(inv);
  const addons = addonsOf(inv);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* The one control whose CHOICE changes what else is on screen; the rest are
     read from the DOM at save time, same as the quotation builder. */
  const [taxMode, setTaxMode] = useState(inv.taxMode);
  const [manualOverride, setManualOverride] = useState(!!inv.manualOverride || !inv.quotationId || !inv.dealRef);
  const [includePlan, setIncludePlan] = useState(!!plan);
  const [termsText, setTermsText] = useState(inv.terms || DEFAULT_INVOICE_TERMS);
  const { toast } = useShell();
  const { go } = useNav();

  const v = (id: string) =>
    (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value ?? "";

  const patch = (): InvoiceSaveInput => {
    const amtPaise = rupeesToPaise(v("nvAmt"));
    const sel = v("nvRemark");
    const remark = (sel === "other" ? v("nvRemarkOther") : sel).trim();
    const rawDeal = v("nvDealRef").trim();
    const rawQuote = v("nvQuoteId").trim();
    const amountChanged = !!plan && (amtPaise !== plan.amountPaise || remark !== (plan.remark || ""));
    return {
      rowVersion: inv.rowVersion,
      dealRef: rawDeal || null,
      quotationId: rawQuote ? Number(rawQuote) || null : null,
      manualOverride,
      billingName: v("nvBillName"),
      billingBusiness: v("nvBillBiz"),
      billingEmail: v("nvBillEmail"),
      billingPhone: v("nvBillPhone"),
      billingCity: v("nvBillCity"),
      billingState: v("nvBillState"),
      billingAddress: v("nvBillAddr"),
      billingGstin: v("nvBillGstin").trim() || null,
      invoiceDate: v("nvDate") || undefined,
      dueDate: v("nvDue") || undefined,
      placeOfSupply: v("nvPos") || undefined,
      gstRate: v("nvGst") ? Number(v("nvGst")) : undefined,
      taxMode,
      notes: v("nvNotes"),
      terms: v("nvTerms"),
      paymentDate: v("nvPayDate") || undefined,
      paymentMode: v("nvPayMode") || undefined,
      paymentReference: v("nvPayRef"),
      includePlan,
      ...(includePlan && plan ? {
        planDescription: v("nvPlanDesc"),
        planHsn: v("nvPlanHsn"),
        installmentSeq: v("nvSeq") ? Number(v("nvSeq")) : null,
        installmentCount: v("nvCount") ? Number(v("nvCount")) : null,
        planAmountPaise: amountChanged ? amtPaise : undefined,
        planRemark: remark || undefined,
      } : {}),
      addons: addons.map((a) => ({
        itemId: a.id, description: v("a-nm-" + a.id), hsn: v("a-hs-" + a.id),
        amountPaise: rupeesToPaise(v("a-am-" + a.id)),
      })),
    };
  };

  const save = () => {
    const body = patch();
    if (body.planAmountPaise !== undefined && body.quotationId && !manualOverride && !body.planRemark) {
      setErr("A remark is required — or enable Manual Override to edit amounts freely.");
      return;
    }
    setErr(null); setBusy(true);
    call(AdminOpsService.saveInvoice(inv.id, body))
      .then(() => { toast("Saved."); go("#/invoices/" + inv.id); })
      .catch((e: unknown) => { setErr(errMessage(e)); setBusy(false); });
  };

  const withQuietSave = (label: string, then: (rowVersion: number) => Promise<unknown>) => {
    setErr(null); setBusy(true);
    call(AdminOpsService.saveInvoice(inv.id, patch()))
      .then((row: InvoiceRow) => then(row.rowVersion))
      .then(() => { toast(label); onSaved(); })
      .catch((e: unknown) => setErr(errMessage(e)))
      .finally(() => setBusy(false));
  };
  const togglePlan = (nextInclude: boolean) => {
    setIncludePlan(nextInclude);
    withQuietSave(nextInclude ? "Plan block added." : "Plan block removed.", (rowVersion) =>
      call(AdminOpsService.saveInvoice(inv.id, { ...patch(), rowVersion, includePlan: nextInclude })));
  };
  const addAddon = () => withQuietSave("Charge added.", (rowVersion) =>
    call(AdminOpsService.addInvoiceAddon(inv.id, { rowVersion })));
  const removeAddon = (itemId: number) => withQuietSave("Charge removed.", (rowVersion) =>
    call(AdminOpsService.removeInvoiceAddon(inv.id, itemId, rowVersion)));

  const dealTo = inv.dealRef ? "#/deals/" + inv.dealRef : null;
  const quoteTo = inv.quotationId ? "#/quotations/" + inv.quotationId : null;

  const lines = [
    ...(plan ? [{
      k: "Plan" + (plan.installmentCount
        ? " · installment " + plan.installmentSeq + " of " + plan.installmentCount : ""),
      v: inr(plan.amountPaise),
    }] : []),
    ...(addons.length ? [{ k: "One-off charges", v: inr(addons.reduce((a, i) => a + i.amountPaise, 0)) }] : []),
    { k: "Subtotal", v: inr(inv.subtotalPaise), rule: true },
    { k: taxMode !== "not_applicable" ? "Taxable value" : "Amount", v: inr(inv.taxableTotalPaise), rule: true },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        eyebrow="Step 2 of 2"
        title="Edit invoice draft"
        back={{ label: "Back to the invoice", to: detail }}
        meta={<>
          <Pill dot text="Draft" />
          {dealTo
            ? <a href={dealTo} data-go={dealTo} className="font-mono text-brand-secondary tnum"
                onClick={(e) => { e.preventDefault(); go(dealTo); }}>{inv.dealRef}</a>
            : <Pill xs text="Standalone" tone="neutral" />}
          {quoteTo
            ? <a href={quoteTo} data-go={quoteTo} className="font-mono text-brand-secondary tnum"
                onClick={(e) => { e.preventDefault(); go(quoteTo); }}>{inv.quotationNumber || "quotation #" + inv.quotationId}</a>
            : <Pill xs text="No quotation" tone="neutral" />}
          <span className="font-mono tnum">Number assigned on issue</span>
        </>}
        actions={<Button color="primary" ico="quote" onClick={() => go("#/invoices/" + inv.id + "?mode=preview")}>
          Preview &amp; issue</Button>} />

      {err ? <Alert tone="bad" title="Could not save this invoice.">{err}</Alert> : null}

      <BuilderLayout
        form={<>
          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={1} title="Billing & dates" hint="all fields directly editable — leave Deal / Quote blank for standalone" />
            <Card>
              <FormSection>
                <FieldRow cols={3}>
                  <FormField id="nvBillName" label="Customer / Billing name" req>
                    <Input id="nvBillName" defaultValue={inv.billing.name || ""} ph="Full name" />
                  </FormField>
                  <FormField id="nvBillBiz" label="Business / Company">
                    <Input id="nvBillBiz" defaultValue={inv.billing.business || ""} ph="Company name (optional)" />
                  </FormField>
                  <FormField id="nvBillPhone" label="Phone">
                    <Input id="nvBillPhone" defaultValue={inv.billing.phone || ""} ph="+91..." />
                  </FormField>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="nvBillEmail" label="Email">
                    <Input id="nvBillEmail" type="email" defaultValue={inv.billing.email || ""} ph="billing@example.com" />
                  </FormField>
                  <FormField id="nvBillGstin" label="Customer GSTIN">
                    <Input id="nvBillGstin" mono defaultValue={inv.billing.gstin || ""} ph="Optional" />
                  </FormField>
                  <FormField id="nvBillAddr" label="Billing address">
                    <Input id="nvBillAddr" defaultValue={inv.billing.address || ""} ph="Full billing address" />
                  </FormField>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="nvBillCity" label="City">
                    <Input id="nvBillCity" defaultValue={inv.billing.city || ""} ph="City" />
                  </FormField>
                  <FormField id="nvBillState" label="State">
                    <SelectInput id="nvBillState" defaultValue={inv.billing.state || ""}
                      options={[{ v: "", l: "Select state…" }, ...STATES.map((s) => ({ v: s, l: s }))]} />
                  </FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField id="nvDealRef" label="Deal ref">
                      <Input id="nvDealRef" mono defaultValue={inv.dealRef || ""} ph="Optional" />
                    </FormField>
                    <FormField id="nvQuoteId" label="Quote ID">
                      <Input id="nvQuoteId" type="number" mono defaultValue={inv.quotationId ? String(inv.quotationId) : ""} ph="Optional" />
                    </FormField>
                  </div>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="nvDate" label="Invoice date">
                    <DateInput id="nvDate" defaultValue={inv.invoiceDate} className="w-full" />
                  </FormField>
                  <FormField id="nvDue" label="Due date" hint="Drives Overdue on the list.">
                    <DateInput id="nvDue" defaultValue={inv.dueDate} className="w-full" />
                  </FormField>
                  <FormField id="nvPos" label="Place of supply" hint="Drives the CGST/SGST ↔ IGST split.">
                    <SelectInput id="nvPos" defaultValue={inv.placeOfSupply}
                      options={STATES.map((s) => ({ v: s, l: s }))} />
                  </FormField>
                </FieldRow>
                <label className="flex items-center gap-2 pt-1 text-xs font-medium text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={manualOverride}
                    onChange={(e) => setManualOverride(e.target.checked)}
                    className="size-4 accent-brand-solid"
                  />
                  Manual Override — edit any amount freely (bypasses deal cap &amp; quotation-total lock)
                </label>
              </FormSection>
            </Card>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={2} title="Plan and charges" />
            <Card flush>
              <PlanBlock inv={inv} plan={plan} busy={busy} onTogglePlan={togglePlan} />
              <AddonBlock addons={addons} busy={busy} onAdd={addAddon} onRemove={removeAddon} />
            </Card>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={3} title="Payment received" hint="optional — Issue records no payment" />
            <Card>
              <FormSection>
                <FieldRow cols={3}>
                  <FormField id="nvPayDate" label="Date received">
                    <DateInput id="nvPayDate" defaultValue={inv.paymentDate || ""} className="w-full" />
                  </FormField>
                  <FormField id="nvPayMode" label="Mode">
                    <SelectInput id="nvPayMode" defaultValue={inv.paymentMode}
                      options={PAY_MODES.concat(inv.paymentMode && PAY_MODES.indexOf(inv.paymentMode) < 0
                        ? [inv.paymentMode] : []).map((m) => ({ v: m, l: m }))} />
                  </FormField>
                  <FormField id="nvPayRef" label="Reference / UTR"
                    hint="Without it the payment cannot be reconciled against the bank.">
                    <Input id="nvPayRef" defaultValue={inv.paymentReference} mono ph="NEFT0026JUN4471" />
                  </FormField>
                </FieldRow>
                <ProofsBlock inv={inv} onChanged={onSaved} />
              </FormSection>
            </Card>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={4} title="Notes and terms" />
            <Card>
              <FormSection>
                <FormField id="nvNotes" label="Notes (customer-facing)">
                  <Textarea id="nvNotes" rows={3} defaultValue={inv.notes}
                    ph="Anything the customer should read alongside the figures." />
                </FormField>
                <FormField id="nvTerms" label="Payment terms">
                  <Textarea id="nvTerms" rows={7} value={termsText} onChange={setTermsText} />
                  <OptionalTermsPicker value={termsText} defaults={DEFAULT_INVOICE_TERMS} onChange={setTermsText} />
                </FormField>
              </FormSection>
            </Card>
          </section>
        </>}
        rail={
          <BuilderSummary lines={lines}
            gstId="nvGst" gstRate={inv.gstRate} taxMode={taxMode} onTaxMode={setTaxMode}
            placeOfSupply={inv.placeOfSupply}
            cgstPaise={inv.cgstPaise} sgstPaise={inv.sgstPaise} igstPaise={inv.igstPaise}
            grandTotalPaise={inv.grandTotalPaise} blockers={blockersOf(inv).map((b) => ({ text: b }))}
            busy={busy} onSave={save} saveLabel="Save changes" saveAct="in-save-all" />
        } />
    </div>
  );
}

/* The plan line as the quotation left it, then the three fields that may
   change it. There is no reconciliation against the quotation's arithmetic:
   the team can bill any amount, with a mandatory remark saying what it IS.

   The feature chips are the tier itself, read back off the plan catalogue by
   the name stored on the line -- the same match the detail page and the
   quotation builder make. A hand-typed name, or a tier since retired, simply
   renders without them. */
function PlanBlock({ inv, plan, busy, onTogglePlan }: {
  inv: InvoiceRow; plan: ReturnType<typeof planItemOf>; busy: boolean; onTogglePlan: (v: boolean) => void;
}) {
  const { plans } = usePlanCatalogue();
  const stored = plan ? plan.remark || "" : "";
  const storedIsPreset = REMARK_PRESETS.indexOf(stored) >= 0;
  const [remark, setRemark] = useState(stored ? (storedIsPreset ? stored : "other") : "other");
  if (!plan) return (
    <div className="flex items-center justify-between gap-3 p-5">
      <span className="text-sm text-tertiary">No main line item — using charges below only.</span>
      <Button size="xs" color="secondary" ico="plus" isDisabled={busy} onClick={() => onTogglePlan(true)}>
        Add main line item
      </Button>
    </div>
  );
  const cat = plans.find((c) => planLabel(c) === plan.description);
  const feats = cat ? (cat.features || []).map((f) => (typeof f === "string" ? f : f.text)).filter(Boolean) : [];
  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold text-primary">{plan.description || "Main line item"}</div>
          <div className="mt-0.5 text-sm text-tertiary">
            {inv.quotationNumber || (inv.quotationId ? `Quotation #${inv.quotationId}` : "Standalone")} ·{" "}
            {plan.installmentCount
              ? "installment " + plan.installmentSeq + " of " + plan.installmentCount
              : "full amount"}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="shrink-0 font-mono text-display-xs font-semibold text-primary tnum">
            {inr(plan.amountPaise)}
          </div>
          <Button size="xs" color="tertiary-destructive" isDisabled={busy} onClick={() => onTogglePlan(false)}>
            Remove
          </Button>
        </div>
      </div>

      <FeatureFold feats={feats} />

      <FieldRow cols={2}>
        <FormField id="nvPlanDesc" label="Description">
          <Input id="nvPlanDesc" defaultValue={plan.description} ph="e.g. Subscription / Consulting" />
        </FormField>
        <div className="grid grid-cols-3 gap-2">
          <FormField id="nvPlanHsn" label="HSN / SAC">
            <Input id="nvPlanHsn" mono defaultValue={plan.hsn || "998314"} />
          </FormField>
          <FormField id="nvSeq" label="Inst. #">
            <Input id="nvSeq" type="number" defaultValue={plan.installmentSeq ? String(plan.installmentSeq) : ""} ph="Opt." />
          </FormField>
          <FormField id="nvCount" label="Of total">
            <Input id="nvCount" type="number" defaultValue={plan.installmentCount ? String(plan.installmentCount) : ""} ph="Opt." />
          </FormField>
        </div>
      </FieldRow>

      <FieldRow cols={3}>
        <FormField id="nvAmt" label="Amount ₹">
          <Input id="nvAmt" type="number" defaultValue={paiseToRupees(plan.amountPaise)} mono />
        </FormField>
        <FormField id="nvRemark" label="Remark">
          <SelectInput id="nvRemark" value={remark} onChange={setRemark}
            options={REMARK_PRESETS.map((r) => ({ v: r, l: r })).concat([{ v: "other", l: "Other / Custom…" }])} />
        </FormField>
        {remark === "other" ? (
          <FormField id="nvRemarkOther" label="Custom remark">
            <Input id="nvRemarkOther" defaultValue={storedIsPreset ? "" : stored}
              ph="e.g. Registration amount, balance payment" />
          </FormField>
        ) : null}
      </FieldRow>
    </div>
  );
}

/* A one-off charge has an amount and nothing else -- no term, no quantity, no
   discount column. The button leads, because on an invoice with no charges the
   only question is whether you want one. */
function AddonBlock({ addons, busy, onAdd, onRemove }: {
  addons: ReturnType<typeof addonsOf>; busy: boolean;
  onAdd: () => void; onRemove: (itemId: number) => void;
}) {
  /* The same head the quotation's charges wear — title left, the one entry
     point right — so the two builders' second cards read as one drawing. */
  const add = (
    <Button color="secondary" size="xs" ico="plus" data-act="in-addon-add" isDisabled={busy} onClick={onAdd}>
      Add a charge</Button>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-secondary p-5">
      <SectionHead className="mb-0" title="One-off charges" right={add} />
      {addons.length ? <Table
        cols={[{ label: "#", w: "36px" }, { label: "Description" }, { label: "HSN / SAC", w: "120px" },
          { label: "Amount ₹", cls: "n", w: "150px" }, { label: "", cls: "acts", w: "44px" }]}
        rows={addons.map((it, ix) => (
          <tr key={it.id}>
            <td className="faint">{ix + 1}</td>
            <td><Input id={"a-nm-" + it.id} defaultValue={it.description} ariaLabel="Description" /></td>
            <td><Input id={"a-hs-" + it.id} defaultValue={it.hsn || ""} ariaLabel="HSN or SAC" mono /></td>
            <td className="n">
              <Input id={"a-am-" + it.id} type="number" ariaLabel="Amount in rupees" mono
                inputClassName="text-right" defaultValue={String(Math.round(it.amountPaise / 100))} />
            </td>
            <td className="acts">
              <IconButton ico="x" size="xs" label="Remove charge" data-act="in-addon-del"
                isDisabled={busy} onClick={() => onRemove(it.id)} />
            </td>
          </tr>
        ))}
      /> : null}
    </div>
  );
}

/* The rail is `BuilderSummary` in Quotations/bits now — one drawing for both
   builders, carrying the figures, the tax decision and the one Save. */

/* ---------------------------------------------------------------- proof --- */
/* One line, not a section: whether a payment proof is on file, and the
   button that attaches one. Internal evidence — it never reaches the document,
   and saying so beside it is cheaper than explaining it later.

   Attaching is a DRAFT-only affordance, because the server allows it nowhere
   else (InvoicesController.AttachProof). Issue does not require a proof any
   more (it records no payment). On an issued invoice this block still LISTS
   what is on file -- it just offers no button that would be refused. */
export function ProofsBlock({ inv, onChanged }: { inv: InvoiceRow; onChanged: () => void }) {
  const { toast } = useShell();
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const proofs = (inv.proofs || []).filter((p) => !p.removed);
  const isDraft = inv.status === "draft";

  /* Straight to S3 with a presigned PUT, then the API is told where it landed
     — the same route every other image on the platform takes. The bytes do not
     go through Django: a phone photo of a bank slip is precisely the payload a
     proxied multipart POST drops, and a proof that fails to attach blocks the
     issue. No cropper: this is evidence, and cropping evidence is not a feature. */
  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    setPct(0);
    try {
      const res = await CommonService.getUploadUrl({
        fileName: file.name, fileType: file.type || "application/octet-stream",
        for: "PaymentScreenshot",
      });
      if (!res.response) throw new Error(res.message || "Could not get an upload URL.");
      await CommonService.uploadToS3WithProgress(res.data.uploadUrl, file, setPct);
      await call(AdminOpsService.attachInvoiceProof(inv.id, {
        fileUrl: res.data.fileUrl, filename: file.name,
        mime: file.type || "", bytes: file.size,
      }));
      onChanged();
      toast("Proof attached.");
    } catch (e: unknown) {
      /* The S3 leg throws a plain Error whose text we wrote ("S3 upload failed
         with status 403"), which is worth showing; errMessage() only knows the
         API envelope and would flatten it to the generic line. */
      toast(e instanceof AppExceptions ? errMessage(e)
        : (e instanceof Error && e.message) || SERVICE_MESSAGE, "bad");
    } finally {
      setBusy(false);
      setPct(0);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-sm">
          {/* THE STATE FIRST, then the caveat: whether the issue guard is
              satisfied is the only thing being asked here. */}
          {proofs.length
            ? <b className="inline-flex items-center gap-1 font-medium text-success-primary">
                <Icon name="check" size="xs" />
                {proofs.length} proof{proofs.length === 1 ? "" : "s"}{" "}
                {isDraft ? "attached" : "on file"}</b>
            : isDraft
              ? <b className="font-medium text-quaternary">No payment proof attached yet</b>
              : <b className="font-medium text-quaternary">No proof on file</b>}{" "}
          <span className="text-tertiary">· internal record, never shown to the customer</span>
        </span>
        {isDraft
          ? <>
              <Button color="secondary" size="xs" ico="plus" isDisabled={busy}
                onClick={() => fileRef.current?.click()}>
                {busy ? (pct && pct < 100 ? "Uploading " + pct + "%" : "Attaching…") : "Attach payment proof"}</Button>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={upload} />
            </>
          : <span className="text-sm text-tertiary">Frozen with the invoice at issue</span>}
      </div>
      {proofs.length
        ? <div className="flex flex-wrap gap-1.5">
            {proofs.map((p) => (p.url
              ? <a key={p.id} href={p.url} target="_blank" rel="noreferrer" title={p.filename}
                  className="rounded-md outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2">
                  <Pill xs ico="shield" tone="ok" text={p.filename} /></a>
              : <Pill key={p.id} xs ico="shield" tone="ok" text={p.filename} title={p.filename} />))}
          </div>
        : null}
    </div>
  );
}

export function EventLog({ events }: { events: NonNullable<InvoiceRow["events"]> }) {
  return (
    /* the shared timeline — see the note in Deals/Drawer.tsx */
    <Timeline items={events.map((e) => ({
      title: <span className="flex flex-wrap items-center gap-2">
        <Pill xs text={e.eventType} tone="neutral" />
        <span className="text-xs text-quaternary tnum">{fmtDate(e.createdAt)}</span>
      </span>,
      body: e.detail || null,
      meta: e.actor ? e.actor.name : e.actorRole || "System",
    }))} />
  );
}
