import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Alert, DateInput, FormField, Input, KvList, ModalShell, Notice,
  PaneLoading, Pill, Radio, SelectInput, Textarea
} from "../../ui";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import { D, STAGE, apiStageKey, inr, refusalOf, rupeeStr, rupees, val } from "./useDeals";
import type { Refusal } from "./useDeals";
import { ErrSlot, StageChip } from "./bits";
import { Commit, Gone, Opening, useDeal } from "./modalShared";

export function RemarkModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (m: string, r?: string | null) => void;
}) {
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const add = () => {
    setErr(null); setBusy(true);
    call(AdminOpsService.dealRemark(dealRef, val("rText"), val("rNext") || null))
      .then(() => done("Remark appended.", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };
  return (
    <ModalShell ico="note" title="Add remark" mono sub={<>{dealRef} · appended, never edited</>}
      onClose={onClose}
      actions={<Commit onClose={onClose} onGo={add} busy={busy}
        label="Add remark" busyLabel="Adding…" act="dl-remark-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-5">
        <ErrSlot err={err} />
        <FormField id="rText" label="What happened" req>
          <Textarea id="rText" rows={4} autoFocus
            ph="Called — customer is comparing two quotes, wants a revision on the kitchen line." />
        </FormField>
        <FormField id="rNext" label="Next action date"
          hint="Advisory. It drives the Due today / Overdue grouping on the list, and it is what the stall sweep measures silence against.">
          <DateInput id="rNext" ariaLabel="Next action date" />
        </FormField>
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   STAGE
   ====================================================================== */
export function StageModal({ dealRef, from, onClose, onPick }: {
  dealRef: string; from: number; onClose: () => void; onPick: (to: number) => void;
}) {
  const [err, setErr] = useState<Refusal | null>(null);
  const [to, setTo] = useState<string>("");
  const targets = Object.keys(D.STAGES).map(Number).filter((t) => t !== from);
  const commit = () => {
    if (!to) return setErr({ http: 400, code: "", detail: "Choose a target stage." });
    onPick(parseInt(to, 10));
  };
  return (
    <ModalShell ico="route" title="Change stage" mono
      sub={<>{dealRef} · currently {D.STAGES[from].label}</>} onClose={onClose}
      actions={<Commit onClose={onClose} onGo={commit} label="Change stage" busyLabel="" act="dl-stage-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-4">
        <ErrSlot err={err} />
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Target stage">
          {targets.map((t) => (
            <label key={t}
              className={"flex cursor-pointer gap-3 rounded-lg bg-primary p-3 ring-1 transition duration-100 ring-inset " +
                (String(t) === to ? "ring-2 ring-brand bg-brand-primary" : "ring-secondary hover:ring-primary")}>
              <Radio name="stageTo" value={String(t)} checked={String(t) === to} onChange={setTo} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <StageChip stage={t} />
                  {t < from ? <Pill xs tone="warn" text="backward · logged" /> : null}
                </span>
                {D.STAGES[t].hint ? <span className="text-sm text-tertiary">{D.STAGES[t].hint}</span> : null}
              </span>
            </label>
          ))}
        </div>
        <Notice ico="shield" text={<>
          <b>Every stage is a legal target from every other — there is no matrix to rule one out.</b>{" "}
          Nothing here refuses a move. Picking one asks you to say why, and the deal moves when you
          have: the server requires that reason, and it is the only record of it.
        </>} />
      </div>
    </ModalShell>
  );
}

export function StageRemarkModal({ dealRef, to, from, onClose, done }: {
  dealRef: string; to: number; from: number; onClose: () => void;
  done: (m: string, r?: string | null) => void;
}) {
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const back = to < from && to !== STAGE.LOST;
  const commit = () => {
    /* Whitespace is not a remark. Trimmed here so " " cannot buy its way past
       the check — and the server trims and refuses it again regardless. */
    const text = String(val("stRemark") || "").trim();
    if (!text) return setErr({ http: 400, code: "",
      detail: "A remark is required — say why the stage is changing." });
    setErr(null); setBusy(true);
    call(AdminOpsService.dealStage(dealRef, apiStageKey(String(to)) as string, text))
      .then(() => done("Stage changed to " + D.STAGES[to].label + ".", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });  // stage unchanged; dialog stays open
  };
  return (
    <ModalShell ico="route" title="Change stage" mono sub={<>{dealRef} · a remark is required</>}
      onClose={onClose}
      actions={<Commit onClose={onClose} onGo={commit} busy={busy}
        label="Change stage" busyLabel="Moving…" act="dl-stage-commit" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-5">
        <ErrSlot err={err} />
        {/* Both stages on one line, in the order the deal moves through them, so
            "what am I about to do" is answered without reading a sentence. */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary px-3 py-2.5">
          <StageChip stage={from} />
          <span aria-hidden="true" className="text-quaternary">→</span>
          <StageChip stage={to} />
          {back ? <Pill xs tone="warn" text="backward · logged" /> : null}
        </div>
        <FormField id="stRemark" label="What changed" req
          hint="Goes on the transition and on the timeline, under your name and today's date. Appended, never edited — this is the only record of why the stage changed.">
          <Textarea id="stRemark" rows={4} autoFocus
            ph={D.STAGES[to].hint
              ? "Why the deal is now " + D.STAGES[to].label + ". " + D.STAGES[to].hint + "."
              : "Why the deal is now " + D.STAGES[to].label + "."} />
        </FormField>
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   SET DEAL VALUE
   ====================================================================== */
export function ValueModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (m: string, r?: string | null) => void;
}) {
  const { dl, loading } = useDeal(dealRef);
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Opening title="Set deal value" dealRef={dealRef} onClose={onClose} />;
  if (!dl) return <Gone title="Set deal value" dealRef={dealRef} onClose={onClose} />;
  const save = () => {
    const typed = val("vAmt").trim();
    setErr(null); setBusy(true);
    call(AdminOpsService.updateDeal(dealRef, { valuePaise: typed ? rupees(typed) : null }))
      .then((row) => done(row.valuePaise
        ? "Deal value set to " + inr(row.valuePaise) + "."
        : "Deal value cleared — back to not quoted yet.", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };
  return (
    <ModalShell ico="rupee" title="Set deal value" mono sub={<>{dealRef} · the agreed total</>}
      onClose={onClose}
      actions={<Commit onClose={onClose} onGo={save} busy={busy}
        label="Save" busyLabel="Saving…" act="dl-value-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-4">
        <ErrSlot err={err} />
        <FormField id="vAmt" label="Total agreed deal value"
          hint="Stored as integer paise — no float reaches a commercial total. Leave it blank to record that nothing has been quoted yet, which is not the same as ₹0.">
          <Input id="vAmt" mono autoFocus ph="8,85,000" defaultValue={dl.deal_value ? rupeeStr(dl.deal_value) : ""} />
        </FormField>
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   CLOSE DEAL
   ====================================================================== */
export function CloseModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (m: string, r?: string | null) => void;
}) {
  const { dl, loading } = useDeal(dealRef);
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [as, setAs] = useState<string>("");
  /* Tracked rather than read off the DOM at submit time, so the button can say
     up front that a reason is needed instead of the dialog answering a press
     with a fabricated HTTP error. Both answers survive a failed submit — the
     outcome already chosen is never cleared. */
  const [reason, setReason] = useState("");
  if (loading) return <Opening title="Close deal" dealRef={dealRef} onClose={onClose} />;
  if (!dl) return <Gone title="Close deal" dealRef={dealRef} onClose={onClose} />;

  /* NO INVENTED HTTP STATUS FOR A QUESTION THE DIALOG ITSELF CAN SEE.
     Pressing Close deal with nothing chosen answered "400 — Choose Won or
     Lost.", which reads as the server rejecting the deal when in fact nothing
     had been sent. Both answers gate the button instead, with the reason why
     on it, so neither made-up refusal can be reached; ErrSlot is left for what
     the server actually says. */
  const commit = () => {
    const why = reason.trim();
    if (!as || !why) return;
    setErr(null); setBusy(true);
    const to = Number(as);
    call(AdminOpsService.dealStage(dealRef, apiStageKey(String(to)) as string, why))
      .then(() => done("Deal closed " + (to === STAGE.WON ? "Won" : "Lost") + ".", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };

  const outcome = (v: number, title: string, hint: ReactNode, tone: "ok" | "bad") => (
    <label className={"flex cursor-pointer gap-3 rounded-lg p-3 ring-1 transition duration-100 ring-inset " +
      (as === String(v)
        ? (tone === "ok" ? "bg-success-primary ring-2 ring-utility-green-300" : "bg-error-primary ring-2 ring-utility-red-300")
        : "bg-primary ring-secondary hover:ring-primary")}>
      <Radio name="closeAs" value={String(v)} checked={as === String(v)} onChange={setAs} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <Pill dot tone={tone} text={title} />
        </span>
        <span className="text-sm text-tertiary">{hint}</span>
      </span>
    </label>
  );

  return (
    <ModalShell ico="alert" tone="error" title="Close deal" mono
      sub={<>{dealRef} · Won or Lost, and reversible either way</>} onClose={onClose}
      actions={<Commit onClose={onClose} onGo={commit} busy={busy} tone="bad"
        blocked={!as || !reason.trim()}
        why={!as ? "Choose Won or Lost first" : "Say why this deal is being closed"}
        label="Close deal" busyLabel="Closing…" act="dl-close-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-4">
        <ErrSlot err={err} />
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Outcome">
          {dl.stage !== STAGE.WON
            ? outcome(STAGE.WON, "Closed - Won",
                dl.deal_value ? "Worth " + inr(dl.deal_value) + "." : "No value was ever quoted on this deal.", "ok")
            : null}
          {dl.stage !== STAGE.LOST
            ? outcome(STAGE.LOST, "Closed - Lost",
                "The reason below is stored on the deal as well as on the timeline, so the list can show why without opening it.", "bad")
            : null}
        </div>
        <FormField id="clReason" label="Reason" req>
          <Textarea id="clReason" rows={3} ph="Chose a local vendor on price."
            value={reason} onChange={setReason} />
        </FormField>
        <Notice ico="shield" text={<>
          <b>Closing sets a stage, it does not freeze anything.</b> Remarks can still be added
          afterwards, and the deal can be moved back out — a record you cannot annotate is a record
          people keep somewhere else. Closing needs the level-3{" "}
          <span className="font-mono">deals.close</span> permission, which the server checks again.
        </>} />
      </div>
    </ModalShell>
  );
}

/* ==========================================================================
   OWNERSHIP
   --------------------------------------------------------------------------
   Owner and co-owner in one dialog, because they are one question — who is
   working this — and two dialogs would let the answers disagree. There is no
   split percentage: nothing server-side stores one, and a number that decides
   somebody's commission is the last thing to invent a home for.
   ====================================================================== */
/* ==========================================================================
   BULK REASSIGN — the leaver's pipeline, in one operation.
   --------------------------------------------------------------------------
   A sales manager doing a handover had to open fourteen dialogs, so it did not
   get done and the deals sat with somebody who had left. The batch takes the
   ROWS ON SCREEN rather than a selection of its own, because the Owner filter
   above already says which deals these are.

   PARTIAL SUCCESS IS SHOWN, not swallowed: the server moves what it can and
   names every ref it did not, with the reason. A handover that quietly moved
   eleven of fourteen is how a pipeline goes missing.
   ====================================================================== */
export function BulkReassignModal({ rows, onClose, onSaved }: {
  rows: any[]; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<{ id: number; name: string }[] | null>(null);
  const [owner, setOwner] = useState("");
  const [skipped, setSkipped] = useState<{ ref: string; why: string }[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    call(AdminOpsService.dealAssignees())
      .then((d) => { if (!cancelled) setPeople(d.people.map((u) => ({ id: u.id, name: u.name }))); })
      .catch((e: unknown) => { if (!cancelled) { setPeople([]); setErr(refusalOf(e)); } });
    return () => { cancelled = true; };
  }, []);

  const refs: string[] = rows.map((d) => d.deal_id).filter(Boolean);

  const commit = () => {
    setErr(null); setSkipped(null); setBusy(true);
    call(AdminOpsService.dealBulkOwner({
      refs, ownerId: Number(owner), reason: val("brReason"),
    }))
      .then((d) => {
        if (d.skipped.length) { setSkipped(d.skipped); setBusy(false); return; }
        onSaved(d.moved.length + " deal" + (d.moved.length === 1 ? "" : "s") +
          " moved to " + d.owner.name + ".");
      })
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };

  return (
    <ModalShell ico="recon" title="Reassign these deals" mono
      sub={<>{refs.length} deal{refs.length === 1 ? "" : "s"} · the rows this filter returned</>}
      onClose={onClose}
      actions={<Commit onClose={onClose} onGo={commit} busy={busy}
        label={"Move " + refs.length} busyLabel="Moving…" act="dl-bulk-reassign-go" />}
    >
      <div className="flex flex-col gap-5">
        <ErrSlot err={err} />
        <Notice ico="shield">
          <b>This moves every deal in the list behind this dialog.</b> Narrow it with the
          filters first — Owner is the one this was built for. Each move is written to
          that deal's timeline and to the audit log, with the reason below.
        </Notice>
        {people === null ? <PaneLoading label="Loading the team…" /> : null}
        {skipped
          ? <Alert tone="warn" title={skipped.length + " were not moved"}>
              {skipped.map((x) => x.ref + " — " + x.why).join("; ")}. Everything else moved.
            </Alert>
          : null}
        <FormField label="New owner" req hint="They become the sole owner. A co-owner who is already this person is cleared.">
          <SelectInput ariaLabel="New owner" value={owner} onChange={setOwner}
            options={[{ v: "", l: "— pick somebody —" }].concat(
              (people || []).map((m) => ({ v: String(m.id), l: m.name })))} />
        </FormField>
        <FormField id="brReason" label="Reason" req
          hint="Mandatory, and enforced by the server. It lands on every deal's timeline and in the audit log.">
          <Textarea id="brReason" rows={3} ph="Nikhil has left; his open pipeline moves to Neha." />
        </FormField>
        <KvList pairs={[["Deals", refs.slice(0, 12).join(", ") + (refs.length > 12 ? ` +${refs.length - 12} more` : "")]]} />
      </div>
    </ModalShell>
  );
}

export function ReassignModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (m: string, r?: string | null) => void;
}) {
  const { dl, loading } = useDeal(dealRef);
  const [err, setErr] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<{ id: number; name: string }[] | null>(null);
  /* Kept apart from `err`, which belongs to the SAVE. The roster failing is not
     a failed reassignment, it just means there is nothing to pick from. */
  const [teamErr, setTeamErr] = useState<Refusal | null>(null);
  /* THE TWO PICKS LIVE IN STATE, not in the DOM. `SelectInput` renders the
     library's native select, which owns its own element id — so `val("raOwner")`
     reads nothing at all and the dialog would post an empty patch. State is
     also what lets the hidden inputs below keep the ids anything else expects. */
  const [owner, setOwner] = useState("");
  const [co, setCo] = useState("__keep");

  /* WHO THIS SESSION MAY HAND A DEAL TO, from deals/assignees/ — which comes
     with `deals.view`, the grant somebody reassigning a deal already holds by
     definition.

     It used to read the admin USER endpoint, the Settings → Team roster. But
     Reassign is gated on `deals.close`, not on team-module access, so a sales
     role without a /users/ grant was refused it every time — and both
     dropdowns then held nothing but "— leave as it is —". Neither could be
     operated at all, which is how the manual workaround for every other
     scoping gap on this screen came to be unusable too. */
  useEffect(() => {
    let cancelled = false;
    call(AdminOpsService.dealAssignees())
      .then((d) => { if (!cancelled) setPeople(d.people.map((u) => ({ id: u.id, name: u.name }))); })
      .catch((e: unknown) => { if (!cancelled) { setPeople([]); setTeamErr(refusalOf(e)); } });
    return () => { cancelled = true; };
  }, []);

  if (loading) return <Opening title="Reassign" dealRef={dealRef} onClose={onClose} />;
  if (!dl) return <Gone title="Reassign" dealRef={dealRef} onClose={onClose} />;

  const commit = () => {
    const body: { ownerId?: number; coOwnerId?: number | null; reason: string } = { reason: val("raReason") };
    if (owner) body.ownerId = Number(owner);
    // "" is the None row and means "no co-owner" — an explicit null clears it.
    if (co !== "__keep") body.coOwnerId = co ? Number(co) : null;
    setErr(null); setBusy(true);
    call(AdminOpsService.dealOwner(dealRef, body))
      .then(() => done("Ownership updated.", dealRef))
      .catch((e: unknown) => { setErr(refusalOf(e)); setBusy(false); });
  };

  const opts = (people || []).map((m) => ({ v: String(m.id), l: m.name }));
  /* WHO HOLDS IT NOW, ON THE ROWS THAT DECIDE IT. Both selects default to a
     keep-option, and "— leave as it is —" does not say what it is leaving: the
     person adding a co-owner could not see whose deal they were adding
     themselves to without closing the dialog. Worse when the roster fails to
     load, which is the state a sales head is permanently in.

     Read off the deal, never off `people`: the deal is already loaded by the
     time this renders, so the current owner and co-owner are legible even when
     the roster call was refused outright. */
  const ownerNow = dl.owner_id || "unassigned";
  const coOwnerNow = dl.co_owner_id || "none";

  return (
    <ModalShell ico="recon" title="Reassign" mono
      sub={<>{dealRef} · owner {ownerNow} · co-owner {coOwnerNow}</>} onClose={onClose}
      actions={<Commit onClose={onClose} onGo={commit} busy={busy}
        label="Save" busyLabel="Saving…" act="dl-reassign-go" dealRef={dealRef} />}
    >
      <div className="flex flex-col gap-5">
        <ErrSlot err={err} />
        {people === null ? <PaneLoading label="Loading the team…" /> : null}
        {teamErr
          ? <Alert tone="bad" title="The team list could not be loaded.">
              This dialog reads the people inside your own deal scope. There is nobody to
              pick from until it loads.{" "}
              <span className="font-mono">{teamErr.detail}</span>
            </Alert>
          : null}
        <FormField label="Owner" hint="Everyone with an admin account. A deal always has exactly one owner.">
          <SelectInput ariaLabel="Owner" value={owner} onChange={setOwner}
            options={[{ v: "", l: "— leave as it is (" + ownerNow + ") —" }].concat(opts)} />
          <input type="hidden" id="raOwner" value={owner} readOnly />
        </FormField>
        <FormField label="Co-owner" hint="A second pair of hands. Optional, and it never removes the owner.">
          <SelectInput ariaLabel="Co-owner" value={co} onChange={setCo}
            options={([{ v: "__keep", l: "— leave as it is (" + coOwnerNow + ") —" }, { v: "", l: "None" }] as { v: string; l: string }[]).concat(opts)} />
          <input type="hidden" id="raCo" value={co} readOnly />
        </FormField>
        <FormField id="raReason" label="Reason" req
          hint="Mandatory, and enforced by the server. It is appended to the timeline as a remark.">
          <Textarea id="raReason" rows={3} ph="Owner on extended leave; customer needs a response this week." />
        </FormField>
      </div>
    </ModalShell>
  );
}

