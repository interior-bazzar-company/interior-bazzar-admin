/* =====================================================================
   QUOTATION — the builder body: the form on the left, the paper on the right.

   ONE BUILDER CHROME, written the same way in both modules (Invoices/Form.tsx
   is its twin): `BuilderLayout` puts the numbered steps in the main column and
   the LIVE SHEET in a rail that sticks from `lg`. Under `lg` the sheet drops
   below the form — a 210mm document in a 320px column is not a preview of
   anything.

   The rules the layout encodes, and why they are worth keeping:

     · ONE Save, in the page header, that writes the dates, the plan and the
       charges together. There used to be one button per block, and nothing
       said which of them still held unwritten work.
     · TAX HAS ONE CONTROL, in the totals block, beside the number it changes.
     · ONE place to add a one-off charge — inside the step that already holds
       what the customer is buying.
     · FOUR numbered steps in the order the document reads: who and when, what
       they are buying, what it comes to, what it says. Bill-to is reference,
       so it is a strip inside step 1 rather than a section competing with it.

   Inputs are uncontrolled and read from the DOM at save time, exactly as the
   prototype's `val(id)` does: the server recomputes every figure anyway, so
   re-rendering the page on each keystroke would buy nothing. What is typed is
   ALSO mirrored into `live` so the sheet beside it keeps up — text only; every
   figure on the sheet is the one the server last computed, and the rail says so.
   ===================================================================== */
import { useState } from "react";
import { cx } from "@/utils/cx";
import AdminOpsService from "../../../api/modules/adminOps";
import type { QuotationSaveInput } from "../../../api/modules/adminOps";
import {
  Alert, Button, Card, DateInput, Eyebrow, FieldRow, FormField, FormSection, Input, PageHeader, Pill,
  SectionHead, SelectInput, Table, Tag, Textarea,
} from "../../ui";
import { inr } from "../../ui/format";
import { useShell } from "../../shell/ShellContext";
import { useNav } from "../../shell/AdminShell";
import { errMessage } from "../../../api/apiService";
import { call, rupeesToPaise, usePlanCatalogue } from "./api";
import PlanModal from "./PlanModal";
import type { PlanPick } from "./PlanModal";
import type { QuotationRow } from "./api";
import type { PlanRow } from "../../../api/modules/adminOps";
import {
  BuilderLayout, BuilderSummary, FeatureFold, OptionalTermsPicker, QuotationSheet, StepHead, pctAmt,
} from "./bits";
import type { LiveDoc } from "./bits";
import {
  DEFAULT_QUOTATION_TERMS, STATES, addonsOf, blockersOf, discountFromServer, discountToServer, evenSchedule, lineNet,
  planItemOf, planLabel,
} from "./helpers";

const DEFAULT_VALIDITY_DAYS = 15;
const COUNTS = [1, 2, 3, 4, 5];

type LiveKey = "date" | "until" | "placeOfSupply" | "notes" | "terms" | "planName" | "planHsn" | "termMonths";

/* ============================================================== the body === */
export function BuilderBody({ q, onSaved, detail }: {
  q: QuotationRow; onSaved: () => void; detail: string;
}) {
  const plan = planItemOf(q);
  const addons = addonsOf(q);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* The two controls whose CHOICE changes what else is on screen — the rest
     are read from the DOM at save time. */
  const [taxMode, setTaxMode] = useState(q.taxMode);
  const [count, setCount] = useState(plan ? plan.installments || 1 : 1);
  const [includePlan, setIncludePlan] = useState(!!plan);
  const [termsText, setTermsText] = useState(q.terms || DEFAULT_QUOTATION_TERMS);
  /* What has been typed but not yet saved, mirrored onto the sheet beside it. */
  const [live, setLive] = useState<LiveDoc>({});
  const { plans, loading: plansLoading } = usePlanCatalogue();
  const { modal, closeLayer, toast } = useShell();
  const { go } = useNav();

  const mirror = (k: LiveKey) => (value: string) =>
    setLive((l) => { const n: LiveDoc = { ...l }; n[k] = value; return n; });
  const mirrorAddon = (id: number) => (value: string) =>
    setLive((l) => ({ ...l, addons: { ...(l.addons || {}), [id]: value } }));

  /* F-AD-17: a date already behind us saves fine (it is a draft) but cannot be issued or accepted. */
  const until = live.until ?? q.validUntil ?? "";
  const untilPast = !!until && until < new Date().toLocaleDateString("en-CA");

  const v = (id: string) =>
    (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value ?? "";

  /* Everything on the page, in one patch. Read fresh on every write — an
     add-a-charge must not throw away what is already typed beside it. */
  const patch = (): QuotationSaveInput => ({
    rowVersion: q.rowVersion,
    dealRef: v("qDealRef").trim() || null,
    snapshotName: v("qPartyName"),
    snapshotBusiness: v("qPartyBiz"),
    snapshotEmail: v("qPartyEmail"),
    snapshotPhone: v("qPartyPhone"),
    snapshotCity: v("qPartyCity"),
    snapshotState: v("qPartyState"),
    snapshotAddress: v("qPartyAddr"),
    snapshotGstin: v("qPartyGstin").trim() || null,
    quotationDate: v("qDate") || undefined,
    validUntil: v("qValid") || undefined,
    placeOfSupply: v("qPos") || undefined,
    gstRate: v("qGst") ? Number(v("qGst")) : undefined,
    taxMode,
    notes: v("qNotes"),
    terms: v("qTerms"),
    includePlan,
    ...(includePlan ? {
      planName: v("pName"),
      planDescription: v("pDesc"),
      planHsn: v("pHsn"),
      termMonths: v("pTerm") ? Number(v("pTerm")) : undefined,
      totalAmountPaise: v("pTotal") ? rupeesToPaise(v("pTotal")) : undefined,
      installments: v("pInstallments") ? Number(v("pInstallments")) : undefined,
      installmentGapMonths: v("pGap") ? Number(v("pGap")) : undefined,
      discountType: (v("pDiscT") as "pct" | "amt") || undefined,
      discountValue: v("pDisc") ? discountToServer(v("pDiscT"), v("pDisc")) : undefined,
    } : {}),
    addons: addons.map((a) => ({
      itemId: a.id, name: v("a-nm-" + a.id), description: v("a-ds-" + a.id), hsn: v("a-hs-" + a.id),
      amountPaise: rupeesToPaise(v("a-am-" + a.id)),
      discountType: (v("a-dt-" + a.id) as "pct" | "amt") || undefined,
      discountValue: discountToServer(v("a-dt-" + a.id), v("a-dv-" + a.id) || 0),
    })),
  });

  /* Save is the end of the builder, so it lands on the quotation rather than
     leaving you on the form you just finished. The mid-edit writes below
     (pick a plan, add a charge) stay put — those are steps, not the finish. */
  const save = () => {
    setErr(null); setBusy(true);
    call(AdminOpsService.saveQuotation(q.id, patch()))
      .then(() => { toast("Saved."); go("#/quotations/" + q.id); })
      .catch((e: unknown) => { setErr(errMessage(e)); setBusy(false); });
  };

  /* Adding or removing a charge saves the rest of the page first, then acts on
     the row version that write returned. Same order the prototype uses
     (saveAllQuiet, then the addon call) — otherwise the second request 409s on
     a stale rowVersion, or the typing in the other blocks is lost. */
  const withQuietSave = (label: string, then: (rowVersion: number) => Promise<unknown>) => {
    setErr(null); setBusy(true);
    call(AdminOpsService.saveQuotation(q.id, patch()))
      .then((row: QuotationRow) => then(row.rowVersion))
      .then(() => { toast(label); onSaved(); })
      .catch((e: unknown) => setErr(errMessage(e)))
      .finally(() => setBusy(false));
  };
  const addAddon = () => withQuietSave("Charge added.", (rowVersion) =>
    call(AdminOpsService.addQuotationAddon(q.id, { rowVersion })));
  /* Choosing a plan fills the name, the term and the list price beside it and
     commits — the prototype's "Change plan" writes too, and a picker that
     quietly needs a second button pressed is a picker people think did
     nothing. All three stay editable afterwards: the list price is where a
     negotiation starts, not what it has to end at. */
  const pickPlan = (p: PlanPick) => {
    const set = (id: string, value: string) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el) el.value = value;
    };
    set("pName", p.name);
    set("pTerm", String(p.months));
    set("pTotal", String(p.rupees));
    setLive((l) => ({ ...l, planName: p.name, termMonths: String(p.months) }));
    closeLayer();
    withQuietSave(p.name + " applied.", () => Promise.resolve());
  };
  const openPlanPicker = () => modal(
    <PlanModal plans={plans} loading={plansLoading} current={plan ? plan.name : ""}
      currentMonths={plan ? plan.termMonths || 0 : 0} onClose={closeLayer} onPick={pickPlan} />, "lg");
  const removeAddon = (itemId: number) => withQuietSave("Charge removed.", (rowVersion) =>
    call(AdminOpsService.removeQuotationAddon(q.id, itemId, rowVersion)));

  const togglePlan = (nextInclude: boolean) => {
    setIncludePlan(nextInclude);
    setErr(null); setBusy(true);
    call(AdminOpsService.saveQuotation(q.id, { ...patch(), includePlan: nextInclude }))
      .then(() => { toast(nextInclude ? "Plan block added." : "Plan block removed."); onSaved(); })
      .catch((e: unknown) => { setErr(errMessage(e)); setIncludePlan(!nextInclude); })
      .finally(() => setBusy(false));
  };

  const dealTo = q.dealRef ? "#/deals/" + q.dealRef : null;

  /* The lines above the tax block, in the order the document prints them.
     Display only — every figure is what the server last computed, and
     helpers.lineNet reads the discount back off it rather than recomputing. */
  const addonGross = addons.reduce((a, i) => a + lineNet(i).base, 0);
  const lines = [
    ...(plan ? [{ k: "Plan · " + (plan.termMonths ? plan.termMonths + " months" : "—"), v: inr(lineNet(plan).base) }] : []),
    ...(addons.length ? [{ k: "Add-ons", v: inr(addonGross) }] : []),
    { k: "Gross amount", v: inr(q.subtotalPaise), rule: true },
    ...(q.discountAmountPaise ? [{ k: "Discount", v: pctAmt(q.discountPct || (q.subtotalPaise ? (q.discountAmountPaise / q.subtotalPaise) * 100 : 0), q.discountAmountPaise, true), tone: "warn" as const }] : []),
    { k: taxMode !== "not_applicable" ? "Taxable value" : "Subtotal", v: inr(q.taxablePaise), rule: true },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        eyebrow="Step 2 of 2"
        title={q.parentQuotationId ? "Revision" : "New quotation"}
        back={{ label: "Back to the quotation", to: detail }}
        meta={<>
          <Pill dot text="Draft" />
          <Tag label={"v" + q.version} />
          {dealTo
            ? <a href={dealTo} data-go={dealTo} className="font-mono text-brand-secondary tnum"
                onClick={(e) => { e.preventDefault(); go(dealTo); }}>{q.dealRef}</a>
            : <Pill xs text="Standalone" tone="neutral" />}
          <span className="font-mono tnum">Number assigned on issue</span>
        </>}
        actions={<Button color="primary" ico="quote" onClick={() => go("#/quotations/" + q.id + "?mode=preview")}>
          Preview &amp; issue</Button>} />

      {err ? <Alert tone="bad" title="Could not save this quotation.">{err}</Alert> : null}

      <BuilderLayout
        form={<>
          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={1} title="Customer & dates" hint="all fields editable — leave Deal empty for standalone" />
            <Card>
              <FormSection>
                <FieldRow cols={3}>
                  <FormField id="qPartyName" label="Customer name" req>
                    <Input id="qPartyName" defaultValue={q.party.name || ""} ph="Full name" />
                  </FormField>
                  <FormField id="qPartyBiz" label="Business / Company">
                    <Input id="qPartyBiz" defaultValue={q.party.business || ""} ph="Company name (optional)" />
                  </FormField>
                  <FormField id="qDealRef" label="Deal ref (optional)" hint={dealTo
                    ? <a href={dealTo} className="text-brand-secondary" onClick={(e) => { e.preventDefault(); go(dealTo); }}>Open deal {q.dealRef}</a>
                    : "Leave blank for standalone quotation"}>
                    <Input id="qDealRef" mono defaultValue={q.dealRef || ""} ph="e.g. DL-1042" />
                  </FormField>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="qPartyPhone" label="Phone">
                    <Input id="qPartyPhone" defaultValue={q.party.phone || ""} ph="+91..." />
                  </FormField>
                  <FormField id="qPartyEmail" label="Email">
                    <Input id="qPartyEmail" type="email" defaultValue={q.party.email || ""} ph="customer@example.com" />
                  </FormField>
                  <FormField id="qPartyGstin" label="Customer GSTIN">
                    <Input id="qPartyGstin" mono defaultValue={q.party.gstin || ""} ph="Optional" />
                  </FormField>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="qPartyCity" label="City">
                    <Input id="qPartyCity" defaultValue={q.party.city || ""} ph="City" />
                  </FormField>
                  <FormField id="qPartyState" label="State">
                    <SelectInput id="qPartyState" defaultValue={q.party.state || ""}
                      options={[{ v: "", l: "Select state…" }, ...STATES.map((s) => ({ v: s, l: s }))]} />
                  </FormField>
                  <FormField id="qPartyAddr" label="Address">
                    <Input id="qPartyAddr" defaultValue={q.party.address === "—" ? "" : (q.party.address || "")} ph="Full address" />
                  </FormField>
                </FieldRow>
                <FieldRow cols={3}>
                  <FormField id="qDate" label="Quotation date">
                    <DateInput id="qDate" defaultValue={q.quotationDate} onChange={mirror("date")} className="w-full" />
                  </FormField>
                  <FormField id="qValid" label="Valid until" hintInline={untilPast}
                    hint={untilPast
                      ? <span className="text-warning-primary">This quotation's validity date has passed; it can't be issued or accepted. Pick a future date.</span>
                      : "Defaults to +" + DEFAULT_VALIDITY_DAYS + " days (QT-OD-02)."}>
                    <DateInput id="qValid" defaultValue={q.validUntil} onChange={mirror("until")} className="w-full" />
                  </FormField>
                  <FormField id="qPos" label="Place of supply" hint="Drives the CGST/SGST ↔ IGST split.">
                    <SelectInput id="qPos" defaultValue={q.placeOfSupply}
                      options={STATES.map((s) => ({ v: s, l: s }))} onChange={mirror("placeOfSupply")} />
                  </FormField>
                </FieldRow>
              </FormSection>
            </Card>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={2} title="Plan and charges"
              hint={plan ? undefined : "custom line items enabled"}
              />
            <Card flush>
              <PlanBlock plan={plan} plans={plans} busy={busy} onChange={openPlanPicker}
                onTogglePlan={togglePlan}
                grandTotalPaise={q.grandTotalPaise}
                count={count} onCount={setCount} onName={mirror("planName")} onHsn={mirror("planHsn")} onTerm={mirror("termMonths")} />
              <AddonBlock q={q} addons={addons} busy={busy} onAdd={addAddon} onRemove={removeAddon}
                onName={mirrorAddon} />
            </Card>
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <StepHead n={3} title="Notes and terms" />
            <Card>
              <FormSection>
                <FormField id="qNotes" label="Notes (customer-facing)">
                  <Textarea id="qNotes" rows={3} defaultValue={q.notes} onChange={mirror("notes")}
                    ph="Anything the customer should read alongside the price." />
                </FormField>
                <FormField id="qTerms" label="Commercial terms">
                  <Textarea id="qTerms" rows={7} value={termsText}
                    onChange={(val) => { setTermsText(val); mirror("terms")(val); }} />
                  <OptionalTermsPicker value={termsText} defaults={DEFAULT_QUOTATION_TERMS}
                    onChange={(val) => { setTermsText(val); mirror("terms")(val); }} />
                </FormField>
              </FormSection>
            </Card>
          </section>

        </>}
        rail={
          <BuilderSummary lines={lines}
            gstId="qGst" gstRate={q.gstRate} taxMode={taxMode} onTaxMode={setTaxMode}
            placeOfSupply={q.placeOfSupply}
            cgstPaise={q.cgstPaise} sgstPaise={q.sgstPaise} igstPaise={q.igstPaise}
            grandTotalPaise={q.grandTotalPaise} blockers={blockersOf(q)}
            busy={busy} onSave={save} saveLabel="Save draft" saveAct="qt-save-all" />
        } />

      {/* THE LIVE SHEET, at the width a document needs. It used to stand in the
          rail beside the form, where a 210mm page in a 28rem column was cut off
          at the fold on a laptop. The rail now holds the figures — the one thing
          that has to stay in view while typing — and the sheet sits under the
          form, whole. It is OUTSIDE the two-column grid, padded to the form
          column's width, so that on a phone the summary and its Save come
          before it rather than under a page of paper. */}
      <section className="flex min-w-0 flex-col gap-3 lg:pr-[calc(24rem+1.25rem)] xl:pr-[calc(28rem+1.25rem)]">
        <Eyebrow>Live preview · figures update on save</Eyebrow>
        <QuotationSheet q={q} compact live={live} />
      </section>
    </div>
  );
}

/* The plan, as the top half of "what they are buying". A card BODY, not a card
   — its other half is the one-off charges, and the two share one surface
   because they are one answer. */
function PlanBlock({ plan, plans, busy, onChange, onTogglePlan, count, onCount, onName, onHsn, onTerm, grandTotalPaise }: {
  plan: ReturnType<typeof planItemOf>; plans: PlanRow[]; busy: boolean; grandTotalPaise: number;
  onChange: () => void; onTogglePlan: (v: boolean) => void; count: number; onCount: (n: number) => void;
  onName: (v: string) => void; onHsn: (v: string) => void; onTerm: (v: string) => void;
}) {
  if (!plan) return (
    <div className="flex items-center justify-between gap-3 p-5">
      <span className="text-sm text-tertiary">No plan block — using line items below only.</span>
      <Button size="xs" color="secondary" ico="plus" isDisabled={busy} onClick={() => onTogglePlan(true)}>
        Add plan line
      </Button>
    </div>
  );
  const n = lineNet(plan);
  const cat = plans.find((c) => planLabel(c) === plan.name);
  const feats = cat ? (cat.features || []).map((f) => (typeof f === "string" ? f : f.text)).filter(Boolean) : [];

  return (
    <div className="flex min-w-0 flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-lg font-semibold text-primary">
            {plan.name || <span className="font-normal text-quaternary">Custom / Plan item</span>}
          </div>
          <div className="mt-0.5 text-sm text-tertiary">
            {cat && cat.subtitle ? cat.subtitle : plan.description || "SaaS subscription — billed for the full term"}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="text-right mr-1">
            <div className="font-mono text-lg font-semibold text-primary tnum">{inr(n.net)}</div>
            {n.disc ? (
              <div className="font-mono text-xs text-tertiary tnum">
                <s>{inr(n.base)}</s> −{inr(n.disc)}
              </div>
            ) : null}
          </div>
          <Button size="xs" color="secondary" data-act="qt-plan" isDisabled={busy} onClick={onChange}>
            {plan.name ? "Pick from catalog" : "Choose a plan"}
          </Button>
          <Button size="xs" color="tertiary-destructive" isDisabled={busy} onClick={() => onTogglePlan(false)}>
            Remove plan
          </Button>
        </div>
      </div>

      <FeatureFold feats={feats} />

      <FormSection>
        <FieldRow cols={2}>
          <FormField id="pName" label="Plan / Item title">
            <Input id="pName" defaultValue={plan.name} onChange={onName} ph="e.g. Business · Signature or Custom Package" />
          </FormField>
          <FormField id="pDesc" label="Subtitle / Description">
            <Input id="pDesc" defaultValue={plan.description || ""} ph="SaaS subscription — billed for the full term" />
          </FormField>
        </FieldRow>
        <FieldRow cols={3}>
          <FormField id="pHsn" label="HSN / SAC">
            <Input id="pHsn" mono defaultValue={plan.hsn} onChange={onHsn} />
          </FormField>
          <FormField id="pTerm" label="Term (months)">
            <Input id="pTerm" type="number" defaultValue={String(plan.termMonths || "")} onChange={onTerm} />
          </FormField>
          <FormField id="pTotal" label="Total amount ₹" hint="One negotiated total for the full term.">
            <Input id="pTotal" type="number" mono defaultValue={String(Math.round(n.base / 100))} />
          </FormField>
        </FieldRow>

        <FieldRow cols={3}>
          <FormField id="pDisc" label="Discount"
            hint="Above 30%, Module 1 turns off Target 2 eligibility on this deal.">
            <div className="flex items-center gap-2">
              <Input id="pDisc" type="number" defaultValue={String(discountFromServer(plan.discountType, plan.discountValue))}
                className="min-w-0 flex-1" />
              <SelectInput id="pDiscT" ariaLabel="Discount unit" className="w-20 shrink-0"
                defaultValue={plan.discountType === "amt" ? "amt" : "pct"}
                options={[{ v: "pct", l: "%" }, { v: "amt", l: "₹" }]} />
            </div>
          </FormField>
          <div className="flex flex-col gap-2">
            <FormField id="pInstallments" label="Payments" hint="How many payments the total splits into.">
              <SelectInput id="pInstallments" defaultValue={String(count)}
                onChange={(x) => onCount(Number(x))}
                options={COUNTS.map((k) => ({ v: String(k), l: k === 1 ? "1 (full amount)" : k + " payments" }))} />
            </FormField>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs font-medium text-tertiary">Quick splits:</span>
              {[
                { label: "Full", count: 1 },
                { label: "2 equal", count: 2 },
                { label: "3 equal", count: 3 },
              ].map((preset) => (
                <button
                  key={preset.count}
                  type="button"
                  onClick={() => {
                    const el = document.getElementById("pInstallments") as HTMLSelectElement | null;
                    if (el) el.value = String(preset.count);
                    onCount(preset.count);
                  }}
                  className={cx(
                    "rounded-md px-2 py-0.5 text-xs font-medium transition-colors ring-1 ring-inset",
                    count === preset.count
                      ? "bg-brand-secondary text-brand-primary ring-brand-primary font-semibold"
                      : "bg-secondary text-secondary ring-secondary hover:bg-tertiary"
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          {/* Only when there is a gap to set — a placeholder field holding a
              dash was a question with no answer, drawn to fill the grid. */}
          {count > 1 ? (
            <FormField id="pGap" label="Gap between payments"
              hint="A yearly package can be paid quarterly; a short one, monthly.">
              <SelectInput id="pGap" defaultValue={String(plan.installmentGapMonths || 1)}
                options={COUNTS.map((k) => ({ v: String(k), l: k === 1 ? "Every month" : "Every " + k + " months" }))} />
            </FormField>
          ) : null}
        </FieldRow>
        {/* THE SCHEDULE THE SERVER WILL WRITE ON ACCEPT (pricing.installment_schedule):
            the saved grand total, GST included, split evenly over the payments
            chosen here, the remainder on the last row. It used to draw an
            invented Advance / Milestone / Handover 50 / 30 / 20 over the plan's
            net, which matched neither the document nor the stored rows. */}
        <div className="rounded-lg bg-secondary/50 p-3 ring-1 ring-secondary">
          <div className="text-xs font-semibold text-secondary mb-1.5">
            {count > 1
              ? "Payment schedule — " + inr(grandTotalPaise) + " incl. GST, split evenly; the last payment carries any remainder. Figures update on save."
              : "Payment schedule — figures update on save."}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {count > 1
              ? evenSchedule(grandTotalPaise, count).map((amt, idx) => (
                  <div key={idx} className="text-xs text-secondary bg-primary p-2 rounded border border-secondary">
                    <span className="font-semibold text-primary">Payment {idx + 1} of {count}:</span> {inr(amt)}
                  </div>
                ))
              : <div className="text-xs text-secondary bg-primary p-2 rounded border border-secondary">
                  <span className="font-semibold text-primary">Full payment:</span> {inr(grandTotalPaise)}
                </div>}
          </div>
        </div>
      </FormSection>
      {/* ponytail: no schedule strip. The prototype draws the due dates under
          these two controls; the API returns no schedule, and inventing the
          dates on the client is a set of figures with no source. Draw it when
          the quotation response carries one. */}
    </div>
  );
}

/* The other half of the same card. One entry point, in the place the thing it
   adds will appear — there used to be three, and none of them was here. */
function AddonBlock({ q, addons, busy, onAdd, onRemove, onName }: {
  q: QuotationRow; addons: ReturnType<typeof addonsOf>; busy: boolean;
  onAdd: () => void; onRemove: (itemId: number) => void; onName: (id: number) => (v: string) => void;
}) {
  const add = (
    <Button color="secondary" size="xs" ico="plus" data-act="qt-addon-add" data-ref={q.id}
      isDisabled={busy} onClick={onAdd}>Add a charge</Button>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-secondary p-5">
      <SectionHead className="mb-0" title="One-off charges" right={add} />
      {addons.length ? (
        <Table
          min="42rem"
          cols={[{ label: "#", w: "2.5rem" }, { label: "Item & description" }, { label: "HSN / SAC", w: "8rem" },
            { label: "Discount", w: "10rem" }, { label: "Amount ₹", cls: "n", w: "9rem" }, { label: "", cls: "c", w: "3rem" }]}
          rows={addons.map((it, ix) => {
            const n = lineNet(it);
            return (
              <tr key={it.id}>
                <td className="faint tnum">{ix + 1}</td>
                <td>
                  <div className="flex flex-col gap-1">
                    <Input id={"a-nm-" + it.id} ariaLabel="Charge name" defaultValue={it.name}
                      onChange={onName(it.id)} />
                    <Input id={"a-ds-" + it.id} ariaLabel="Charge description" defaultValue={it.description || ""}
                      ph="Description (optional)" />
                  </div>
                </td>
                <td><Input id={"a-hs-" + it.id} mono ariaLabel="HSN or SAC code" defaultValue={it.hsn || ""} /></td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <Input id={"a-dv-" + it.id} type="number" ariaLabel="Discount value"
                      defaultValue={String(discountFromServer(it.discountType, it.discountValue))}
                      className="min-w-0 flex-1" />
                    <SelectInput id={"a-dt-" + it.id} ariaLabel="Discount unit" className="w-16 shrink-0"
                      defaultValue={it.discountType === "amt" ? "amt" : "pct"}
                      options={[{ v: "pct", l: "%" }, { v: "amt", l: "₹" }]} />
                  </div>
                </td>
                <td className="n">
                  <Input id={"a-am-" + it.id} type="number" mono ariaLabel="Charge amount"
                    defaultValue={String(Math.round(n.base / 100))} inputClassName="text-right" />
                  {n.disc ? <div className="cell-2">net {inr(n.net)}</div> : null}
                </td>
                <td className="c">
                  <Button color="tertiary-destructive" size="xs" ico="trash" data-act="qt-addon-del"
                    aria-label="Remove charge" isDisabled={busy} onClick={() => onRemove(it.id)} />
                </td>
              </tr>
            );
          })} />
      ) : null}
    </div>
  );
}

/* The totals are `BuilderSummary` in ./bits now, in the rail — one drawing
   shared with the invoice builder, where they had always lived. */
