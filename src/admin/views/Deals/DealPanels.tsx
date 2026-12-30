/* =============================================================================
   Deals — Shared detail panels (Overview, Billing, Onboarding).
   Single source of truth rendered by BOTH Chat's right rail (`CtxPane`) and
   Table/Pipeline's `DealDrawer`, so both views offer exact parity without
   duplicated markup or drift. Built solely from shared UI primitives and
   semantic theme tokens (WCAG 2.2 AA, >=12px text, focus-visible rings).
   ============================================================================= */
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Button, Card, ConfirmModal, Eyebrow, Icon, KvList, Meter, Pill, cap, errorLine,
} from "../../ui";
import { go } from "../../ui/nav";
import { can } from "../../shell/AdminShell";
import { useShell } from "../../shell/ShellContext";
import { fmtDate } from "../../ui/format";
import { errMessage } from "../../../api/apiService";
import AdminOpsService from "../../../api/modules/adminOps";
import type { InvoiceRow, QuotationRow } from "../../../api/modules/adminOps";
import { ChainStrip } from "../chainStrip";
import { STATUS_LABEL as Q_LABEL, call } from "../Quotations/api";
import { STATUS_LABEL as I_LABEL } from "../Invoices/api";
import PaymentLinkModal from "../Quotations/PaymentLinkModal";
import MarkPaidOfflineModal from "../Quotations/MarkPaidOfflineModal";
import { canGeneratePaymentLink } from "../../auth/session";
import { D, STAGE, daysFrom, inr, place, refusalOf, render, usePop } from "./useDeals";
import type { DealDocsState, Params } from "./useDeals";
import { ChainCard, ContactNumber, MoneyCellCtx, StagePipeline, orDash } from "./bits";
import { GateBody } from "./menus";
import { useActs } from "./Modals";

export function DealOverviewPanel({ dl, docs }: { dl: any; docs: DealDocsState }) {
  const quote: QuotationRow | null = docs.quotations.length ? docs.quotations[0] : null;
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <Eyebrow>Money</Eyebrow>
        <div className="grid grid-cols-3 gap-2">
          <MoneyCellCtx k="deal value" v={dl.deal_value ? inr(dl.deal_value, { compact: true }) : "—"} />
          <MoneyCellCtx k="collected" v={inr(dl.revenue_collected || 0, { compact: true })} tone="ok" />
          <MoneyCellCtx k="outstanding" v={inr(dl.outstanding || 0, { compact: true })} tone="warn" />
        </div>
        {dl.deal_value
          ? <Meter tone="ok" value={dl.revenue_collected || 0} max={dl.deal_value}
              label="Collected against the deal value" />
          : null}
      </section>

      <section className="flex flex-col gap-2">
        <Eyebrow>Stage</Eyebrow>
        <StagePipeline stage={dl.stage} closeReason={dl.close_reason} compact />
        <p className="text-xs text-quaternary tnum">{Math.abs(daysFrom(dl.stage_since))} days in stage</p>
      </section>

      <section className="flex flex-col gap-2">
        <Eyebrow>Contact</Eyebrow>
        <KvList pairs={[
          ["Business", orDash(dl.business_name)],
          ["Email", dl.email
            ? <a className="rounded text-brand-secondary outline-focus-ring hover:underline focus-visible:outline-2" href={"mailto:" + dl.email}>{dl.email}</a>
            : null],
          ["Phone", <ContactNumber phone={dl.phone} name={dl.customer_name} />],
          ["Location", place(dl)],
        ]} />
      </section>

      <section className="flex flex-col gap-2">
        <Eyebrow>Deal facts</Eyebrow>
        <KvList pairs={([
          ["Owner", <>{dl.owner_id || "—"}{dl.co_owner_id ? <span className="block text-xs text-tertiary">co-owner: {dl.co_owner_id}</span> : null}</>],
          ["Interested in", orDash(dl.interested_in)],
          ["Enquiry", dl.enquiry_id ? <span className="font-mono tnum">{dl.enquiry_id}</span> : null],
          ["Created", D.fmtDate(dl.created_at)],
          ["Expected close", dl.expected_close_date ? D.fmtDate(dl.expected_close_date) : null],
          ["Discount", quote ? quote.discountPct + "%" : null],
          dl.close_reason ? ["Close reason", dl.close_reason] : null,
        ].filter(Boolean) as [ReactNode, ReactNode][])} />
      </section>
    </div>
  );
}

export function DealBillingPanel({ dl, docs }: { dl: any; docs: DealDocsState }) {
  const shell = useShell();
  const quote: QuotationRow | null = docs.quotations.length ? docs.quotations[0] : null;
  const docCount = docs.invoices.length + (quote ? 1 : 0);
  const canCreateLink = canGeneratePaymentLink();
  const showLinks = canCreateLink && (docs.paymentLinks?.length || (quote && (quote.status === "accepted" || quote.status === "issued")));

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <Eyebrow>Chain</Eyebrow>
        <ChainStrip dealRef={dl.deal_id} here="deal" quotation={quote} />
      </section>

      <section className="flex flex-col gap-2">
        <Eyebrow>Documents{docCount ? " · " + docCount : ""}</Eyebrow>
        {quote
          ? <ChainCard to={"#/quotations/" + quote.id} icon="quote"
              tone={quote.status === "accepted" ? "ok" : quote.status === "draft" ? "warn" : "q"}
              t1={<>{quote.quotationNumber || "Draft"} <span className="font-normal text-tertiary">v{quote.version}</span></>}
              t2={(Q_LABEL[quote.status] || cap(quote.status)) + " · " + inr(quote.grandTotalPaise)} />
          : <ChainAdd dl={dl} kind="quotation" docs={docs} />}
        {docs.invoices.length
          ? docs.invoices.map((i: InvoiceRow) => (
              <ChainCard key={i.id} to={"#/invoices/" + i.id} icon="invoice"
                tone={i.status === "issued" ? "ok" : i.status === "cancelled" ? "dead" : "warn"}
                t1={i.invoiceNumber || "Draft"}
                t2={(I_LABEL[i.status] || cap(i.status)) + " · " + inr(i.grandTotalPaise) +
                    (i.cancellationReason ? " · " + i.cancellationReason : "")} />
            ))
          : <ChainAdd dl={dl} kind="invoice" docs={docs} />}
      </section>

      {showLinks ? (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Eyebrow>Payment links{docs.paymentLinks?.length ? " · " + docs.paymentLinks.length : ""}</Eyebrow>
            {quote && (quote.status === "accepted" || quote.status === "issued") ? (
              <Button
                color="secondary"
                size="xs"
                ico="plus"
                onClick={() =>
                  shell.modal(
                    <PaymentLinkModal
                      quotation={quote}
                      dealRef={dl.deal_id}
                      onClose={shell.closeLayer}
                      onSuccess={() => render()}
                    />,
                    "md",
                  )
                }
              >
                New link
              </Button>
            ) : null}
          </div>

          {docs.paymentLinks?.length ? (
            docs.paymentLinks.map((pl) => (
              <Card key={pl.id} tight>
                <div className="flex flex-col gap-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-primary tnum">{inr(pl.amountPaise)}</span>
                    <Pill
                      xs
                      dot
                      text={pl.status === "paid" ? "Paid" : pl.status === "expired" ? "Expired" : pl.status === "cancelled" ? "Cancelled" : "Pending"}
                      tone={pl.status === "paid" ? "ok" : pl.status === "expired" ? "bad" : pl.status === "cancelled" ? "neutral" : "warn"}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-tertiary">
                    <span className="truncate font-mono">{pl.plinkId}</span>
                    {pl.paidAt ? (
                      <span className="shrink-0 font-medium text-success-primary tnum">{fmtDate(pl.paidAt)}</span>
                    ) : pl.expireBy ? (
                      <span className="shrink-0 tnum">exp {fmtDate(pl.expireBy)}</span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 border-t border-secondary pt-2">
                    <Button
                      color="secondary"
                      size="xs"
                      ico="copy"
                      className="flex-1"
                      onClick={() => {
                        navigator.clipboard.writeText(pl.shortUrl);
                        shell.toast("Link copied to clipboard.");
                      }}
                    >
                      Copy
                    </Button>
                    {pl.status === "created" && (can("payments", "record") || can("invoices", "issue") || can("invoices", "create")) ? (
                      <Button
                        color="primary"
                        size="xs"
                        ico="check"
                        className="flex-1"
                        onClick={() => shell.modal(
                          <MarkPaidOfflineModal
                            link={pl}
                            onClose={shell.closeLayer}
                            onSuccess={(msg) => {
                              shell.closeLayer();
                              shell.toast(msg, "ok");
                              render();
                            }}
                          />,
                          "md",
                        )}
                      >
                        Mark paid
                      </Button>
                    ) : null}
                    {pl.status !== "paid" ? (
                      <Button
                        color="secondary"
                        size="xs"
                        ico="refresh"
                        className="flex-1"
                        onClick={() => {
                          shell.toast("Checking Razorpay status…");
                          call(AdminOpsService.syncPaymentLink(pl.id))
                            .then((res) => {
                              shell.toast(res.message || "Payment status refreshed.");
                              render();
                            })
                            .catch((e: unknown) => shell.toast(errMessage(e), "bad"));
                        }}
                      >
                        Sync
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))
          ) : (
            <p className="rounded-lg border border-dashed border-secondary p-3 text-center text-xs text-tertiary">
              No payment links created yet.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}

export function DealOnboardingPanel({ dl, p }: { dl: any; p: Params }) {
  const shell = useShell();
  const acts = useActs(p);
  const usernameStr = dl.customer ? (typeof dl.customer === "object" ? dl.customer.username : dl.customer) : "";
  const isWon = dl.stage === STAGE.WON;

  let intakeSub = "Intake data connected";
  if (dl.has_intake) {
    try {
      const parsed = JSON.parse(dl.submission);
      intakeSub = `Submission #${parsed._submissionCount || 1} active`;
    } catch {
      intakeSub = "Intake data connected";
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Eyebrow>Customer intake form</Eyebrow>
          {dl.has_intake ? (
            <Button color="link-gray" size="xs" onClick={() => acts.linkIntake(dl.deal_id)}>
              Re-link
            </Button>
          ) : null}
        </div>
        <Card tight>
          <div className="flex flex-col gap-2.5 p-3">
            {dl.has_intake ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">Form captured</span>
                  <Pill xs dot tone="ok" text="Linked" />
                </div>
                <p className="text-xs text-tertiary">{intakeSub}</p>
                <Button color="secondary" size="sm" ico="quote" onClick={() => acts.response(dl.deal_id)}>
                  View answers
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">Not submitted yet</span>
                  <Pill xs tone="neutral" text="Optional" />
                </div>
                <p className="text-xs text-tertiary">
                  Share the Interior bazzar onboarding form link or attach an existing submission.
                </p>
                <Button
                  color="primary"
                  size="sm"
                  ico="copy"
                  data-act="dl-copy-form"
                  onClick={() => acts.copyFormLink(dl)}
                >
                  Copy onboarding form link
                </Button>
                <Button
                  color="secondary"
                  size="sm"
                  ico="link"
                  onClick={() => acts.linkIntake(dl.deal_id)}
                >
                  Link existing submission
                </Button>
                {dl.has_funnel ? (
                  <Button
                    color="link-gray"
                    size="xs"
                    ico="quote"
                    className="self-start"
                    onClick={() => acts.response(dl.deal_id)}
                  >
                    View funnel quiz answers
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </Card>
      </section>

      <section className="flex flex-col gap-2">
        <Eyebrow>Seller account</Eyebrow>
        <Card tight>
          <div className="flex flex-col gap-2.5 p-3">
            {dl.customer ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">Linked account</span>
                  <Pill xs dot tone="ok" text="Active" />
                </div>
                <span className="truncate font-mono text-xs text-tertiary">@{usernameStr}</span>
                <Button
                  color="secondary"
                  size="sm"
                  ico="user"
                  onClick={() => go("#/users?q=" + encodeURIComponent(usernameStr))}
                >
                  View user profile
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-primary">No seller account yet</span>
                  <Pill xs tone={isWon ? "ok" : "neutral"} text={isWon ? "Ready" : "Won only"} />
                </div>
                {isWon ? (
                  <Button
                    color="primary"
                    size="sm"
                    ico="shield"
                    onClick={() => acts.createBusiness(dl.deal_id)}
                  >
                    Create business account
                  </Button>
                ) : (
                  <p className="text-xs text-tertiary">
                    Available once this deal is closed <b>Won</b> (requires an accepted quotation).
                  </p>
                )}
              </>
            )}
          </div>
        </Card>
      </section>
      {dl.customer && !isWon ? (
        <span className="sr-only" onClick={() => shell.toast("Account already linked.", "warn")} />
      ) : null}
    </div>
  );
}

/* THE EMPTY SLOT, AS THE WAY TO FILL IT — with clear inline prerequisite text. */
function ChainAdd({ dl, kind, docs }: {
  dl: any; kind: "quotation" | "invoice"; docs: DealDocsState;
}) {
  const shell = useShell();
  const pop = usePop();
  const [busy, setBusy] = useState(false);

  if (docs.loading) return <p className="text-xs text-quaternary">Loading…</p>;

  const gate = chainGate(dl, kind, docs);
  const label = kind === "quotation" ? "Create quote" : "Raise invoice";

  if (gate) return (
    <div className="flex flex-col gap-1">
      <button type="button" data-act="dl-gate" title={gate.title}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary px-3 py-2.5 text-xs font-medium text-tertiary outline-focus-ring transition duration-100 hover:border-secondary hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={(e) => pop(e, <GateBody title={gate.title} body={gate.body} />, { width: 288 })}>
        <Icon name="lock" size="sm" />{label}
      </button>
      <p className="px-1 text-xs text-quaternary">{gate.title}</p>
    </div>
  );

  const accepted = docs.quotations.filter((q) => q.status === "accepted");
  const create = () => {
    setBusy(true);
    (kind === "quotation"
      ? AdminOpsService.createQuotation(dl.deal_id).then((r) => ({ base: "#/quotations/", r }))
      : AdminOpsService.createInvoice(dl.deal_id, accepted[0].id).then((r) => ({ base: "#/invoices/", r }))
    ).then(({ base, r }) => {
      if (r.response === false) {
        setBusy(false);
        shell.toast(errorLine(r.code, (r.data as any)?.message || r.message), "bad");
        return;
      }
      shell.toast(kind === "quotation" ? "Quotation drafted." : "Invoice drafted.");
      render();
      go(base + r.data.id + "?mode=edit");
    }).catch((e: unknown) => {
      setBusy(false);
      const f = refusalOf(e);
      shell.toast(errorLine(f.http, f.detail), "bad");
    });
  };

  const ask = () => shell.modal(
    <ConfirmModal
      title={kind === "quotation" ? "Create a draft quotation?" : "Raise a draft invoice?"}
      body={(kind === "quotation"
        ? "This saves a new draft quotation on " + dl.deal_id
        : "This saves a new draft invoice against the accepted quotation on " + dl.deal_id)
        + " now and opens it for editing. Nothing reaches the customer until you issue it."}
      verb={kind === "quotation" ? "Create draft" : "Raise draft"}
      onClose={shell.closeLayer}
      onConfirm={() => { shell.closeLayer(); create(); }} />);

  return (
    <button type="button" disabled={busy} onClick={ask}
      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-brand px-3 py-2.5 text-xs font-semibold text-brand-secondary outline-focus-ring transition duration-100 hover:bg-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
      <Icon name="plus" size="sm" />{busy ? "Working…" : label}
    </button>
  );
}

type Gate = { title: string; body: string } | null;
function chainGate(dl: any, kind: "quotation" | "invoice", docs: DealDocsState): Gate {
  if (kind === "quotation") {
    if (!can("quotations", "create"))
      return { title: "Not in your access",
               body: "Creating quotations is not in your role for this session." };
    if (dl.stage >= STAGE.WON)
      return { title: "This deal is " + D.STAGES[dl.stage].label,
               body: "A quotation is an offer, and a closed deal is not open to one. Reopen the " +
                     "deal first and the draft can be raised against it." };
    return null;
  }
  if (!can("invoices", "create"))
    return { title: "Not in your access",
             body: "Raising invoices is not in your role for this session." };
  const live = docs.quotations.filter((q) => q.status !== "superseded" && q.status !== "cancelled");
  if (!live.length)
    return { title: "No quotation yet",
             body: "An invoice bills an accepted quotation — create and accept one first, or raise a standalone invoice under Invoices." };
  if (!live.some((q) => q.status === "accepted"))
    return { title: "Quotation not accepted yet",
             body: "This deal's quotation is " + (Q_LABEL[live[0].status] || live[0].status).toLowerCase() +
                   ". Until it is accepted there is no agreed amount to bill here." };
  if (dl.deal_value && (dl.revenue_collected || 0) >= dl.deal_value)
    return { title: "Everything is invoiced",
             body: "The accepted value of this deal is fully covered by the invoices already raised." };
  return null;
}
