/* =============================================================================
   Deals — THE DRAWER. Table and Pipeline open a deal here; Chat replaces it
   with its own three-pane workspace.
   -----------------------------------------------------------------------------
   Everything on this screen is the deal detail endpoint's response: the facts,
   the stage history, the remarks. It reads top to bottom the way a record
   should — who this is, where it is in the funnel, what it is worth, what is
   owed of it next, then the facts, then everything that has happened to it.

   The Payments and Documents tabs and the invoice chips are gone: every one of
   them rendered the browser-side engine's seed store, which held rows for
   fourteen demo deals and nothing for a real one. They come back reading from
   the models when the models exist.
   ============================================================================= */
import { useEffect, useState } from "react";
import {
  Alert, Avatar, Button, DrawerShell, Eyebrow, Input, MoreMenu, Notice, PaneLoading,
  Pill, Tabs, Timeline
} from "../../ui";
import { go } from "../../ui/nav";
import { useShell } from "../../shell/ShellContext";
import {
  D, STAGE, daysFrom, head, listHash, relativeDate, useDealApi, useDealDocs,
  useEngineTick, val
} from "./useDeals";
import type { Params } from "./useDeals";
import { Rich, TagChips } from "./bits";
import { DealBillingPanel, DealOnboardingPanel, DealOverviewPanel } from "./DealPanels";
import { useActs } from "./Modals";
import { PrioMenu, StageMenu } from "./menus";

export function DealDrawer({ dealRef, p }: { dealRef: string; p: Params }) {
  useEngineTick();
  const shell = useShell();
  const acts = useActs(p);
  const api = useDealApi(dealRef);
  const docs = useDealDocs(dealRef);
  const [tab, setTab] = useState<"overview" | "billing" | "onboarding" | "timeline">("overview");

  useEffect(() => {
    if (api.loading) return;
    if (api.notFound) {
      shell.toast("Deal " + dealRef + " not found.", "bad");
      shell.closeLayer(); go("#/deals"); return;
    }
    if (api.forbidden) {
      shell.toast("403 — that deal is not yours.", "bad");
      shell.closeLayer(); go("#/deals");
    }
  }, [api.loading, api.notFound, api.forbidden, dealRef, shell]);

  const back = listHash(p);
  const close = () => { shell.closeLayer(); go(back); };

  if (api.forbidden || api.notFound) return null;
  if (!api.deal || api.stale) {
    return (
      <DrawerShell title="Deal" sub={dealRef} onClose={close}>
        <PaneLoading label={"Opening " + dealRef + "…"} />
      </DrawerShell>
    );
  }
  const dl = api.deal;
  const over = dl.next_action && daysFrom(dl.next_action.date) < 0 && dl.stage < STAGE.WON;
  const docCount = docs.invoices.length + (docs.quotations.length ? 1 : 0);

  return (
    <DrawerShell
      mark={<Avatar name={dl.customer_name} lg />}
      title={dl.customer_name}
      sub={<span className="font-mono tnum">{dl.deal_id}{dl.business_name ? <span className="font-sans"> · {dl.business_name}</span> : null}</span>}
      onClose={close}
      actions={<ActionBar dl={dl} p={p} />}
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <StageMenu dl={dl} size="xs" onPick={(to) => {
            if (to === STAGE.LOST || to === STAGE.WON) acts.closeDeal(dl.deal_id);
            else acts.stageRemark(dl.deal_id, to, dl.stage);
          }} />
          <PrioMenu dl={dl} size="xs" onPick={(v) => acts.priority(dl.deal_id, v)} />
          {dl.is_stalled ? <Pill dot tone="bad" text="Stalled" /> : null}
          {dl.tags && dl.tags.length ? <TagChips max={3} tags={dl.tags} /> : null}
        </div>

        {dl.next_action
          ? <Alert tone={over ? "bad" : "info"} ico={over ? "alert" : "clock"}
              title={"Next action " + relativeDate(dl.next_action.date) + (over ? " — overdue" : "")}
              action={
                <Button color="secondary" size="xs" data-act="dl-clear-next" data-ref={dealRef}
                  onClick={() => acts.clearNext(dealRef)}>Clear</Button>
              }>
              {dl.next_action.note}
            </Alert>
          : null}

        <Tabs
          cur={tab}
          onPick={(k) => setTab(k as typeof tab)}
          items={[
            { k: "overview", label: "Overview" },
            { k: "billing", label: "Billing", n: docCount || undefined, quiet: true },
            { k: "onboarding", label: "Onboarding" },
            { k: "timeline", label: "Timeline", n: api.timeline.length || undefined, quiet: true },
          ]}
        />

        {tab === "overview" ? <DealOverviewPanel dl={dl} docs={docs} />
          : tab === "billing" ? <DealBillingPanel dl={dl} docs={docs} />
          : tab === "onboarding" ? <DealOnboardingPanel dl={dl} p={p} />
          : <TimelineTab dl={dl} ev={api.timeline} p={p} />}
      </div>
    </DrawerShell>
  );
}

/* Single home per action: Stage/Priority sit in the header above; Intake &
   Seller account sit in the Onboarding tab. No duplicate Change stage here. */
function ActionBar({ dl, p }: { dl: any; p: Params }) {
  const acts = useActs(p);
  const ref = dl.deal_id;
  const items = [
    { icon: "rupee", label: dl.deal_value ? "Change deal value" : "Set deal value", act: () => acts.value(ref) },
    { icon: "tag", label: "Lists", act: () => acts.tags(ref) },
    ...(head() ? [{ icon: "recon", label: "Reassign", act: () => acts.reassign(ref) }] : []),
    ...(head() ? [{ icon: "x", label: "Close deal", act: () => acts.closeDeal(ref), tone: "bad" }] : []),
  ];
  return (
    <>
      <MoreMenu label="Actions" items={items} />
      <Button color="secondary" ico="edit" data-act="dl-edit" data-ref={ref} onClick={() => acts.edit(ref)}>Edit deal</Button>
      <Button color="primary" ico="note" data-act="dl-remark" data-ref={ref} onClick={() => acts.remark(ref)}>Add remark</Button>
    </>
  );
}

/* `ev` is the API's own transitions + remarks, adapted in adapter.ts. It is
   the whole history there is: the engine's quote/invoice/payment lines are
   gone with the stores that invented them. */
function TimelineTab({ dl, ev, p }: {
  dl: any; ev: { kind: string; tone: string; at: string; by: string; text: string }[]; p: Params;
}) {
  const acts = useActs(p);
  const add = () => {
    const text = val("dlQuickRemark");
    if (!text) return;
    acts.quick(dl.deal_id);
    const el = document.getElementById("dlQuickRemark") as HTMLInputElement | null;
    if (el) el.value = "";
  };
  return (
    <div className="flex flex-col gap-4">
      {/* THREE CLICKS AND ONE TEXT FIELD — the most repeated action in the
          module, at the top of the thing it appends to. Adding a remark also
          clears the stalled flag, server-side. */}
      <div className="flex items-center gap-2">
        <Input id="dlQuickRemark" ph="Log a call, a message, a site visit…" ariaLabel="Quick remark" onEnter={add} />
        <Button color="secondary" ico="plus" data-act="dl-quick" data-ref={dl.deal_id} onClick={add}>Add</Button>
      </div>

      {ev.length
        ? <Timeline items={ev.map((e: any) => ({
            tone: e.tone === "bad" ? "bad" : e.kind === "SYSTEM" ? "sys" : undefined,
            title: <span className="flex flex-wrap items-center gap-2">
              <Pill xs tone={e.tone === "bad" ? "bad" : e.kind === "SYSTEM" ? "sys" : "neutral"} text={e.kind} />
              <span className="text-xs font-normal text-tertiary tnum">{D.fmtDate(e.at)}</span>
            </span>,
            body: e.kind === "REMARK" || e.kind === "SYSTEM" ? e.text : <Rich text={e.text} />,
            meta: e.by,
          }))} />
        : <div className="flex flex-col gap-1">
            <Eyebrow bare>Nothing yet</Eyebrow>
            <p className="text-sm text-tertiary">
              No stage move and no remark has been recorded against this deal. The first one you add
              appears here, under your name.
            </p>
          </div>}

      <Notice ico="lock" text={<>
        Nothing in this timeline is editable or deletable. <b>There is no PUT and no DELETE endpoint</b>{" "}
        for a remark or a transition — immutability is enforced by the absence of the API, not by a
        permission check.
      </>} />
    </div>
  );
}
