import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Button, FormSection, Input, KvList, ModalShell, Notice, PaneLoading, Pill
} from "../../ui";
import { useShell } from "../../shell/ShellContext";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import { D } from "./useDeals";
import { isIntakeSubmitted } from "./adapter";
import { Gone, Opening, useDeal } from "./modalShared";

function parseSubmission(raw: string): Record<string, string> | null {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const out: Record<string, string> = {};
    for (const k of Object.keys(obj)) out[k] = obj[k] === null || obj[k] === undefined ? "" : String(obj[k]);
    return out;
  } catch { return null; }
}

/* `contact_name` -> `contact name`. Mechanical and reversible — it swaps
   separators for spaces and nothing else. Deliberately NOT a lookup table of
   pretty labels: the two funnels name their own fields and add new ones
   without asking, so a table would render half the form under a friendly name
   and the other half raw, and the friendly half would be the one that goes
   stale. The raw block below shows the keys exactly as sent either way. */
const humanKey = (k: string) => k.replace(/[_-]+/g, " ").trim() || k;

export function ResponseModal({ dealRef, onClose }: { dealRef: string; onClose: () => void }) {
  const { dl, loading } = useDeal(dealRef);
  if (loading) return <Opening title="Form response" dealRef={dealRef} onClose={onClose} />;
  if (!dl) return <Gone title="Form response" dealRef={dealRef} onClose={onClose} />;

  const isIntake = isIntakeSubmitted(dl.submission || "");
  const answers = parseSubmission(dl.submission || "");
  
  // Filter out internal metadata keys from main view
  const keys = answers
    ? Object.keys(answers).filter((k) => !k.startsWith("_") && k !== "is_google_form")
    : [];

  const modalTitle = isIntake ? "Business Intake Response" : "Marketing Funnel Survey";
  const subTitle = isIntake ? (dl.business_name || dl.customer_name) : dl.customer_name;
  const subCount = answers?._submissionCount ? Number(answers._submissionCount) : 1;
  const lastSubAt = answers?._lastSubmittedAt || null;

  const isLegacyGoogle = answers?.is_google_form === "true" || answers?._source !== "interior_bazzar_form" && keys.some((k) => k.startsWith("entry."));
  const sourceLabel = isLegacyGoogle ? "Google Form onboarding intake" : "Interior bazzar Onboarding Form";
  const formId = answers?._formId || null;

  return (
    <ModalShell ico="quote" tone="brand" title={modalTitle} mono
      sub={<>{dealRef} · {subTitle}{subCount > 1 ? <> · <Pill xs tone="info" text={`Submission #${subCount}`} /></> : null}</>}
      onClose={onClose}
      actions={<Button color="secondary" data-close="1" onClick={onClose}>Close</Button>}>
      <FormSection title={isIntake ? "Customer Intake Form Data" : "Inbound Lead Qualification Answers"} descInline desc={<>
        {isIntake
          ? <>Received via <b>{sourceLabel}</b>{lastSubAt ? <> on {D.fmtDate(lastSubAt)}</> : (dl.created_at ? <> on {D.fmtDate(dl.created_at)}</> : null)}{formId ? <> · Form ID <span className="font-mono">{formId.slice(0, 18)}…</span></> : null}.</>
          : <>{dl.enquiry_id ? <>Received through <span className="font-mono">{dl.enquiry_id}</span></> : "Received through website/ad marketing funnel"}{dl.created_at ? <> on {D.fmtDate(dl.created_at)}</> : null}.</>}
        {" "}These are the submitted answers — correcting deal facts does not alter this record.
      </>}>
        {answers === null
          ? <Notice tone="bad" text={<>
              <b>This response could not be read.</b> It was stored, but it is not the JSON object
              this dialog expects, so there is nothing to lay out as questions and answers. The raw
              text below is exactly what we hold — it is the whole record, so nothing is lost.
            </>} />
          : keys.length === 0
            ? <Notice text={<>The form was submitted with no answers on it. That is what we hold —
                the deal itself carries the name and number it was created from.</>} />
            : <KvList pairs={keys.map((k) => [humanKey(k), answers[k]] as [ReactNode, ReactNode])} />}

        {/* Folded, and always present. */}
        <details className="group mt-3">
          <summary className="cursor-pointer text-xs font-medium text-tertiary hover:text-secondary">Raw payload</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-xs text-secondary">{dl.submission || ""}</pre>
        </details>
      </FormSection>
    </ModalShell>
  );
}

/* ==========================================================================
   REMARK
   ====================================================================== */

export function LinkIntakeModal({ dealRef, onClose, done }: {
  dealRef: string; onClose: () => void; done: (msg: string, ref?: string | null) => void;
}) {
  const shell = useShell();
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [linkingId, setLinkingId] = useState<number | null>(null);

  const fetchSubmissions = (searchQuery: string) => {
    setLoading(true);
    call(AdminOpsService.getUnassignedIntakes(searchQuery))
      .then((res: any) => {
        setItems(res?.items || []);
      })
      .catch((err: any) => {
        shell.toast(err?.message || "Could not fetch unassigned submissions", "bad");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSubmissions(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const handleLink = (item: any) => {
    setLinkingId(item.id);
    call(AdminOpsService.linkIntakeToDeal(dealRef, item.id))
      .then(() => {
        done(`Connected form submission to ${dealRef}. Form data applied with priority.`, dealRef);
      })
      .catch((err: any) => {
        shell.toast(err?.message || "Failed to link submission", "bad");
      })
      .finally(() => setLinkingId(null));
  };

  return (
    <ModalShell
      title={`Connect Onboarding Form Submission — ${dealRef}`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 text-xs">
        <Notice tone="info">
          Search and connect unassigned onboarding form submissions (including legacy Google Form entries). 
          <strong> Note: Form data will update this deal with highest priority.</strong>
        </Notice>

        <div className="flex items-center gap-2">
          <Input
            value={query}
            onChange={setQuery}
            ph="Search by business name, contact person, phone, email, or city..."
            autoFocus
          />
        </div>

        {loading ? (
          <PaneLoading label="Searching unassigned submissions…" />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-secondary py-10 text-center text-secondary">
            <p className="font-semibold text-primary">No unassigned intake submissions found</p>
            <p className="mt-1 text-xs text-tertiary">
              {query ? `No unlinked submissions matching "${query}"` : "All Google Form submissions are already linked to deals."}
            </p>
          </div>
        ) : (
          <div className="flex max-h-[420px] flex-col gap-3 overflow-y-auto pr-1">
            {items.map((item) => {
              const isLinking = linkingId === item.id;
              const dateStr = item.createdAt ? new Date(item.createdAt).toLocaleString() : "Recently";
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-secondary bg-surface-secondary/40 p-3.5 transition hover:border-brand-primary sm:flex-row sm:items-center"
                >
                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-primary text-sm">
                        {item.businessName || item.clientName || "Unnamed Submission"}
                      </span>
                      {item.dealRefProvided && (
                        <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-tertiary">
                          Target Ref: {item.dealRefProvided}
                        </span>
                      )}
                      <span className="text-[10px] text-quaternary">{dateStr}</span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-secondary text-xs mt-0.5">
                      {item.clientName && (
                        <span><strong className="text-tertiary">Contact:</strong> {item.clientName}</span>
                      )}
                      {item.phone && (
                        <span><strong className="text-tertiary">Phone:</strong> {item.phone}</span>
                      )}
                      {item.email && (
                        <span><strong className="text-tertiary">Email:</strong> {item.email}</span>
                      )}
                      {(item.city || item.state) && (
                        <span><strong className="text-tertiary">Location:</strong> {[item.city, item.state].filter(Boolean).join(", ")}</span>
                      )}
                      {item.gstNumber && (
                        <span><strong className="text-tertiary">GSTIN:</strong> {item.gstNumber}</span>
                      )}
                    </div>

                    {item.address && (
                      <p className="text-[11px] text-tertiary truncate mt-0.5">
                        {item.address}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center shrink-0">
                    <Button
                      color="primary"
                      isDisabled={isLinking}
                      onClick={() => handleLink(item)}
                    >
                      {isLinking ? "Connecting…" : "Connect to Deal"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

