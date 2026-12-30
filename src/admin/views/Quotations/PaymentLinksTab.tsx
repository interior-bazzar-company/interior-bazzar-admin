import { useEffect, useState } from "react";
import AdminOpsService from "../../../api/modules/adminOps";
import type { DealPaymentLinkRow } from "../../../api/modules/adminOps";
import { Alert, Button, EmptyState, FilterBar, ListSkeleton, ListTable, MoreMenu, Pill, Select } from "../../ui";
import type { MenuItem } from "../../ui";
import { inr, fmtDate } from "../../ui/format";
import { useShell } from "../../shell/ShellContext";
import { useNav } from "../../shell/AdminShell";
import { errMessage } from "../../../api/apiService";
import { call } from "./api";
import PaymentLinkModal from "./PaymentLinkModal";
import MarkPaidOfflineModal from "./MarkPaidOfflineModal";
import LinkDealModal from "./LinkDealModal";
import { can, canGeneratePaymentLink } from "../../auth/session";

const TONE: Record<string, "warn" | "ok" | "neutral" | "bad"> = {
  created: "warn",
  paid: "ok",
  expired: "bad",
  cancelled: "neutral",
};

export default function PaymentLinksTab() {
  const { modal, closeLayer, toast } = useShell();
  const { go } = useNav();
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [links, setLinks] = useState<DealPaymentLinkRow[]>([]);
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");

  useEffect(() => {
    setLoading(true);
    setErr(null);
    call(AdminOpsService.listAllPaymentLinks({
      ...(status ? { status } : {}),
      ...(kind === "standalone" ? { standalone: true } : kind === "linked" ? { standalone: false } : {}),
      pageSize: 100,
    }))
      .then((d) => { setLinks(d.paymentLinks || []); setLoading(false); })
      .catch((e: unknown) => { setErr(errMessage(e)); setLoading(false); });
  }, [status, kind, tick]);

  const openCreate = () => modal(
    <PaymentLinkModal onClose={closeLayer} onSuccess={() => setTick((t) => t + 1)} />,
    "md"
  );

  const sync = (id: number) => call(AdminOpsService.syncPaymentLink(id))
    .then((res) => { toast(res.message || "Payment status synced."); setTick((t) => t + 1); })
    .catch((e: unknown) => toast(errMessage(e), "bad"));

  const cancel = (id: number) => call(AdminOpsService.cancelPaymentLink(id))
    .then(() => { toast("Payment link cancelled."); setTick((t) => t + 1); })
    .catch((e: unknown) => toast(errMessage(e), "bad"));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterBar
          search={null}
          filters={
            <>
              <Select name="plStatus" label="Status" value={status} onFilter={(_n, v) => setStatus(v)}
                options={[
                  { v: "created", l: "Pending (Created)" },
                  { v: "paid", l: "Paid" },
                  { v: "expired", l: "Expired" },
                  { v: "cancelled", l: "Cancelled" },
                ]} />
              <Select name="plKind" label="Connection" value={kind} onFilter={(_n, v) => setKind(v)}
                options={[
                  { v: "standalone", l: "Standalone only" },
                  { v: "linked", l: "Linked to Deal / Quote / Invoice" },
                ]} />
            </>
          }
          chips={null}
        />
        {canGeneratePaymentLink() ? <Button color="primary" ico="cash" onClick={openCreate}>Create payment link</Button> : null}
      </div>

      {err ? <Alert tone="bad" title="Could not load payment links.">{err}</Alert> : null}

      {loading && !links.length ? <ListSkeleton /> : !links.length ? (
        <EmptyState
          icon="cash"
          title="No payment links yet"
          body="Create standalone Razorpay payment links directly or from any quotation or invoice."
          action={canGeneratePaymentLink()
            ? <Button color="primary" ico="cash" onClick={openCreate}>Create payment link</Button>
            : undefined}
        />
      ) : (
        <ListTable min="58rem" head={<tr>
          <th scope="col">Link &amp; Purpose</th>
          <th scope="col">Customer</th>
          <th scope="col">Connection</th>
          <th scope="col" className="n">Amount</th>
          <th scope="col">Status</th>
          <th scope="col">Created</th>
          <th scope="col" className="acts"><span className="sr-only">Actions</span></th>
        </tr>}>
          {links.map((lnk) => {
            const menu: MenuItem[] = [
              {
                icon: "copy", label: "Copy URL", act: () => {
                  navigator.clipboard.writeText(lnk.shortUrl);
                  toast("Copied checkout link.");
                },
              },
              { icon: "refresh", label: "Sync status", act: () => sync(lnk.id) },
              ...(lnk.status === "created" && (can("payments", "record") || can("invoices", "issue") || can("invoices", "create"))
                ? [{
                    icon: "check" as const,
                    label: "Mark paid offline",
                    act: () => modal(
                      <MarkPaidOfflineModal
                        link={lnk}
                        onClose={closeLayer}
                        onSuccess={(msg) => { closeLayer(); toast(msg, "ok"); setTick((t) => t + 1); }}
                      />,
                      "md",
                    ),
                  }]
                : []),
              ...(!lnk.dealRef && (can("deals", "edit") || can("invoices", "edit") || can("quotations", "edit") || can("payments", "record"))
                ? [{
                    icon: "link" as const,
                    label: "Link to deal",
                    act: () => modal(
                      <LinkDealModal
                        kind="payment_link"
                        id={lnk.id}
                        label={lnk.plinkId}
                        onClose={closeLayer}
                        onLinked={(ref) => { closeLayer(); toast(`Linked to ${ref}.`, "ok"); setTick((t) => t + 1); }}
                      />,
                      "md",
                    ),
                  }]
                : []),
              ...(lnk.invoiceId ? [{ icon: "invoice" as const, label: "Open invoice", act: () => go("#/invoices/" + lnk.invoiceId) }] : []),
              ...(lnk.quotationId ? [{ icon: "quote" as const, label: "Open quotation", act: () => go("#/quotations/" + lnk.quotationId) }] : []),
              ...(lnk.dealRef ? [{ icon: "deal" as const, label: "Open deal", act: () => go("#/deals/" + lnk.dealRef) }] : []),
              ...(lnk.status === "created" && can("invoices", "cancel")
                ? [{ icon: "x" as const, label: "Cancel link", tone: "bad" as const, act: () => cancel(lnk.id) }]
                : []),
            ];
            return (
              <tr key={lnk.id}>
                <td className="cell-1">
                  <span className="font-mono text-xs text-primary">{lnk.plinkId}</span>
                  <div className="cell-2 truncate max-w-xs">{lnk.description || "Payment link"}</div>
                </td>
                <td>
                  <div className="text-sm text-primary">{lnk.customerName || "—"}</div>
                  <div className="cell-2">{lnk.customerEmail || lnk.customerPhone || "—"}</div>
                </td>
                <td className="mono text-xs">
                  {lnk.dealRef || lnk.quotationNumber || lnk.quotationId || lnk.invoiceNumber || lnk.invoiceId
                    ? <>
                        {lnk.dealRef ? <span>{lnk.dealRef} </span> : null}
                        {lnk.invoiceNumber ? <span className="text-brand-secondary">{lnk.invoiceNumber}</span> : null}
                        {lnk.quotationId
                          ? <span className="text-tertiary">{lnk.dealRef || lnk.invoiceNumber ? " · " : ""}Q#{lnk.quotationId}</span>
                          : null}
                      </>
                    : <Pill xs text="Standalone" tone="neutral" />}
                </td>
                <td className="n font-mono tnum font-semibold">{inr(lnk.amountPaise)}</td>
                <td>
                  <Pill dot xs text={lnk.status} tone={TONE[lnk.status] || "neutral"} />
                  {lnk.paidAt ? <div className="cell-2">{fmtDate(lnk.paidAt)}</div> : null}
                </td>
                <td className="text-xs text-tertiary tnum">
                  {fmtDate(lnk.createdAt)}
                  {lnk.expireBy ? <div className="cell-2">exp {fmtDate(lnk.expireBy)}</div> : null}
                </td>
                <td className="acts">
                  <MoreMenu items={menu} small align="right" />
                </td>
              </tr>
            );
          })}
        </ListTable>
      )}
    </div>
  );
}
