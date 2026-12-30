import { useEffect, useState } from "react";
import AdminOpsService from "../../../api/modules/adminOps";
import type { DealRow } from "../../../api/modules/adminOps";
import { Alert, Button, FormField, Input, ModalShell, Notice, PaneLoading } from "../../ui";
import { errMessage } from "../../../api/apiService";
import { call } from "./api";

export default function LinkDealModal({
  kind,
  id,
  label,
  onClose,
  onLinked,
}: {
  kind: "quotation" | "invoice" | "payment_link";
  id: number;
  label: string;
  onClose: () => void;
  onLinked: (dealRef: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRef, setSelectedRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    call(AdminOpsService.deals({ pageNo: 1, pageSize: 200 }))
      .then((d) => setDeals(d.deals || []))
      .catch((e) => setErr(errMessage(e)))
      .finally(() => setLoading(false));
  }, []);

  const q = search.trim().toLowerCase();
  const filtered = deals.filter((d) => {
    if (!q) return true;
    return [d.ref, d.contactName, d.businessName, d.phone, d.email].some((v) =>
      String(v || "").toLowerCase().includes(q)
    );
  }).slice(0, 40);

  const submit = async () => {
    const ref = selectedRef.trim();
    if (!ref) {
      setErr("Select a deal or enter a deal reference.");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const res = await call(AdminOpsService.linkDocumentToDeal({ kind, id, dealRef: ref }));
      onLinked(res.dealRef);
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      ico="link"
      tone="brand"
      title={`Link ${label} to a Deal`}
      sub="Attaches this standalone record (and any unlinked child invoices/payments) to the deal."
      onClose={onClose}
      actions={
        <div className="flex items-center gap-2">
          <Button color="secondary" isDisabled={busy} onClick={onClose}>Cancel</Button>
          <Button color="primary" isLoading={busy} isDisabled={!selectedRef.trim()} onClick={() => void submit()}>
            Link to Deal
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Notice tone="info">
          Once linked, the deal&apos;s <b>Q / I / ₹</b> chain and <b>Collected</b> total immediately include this record.
        </Notice>
        {err ? <Alert tone="bad">{err}</Alert> : null}

        <FormField label="Search or type Deal reference">
          <Input
            value={search}
            onChange={(v) => {
              setSearch(v);
              if (/^DL-\d+$/i.test(v.trim())) setSelectedRef(v.trim().toUpperCase());
            }}
            ph="Search by DL-xxxx, business, name, phone, or email…"
            autoFocus
          />
        </FormField>

        {loading ? (
          <PaneLoading label="Loading deals…" />
        ) : (
          <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
            {filtered.map((d) => {
              const active = selectedRef === d.ref;
              return (
                <button
                  key={d.ref}
                  type="button"
                  onClick={() => setSelectedRef(d.ref)}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                    active
                      ? "border-brand bg-brand-primary/15 text-primary"
                      : "border-secondary bg-primary text-secondary hover:border-primary"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-primary">
                      {d.businessName || d.contactName || d.ref}
                    </div>
                    <div className="truncate text-xs text-tertiary">
                      {d.contactName}{d.phone ? ` · ${d.phone}` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-brand-secondary">{d.ref}</span>
                </button>
              );
            })}
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-tertiary">No deals match &quot;{search}&quot;.</p>
            ) : null}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
