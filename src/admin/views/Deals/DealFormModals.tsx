import { useEffect, useState } from "react";
import {
  Alert, Button, DateInput, FieldRow, FormField, FormSection, Input, ModalShell, Notice,
} from "../../ui";
import { go } from "../../ui/nav";
import { useShell } from "../../shell/ShellContext";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import { D, STAGE, apiPriorityKey, inr, refusalOf, rupeeStr, rupees, val } from "./useDeals";
import type { Refusal } from "./useDeals";
import { ErrSlot } from "./bits";
import { Commit, Gone, Opening, PrioRow, useDeal } from "./modalShared";

export function CreateModal({ onClose, done }: { onClose: () => void; done: (m: string, r?: string | null) => void }) {
  const [err, setErr] = useState<Refusal | null>(null);
  const [prio, setPrio] = useState("1");
  const [dupRef, setDupRef] = useState<string | null>(null);
  const [dupWhy, setDupWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const shell = useShell();
  useEffect(() => { const f = document.getElementById("cName"); if (f) setTimeout(() => f.focus(), 60); }, []);

  const submit = (allowDuplicate: boolean) => {
    setErr(null); setBusy(true);
    call(AdminOpsService.createDeal({
      contactName: val("cName"), businessName: val("cBiz"),
      email: val("cEmail"), phone: val("cPhone"), city: val("cCity"), state: val("cState"),
      interestedIn: val("cInterest"), priorityKey: apiPriorityKey(prio), allowDuplicate,
    }))
      /* Say who it went to: the server picks the owner (see the notice below),
         so "assigned to you" was only true for a sales rep. */
      .then((row) => done("Created " + row.ref + (row.owner ? ", owned by " + row.owner.name : "") + ".", row.ref))
      .catch((e: unknown) => {
        const r = refusalOf(e);
        setBusy(false);
        /* The server names the deal already open on this number or business
           name. Offering to open it is the useful half of the refusal — the
           duplicate check exists so one customer does not become two pipelines
           each holding half the history. The warning carries the server's own
           sentence (it says what matched), so the error slot stays empty. */
        const m = /\b(DL-\d+)\b/.exec(r.detail || "");
        setDupRef(m ? m[1] : null);
        setDupWhy(m ? r.detail || "" : "");
        setErr(m ? null : r);
      });
  };

  return (
    <ModalShell ico="deal" tone="brand" title="New deal"
      sub="Off-funnel business — an inbound call, a walk-in, a referral."
      onClose={onClose}
      actions={<Commit onClose={onClose} onGo={() => submit(false)} busy={busy} ico="plus"
        label="Create deal" busyLabel="Creating…" act="dl-create-go" />}
    >
      <div className="flex flex-col gap-6">
        <ErrSlot err={err} />
        {dupRef
          ? <Alert tone="warn" title={dupWhy || dupRef + " is already open."}>
              Add what was said as a remark there instead of starting a second pipeline — or create
              this one anyway if it is genuinely different business.
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button color="secondary" size="xs" onClick={() => { shell.closeLayer(); go("#/deals/" + dupRef); }}>
                  Open {dupRef}</Button>
                <Button color="secondary-destructive" size="xs" isDisabled={busy} onClick={() => submit(true)}>
                  Create anyway</Button>
              </div>
            </Alert>
          : null}

        <FormSection title="Who">
          <FieldRow>
            <FormField id="cName" label="Customer name" req>
              <Input id="cName" ph="e.g. Sandeep Kulkarni" />
            </FormField>
            {/* Optional — a walk-in customer is often a person before they are
                a business, and blocking on it would stall the call. */}
            <FormField id="cBiz" label="Business name">
              <Input id="cBiz" ph="e.g. KitchenCraft" />
            </FormField>
          </FieldRow>
          <FieldRow>
            <FormField id="cPhone" label="Mobile" req
              hint="Checked against every open deal before anything is created — on the digits, so 090322… and +91 90322… are one customer.">
              <Input id="cPhone" ph="98100 00000" mono />
            </FormField>
            <FormField id="cEmail" label="Email">
              <Input id="cEmail" type="email" ph="name@company.in" />
            </FormField>
          </FieldRow>
          <FieldRow>
            <FormField id="cCity" label="City"><Input id="cCity" ph="e.g. Mumbai" /></FormField>
            <FormField id="cState" label="State"><Input id="cState" ph="e.g. Maharashtra" /></FormField>
          </FieldRow>
        </FormSection>

        <FormSection title="What they want">
          {/* The package they asked about, not the service they sell. It is a
              note of what was said on the call and binds nothing downstream. */}
          <FormField id="cInterest" label="Interested in"
            hint="Which package they asked about. Free text, and indicative only.">
            <Input id="cInterest" ph="e.g. AutoGrowth · Growth" />
          </FormField>
        </FormSection>

        <FormSection title="How urgent">
          <FormField label="Priority" hint="Visual triage only. It never influences who the deal goes to.">
            <PrioRow id="cPrio" value={prio} onPick={setPrio} />
          </FormField>
        </FormSection>

        <Notice ico="shield" text={<>
          <b>Who owns it.</b> A sales rep keeps the deals they key in. Anyone else's deal goes to the
          next sales rep in the same rotation the website leads use, and you stay on it as co-owner.
          A repeat of an open deal goes to that deal's owner. Reassign it by name if it should sit
          with somebody else.
        </>} />
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   EDIT DEAL
   --------------------------------------------------------------------------
   Every field on the deal that is a FACT about it, in one form. What is NOT
   here is as deliberate as what is:

     Stage    the record's stage button owns it, and a dropdown that can refuse
              you is not a form field.
     Owner    Reassign is a named action that takes a reason, because changing
              who a deal belongs to is an event.
     Tags     their own editor.

   The form posts ONE patch, carrying only the fields that actually changed —
   the server treats an absent key as untouched, so a form that always sent all
   twelve would overwrite a colleague's edit with stale values it happened to
   have on screen.
   ====================================================================== */
export function EditModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (m: string, r?: string | null) => void;
}) {
  const { dl, loading } = useDeal(dealRef);
  const [err, setErr] = useState<Refusal | null>(null);
  const [prio, setPrio] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const f = document.getElementById("eName") as HTMLInputElement | null;
    if (f) setTimeout(() => { f.focus(); f.select(); }, 60);
  }, [loading]);

  if (loading) return <Opening title="Edit deal" dealRef={dealRef} onClose={onClose} />;
  if (!dl) return <Gone title="Edit deal" dealRef={dealRef} onClose={onClose} />;
  const prioNow = prio === null ? String(dl.priority) : prio;
  const closed = dl.stage >= STAGE.WON;

  const save = () => {
    const patch: Record<string, unknown> = {};
    const put = (k: string, v: unknown, was: unknown) => { if (String(v ?? "") !== String(was ?? "")) patch[k] = v; };
    put("contactName", val("eName").trim(), dl.customer_name);
    put("businessName", val("eBiz").trim(), dl.business_name);
    put("email", val("eEmail").trim(), dl.email);
    put("phone", val("ePhone").trim(), dl.phone);
    put("city", val("eCity").trim(), dl.city);
    put("state", val("eState").trim(), dl.state);
    put("interestedIn", val("eInterest").trim(), dl.interested_in);
    put("expectedClose", val("eClose") || null, dl.expected_close_date);
    if (prioNow !== String(dl.priority)) patch.priorityKey = apiPriorityKey(prioNow);
    if (!closed && document.getElementById("eValue")) {
      const typed = val("eValue").trim();
      const next = typed ? rupees(typed) : null;      // null = back to "not quoted yet"
      if (next !== dl.deal_value) patch.valuePaise = next;
    }
    if (!Object.keys(patch).length) { onClose(); return; }

    setErr(null); setBusy(true);
    call(AdminOpsService.updateDeal(dealRef, patch))
      .then(() => done("Deal " + dealRef + " updated.", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };

  return (
    <ModalShell ico="deal" tone="brand" title="Edit deal" mono
      sub={<>{dealRef} · {dl.customer_name}</>} onClose={onClose}
      actions={<Commit onClose={onClose} onGo={save} busy={busy}
        label="Save changes" busyLabel="Saving…" act="dl-edit-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-6">
        <ErrSlot err={err} />
        <FormSection title="Who">
          <FieldRow>
            <FormField id="eName" label="Customer name" req>
              <Input id="eName" defaultValue={dl.customer_name} />
            </FormField>
            <FormField id="eBiz" label="Business name">
              <Input id="eBiz" defaultValue={dl.business_name || ""} />
            </FormField>
          </FieldRow>
          <FieldRow>
            <FormField id="ePhone" label="Mobile" req
              hint="No two OPEN deals may share a number — the server checks the digits, not the formatting.">
              <Input id="ePhone" mono defaultValue={dl.phone || ""} />
            </FormField>
            <FormField id="eEmail" label="Email">
              <Input id="eEmail" type="email" defaultValue={dl.email || ""} />
            </FormField>
          </FieldRow>
          <FieldRow>
            <FormField id="eCity" label="City">
              <Input id="eCity" defaultValue={dl.city === "—" ? "" : dl.city || ""} />
            </FormField>
            <FormField id="eState" label="State">
              <Input id="eState" defaultValue={dl.state === "—" ? "" : dl.state || ""} />
            </FormField>
          </FieldRow>
        </FormSection>

        <FormSection title="What they want">
          <FormField id="eInterest" label="Interested in"
            hint="Indicative only — what they asked about on the call.">
            <Input id="eInterest" defaultValue={dl.interested_in === "—" ? "" : dl.interested_in || ""} />
          </FormField>
        </FormSection>

        <FormSection title="Money">
          {closed
            ? <Notice ico="shield" text={<>
                This deal is <b>{D.STAGES[dl.stage].label}</b>, so its value is settled history:{" "}
                {dl.deal_value ? inr(dl.deal_value) : "never quoted"}. Move it back to an open stage
                first if that figure is genuinely wrong.
              </>} />
            : <FormField id="eValue" label="Deal value"
                hint="The agreed total, in rupees, stored as integer paise. Clear it to put the deal back to “not quoted yet” — which is not the same as ₹0.">
                <Input id="eValue" mono ph="e.g. 1,20,000" defaultValue={dl.deal_value ? rupeeStr(dl.deal_value) : ""} />
              </FormField>}
        </FormSection>

        <FormSection title="Timing and triage">
          <FormField label="Priority"
            hint="Triage only — it never changes who the deal goes to, what it is worth, or which stage it can reach.">
            <PrioRow id="ePrio" value={prioNow} onPick={setPrio} />
          </FormField>
          <FormField id="eClose" label="Expected close" hint="An annotation. It gates nothing and feeds no target.">
            <DateInput id="eClose" defaultValue={dl.expected_close_date || ""} ariaLabel="Expected close" />
          </FormField>
        </FormSection>
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   FUNNEL RESPONSE — what they actually filled in
   ====================================================================== */

/* Deal.submission is a JSON OBJECT serialised to a string. Parsed here and
   nowhere else, because this is the only place a parse failure can be SHOWN:
   doing it in the adapter would mean one malformed row taking down the whole
   deal list, and doing it on the server would mean picking a shape for
   questions that differ per funnel and change without telling this panel.

   Values are already strings by the time they are stored (see _raw in
   FunnelIntakeController), but String() is applied anyway — this parses text
   from the wire, and a `null` rendered as the word "null" is the kind of thing
   nobody notices until a rep reads it out on a call. */
