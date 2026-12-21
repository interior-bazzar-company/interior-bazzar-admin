/* =====================================================================
   QUOTATIONS — the real thing, from `v1/admin/quotations/`
   (interior_deals_billing.Quotation, via interior_admin QuotationsViews).

   A quotation is born inside a Deal, priced by hand (no plan-catalogue
   lookup — the agent types the name/term/total/installments/discount), and
   frozen the moment it is issued: there is no PUT on an issued quotation,
   only Revise (clone into a new draft) or a status change (Accept/Reject/
   Cancel). See interior_admin/Controllers/Quotations/QuotationsController.py
   for the full state machine this module is a thin client over.

   Failure envelope: same house style as Deals/Plans — HTTP 200 always,
   `response:false` carries the refusal. `call()` unwraps it into a throw.
   ===================================================================== */
import { useEffect, useState } from "react";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import type { PlanRow, QuotationRow, QuotationsListResponse } from "../../../api/modules/adminOps";
import { AppExceptions } from "../../../api/apiService";

export { call };
export type { QuotationRow };

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", issued: "Issued", accepted: "Accepted", rejected: "Rejected",
  expired: "Expired", superseded: "Superseded", cancelled: "Cancelled",
};
export const STATUS_TONE: Record<string, string> = {
  draft: "", issued: "warn", accepted: "ok", rejected: "bad",
  /* Cancelled is red, not grey-struck: it used to render identically to
     superseded, and the two mean opposite things — one was replaced by a
     newer version, the other was killed. */
  expired: "dead", superseded: "dead", cancelled: "bad",
};

/** ₹1,23,456.50 (typed by a human) → 12345650 paise. Blank/garbage → 0. */
export function rupeesToPaise(v: string): number {
  const n = parseFloat(String(v || "").replace(/[^\d.]/g, ""));
  return isNaN(n) ? 0 : Math.round(n * 100);
}
/** Paise → "123456.50" (or "" for 0/absent), the shape an <input> edits. */
export function paiseToRupees(p: number | null | undefined): string {
  if (!p) return "";
  const r = p / 100;
  return r % 1 === 0 ? String(r) : r.toFixed(2);
}

export type QuotationsListState = { loading: boolean; rows: QuotationRow[]; total: number; error: string | null };

/** Re-fetched whenever `tick` or a filter changes — this module's stand-in
 *  for the deleted engine's render() pump. */
export function useQuotationsList(
  tick: number, params: { deal?: string; status?: string; owner?: number; sort?: string }
): QuotationsListState {
  const [state, setState] = useState<QuotationsListState>({ loading: true, rows: [], total: 0, error: null });
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    call(AdminOpsService.quotations({ ...params, pageSize: 200 }))
      .then((data: QuotationsListResponse) => {
        if (cancelled) return;
        setState({ loading: false, rows: data.quotations || [], total: data.total || 0, error: null });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState({ loading: false, rows: [], total: 0,
          error: e instanceof AppExceptions ? e.message : "Could not reach the server." });
      });
    return () => { cancelled = true; };
  }, [tick, params.deal, params.status, params.owner, params.sort]);
  return state;
}

/** Quotations on the same deal plus the explicit parent/revision family.
 *  Standalone revisions have no deal to query, and a revision can be attached
 *  to a deal different from its source, so both relationships are needed. */
export function useQuotationVersions(q: Pick<QuotationRow, "id" | "dealRef">): { versions: QuotationRow[] } {
  const [versions, setVersions] = useState<QuotationRow[]>([]);
  useEffect(() => {
    let cancelled = false;
    const dealRows = q.dealRef
      ? call(AdminOpsService.quotations({ deal: q.dealRef, pageSize: 50 }))
      : Promise.resolve({ quotations: [], total: 0, pageNo: 1, pageSize: 50 });
    Promise.all([
      dealRows,
      call(AdminOpsService.quotations({ lineage: q.id, pageSize: 50 })),
    ])
      .then(([dealData, lineageData]: [QuotationsListResponse, QuotationsListResponse]) => {
        if (cancelled) return;
        const byId = new Map<number, QuotationRow>();
        for (const row of [...(dealData.quotations || []), ...(lineageData.quotations || [])]) byId.set(row.id, row);
        const rows = [...byId.values()];
        rows.sort((a, b) => a.version - b.version || a.id - b.id);
        setVersions(rows);
      })
      .catch(() => { if (!cancelled) setVersions([]); });
    return () => { cancelled = true; };
  }, [q.id, q.dealRef]);
  return { versions };
}

export type QuotationState = { loading: boolean; quotation: QuotationRow | null; notFound: boolean };

/** One quotation, with its events — re-fetched on `tick` so the drawer
 *  refreshes after every write, same as the list does. */
export function useQuotation(id: number | null, tick: number): QuotationState {
  const [state, setState] = useState<QuotationState>({ loading: true, quotation: null, notFound: false });
  useEffect(() => {
    if (!id) { setState({ loading: false, quotation: null, notFound: false }); return; }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    call(AdminOpsService.quotation(id))
      .then((data: QuotationRow) => { if (!cancelled) setState({ loading: false, quotation: data, notFound: false }); })
      .catch(() => { if (!cancelled) setState({ loading: false, quotation: null, notFound: true }); });
    return () => { cancelled = true; };
  }, [id, tick]);
  return state;
}

/** The real plan catalogue (`v1/admin/plans/`, app_ib.Subscription) — the same
 *  rows the Plans module edits and the pricing page reads. Archived plans are
 *  left out: a plan that is not sold is not quotable. A session without plan
 *  access simply gets an empty list, and the builder falls back to a typed
 *  plan name rather than breaking. */
/* ONE catalogue fetch shared by every consumer (F-AD-72, F-AD-27). The builder,
   its live preview sheet and the picker each used to fetch `plans/` on their
   own mount - four requests per open - and a consumer that remounted while its
   request was in flight dropped the answer and stayed on "Loading". The
   in-flight promise is now shared and the answer kept for 30 s. */
const CATALOGUE_TTL_MS = 30000;
let catalogue: { at: number; plans: PlanRow[] | null; p: Promise<PlanRow[]> } | null = null;
function loadCatalogue(): Promise<PlanRow[]> {
  if (catalogue && Date.now() - catalogue.at < CATALOGUE_TTL_MS) return catalogue.p;
  const entry: NonNullable<typeof catalogue> = { at: Date.now(), plans: null, p: Promise.resolve([]) };
  entry.p = AdminOpsService.plans()
    .then((r) => {
      const rows = r.response === false ? [] : (r.data.plans || []).filter((p) => p.isActive && !p.isArchived);
      entry.plans = rows;
      return rows;
    })
    .catch(() => { if (catalogue === entry) catalogue = null; return [] as PlanRow[]; });
  catalogue = entry;
  return entry.p;
}

export function usePlanCatalogue(): { plans: PlanRow[]; loading: boolean } {
  const [state, setState] = useState<{ plans: PlanRow[]; loading: boolean }>(() =>
    catalogue && catalogue.plans && Date.now() - catalogue.at < CATALOGUE_TTL_MS
      ? { plans: catalogue.plans, loading: false } : { plans: [], loading: true });
  useEffect(() => {
    let cancelled = false;
    loadCatalogue().then((plans) => { if (!cancelled) setState({ plans, loading: false }); });
    return () => { cancelled = true; };
  }, []);
  return state;
}
