/* =============================================================================
   ONBOARDING FORMS — RBAC-gated admin view over `CustomerIntakeSubmission`.
   Shows every response from `/f/<token>` (and legacy Google Form submissions).
   Extra friction is enforced intentionally on writes:
     · Add / Update: hold the Save/Edit button for 4 seconds.
     · Delete:       type DELETE, then hold the Delete button for 5 seconds.
   ============================================================================= */
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import type { OnboardingFormRow } from "../../../api/modules/adminOps";
import {
  Alert, Button, Card, EmptyState, FormField, FormSection, Input,
  KvList, ModalShell, Notice, PageHeader, PaneLoading, Pill, Segmented,
  Table, Textarea, publicDocUrl,
} from "../../ui";
import { fmtDate } from "../../ui/format";
import { can, useNav, usePageChrome } from "../../shell/AdminShell";
import { useShell } from "../../shell/ShellContext";
import { errMessage } from "../../../api/apiService";
import { HoldButton } from "./HoldButton";

const FORM_FIELDS: { key: string; label: string; section: string; type?: "text" | "textarea"; hint?: string; req?: boolean }[] = [
  { key: "email", label: "Email", section: "Contact", req: true },
  { key: "businessName", label: "Business Name", section: "Business Information", req: true },
  { key: "dealsWith", label: "Deals with", section: "Business Information", hint: "Comma-separated: Residential, Commercial, Turnkey, Industry" },
  { key: "contactName", label: "Owner/Contact Person", section: "Business Information", req: true },
  { key: "phone", label: "Phone Number", section: "Business Information", req: true },
  { key: "address", label: "Business Address", section: "Business Information", type: "textarea" },
  { key: "since", label: "Established Since (Year)", section: "Business Information" },
  { key: "gst", label: "GST Number", section: "Business Information" },
  { key: "description", label: "Business Description", section: "Business Information", type: "textarea" },
  { key: "usp", label: "What Makes You Different", section: "Business Information", type: "textarea" },
  { key: "primaryLocations", label: "Primary Locations", section: "Service & Customer Details" },
  { key: "secondaryLocations", label: "Secondary Locations", section: "Service & Customer Details" },
  { key: "keywords", label: "Search Keywords", section: "Service & Customer Details", type: "textarea" },
  { key: "services", label: "Products/Services Offered", section: "Service & Customer Details", type: "textarea" },
  { key: "idealCustomers", label: "Ideal Customers", section: "Service & Customer Details", type: "textarea" },
  { key: "website", label: "Website", section: "Branding Assets" },
  { key: "instagram", label: "Instagram", section: "Branding Assets" },
  { key: "facebook", label: "Facebook", section: "Branding Assets" },
  { key: "otherSocials", label: "Other Social Links", section: "Branding Assets" },
  { key: "problemsFacing", label: "Describe your problem's are you facing ?", section: "Branding Assets", type: "textarea" },
];

const SECTIONS = ["Contact", "Business Information", "Service & Customer Details", "Branding Assets"];

function sourcePill(src: string) {
  if (src === "interior_bazzar_form") return <Pill xs dot tone="ok" text="IB Form" />;
  if (src === "google_form") return <Pill xs tone="info" text="Google Form" />;
  if (src === "admin_manual") return <Pill xs tone="neutral" text="Manual" />;
  return <Pill xs tone="neutral" text="Form" />;
}

export default function OnboardingFormsView() {
  usePageChrome({ crumbs: "Onboarding Forms" });
  const { go } = useNav();
  const { toast, modal, closeLayer } = useShell();

  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<OnboardingFormRow[]>([]);
  const [counts, setCounts] = useState({ all: 0, linked: 0, unassigned: 0 });

  const canCreate = can("onboarding-forms", "create");
  const canEdit = can("onboarding-forms", "edit");
  const canDelete = can("onboarding-forms", "delete");

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call(AdminOpsService.onboardingForms({ q: query, status, pageSize: 100 }));
      setItems(res.items || []);
      if (res.counts) setCounts(res.counts);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setLoading(false);
    }
  }, [query, status]);

  useEffect(() => { void load(); }, [load]);

  const openView = (row: OnboardingFormRow) => {
    modal(
      <ViewSubmissionModal
        row={row}
        canEdit={canEdit}
        canDelete={canDelete}
        onClose={closeLayer}
        onEdit={() => openEdit(row)}
        onDelete={() => openDelete(row)}
        onOpenDeal={(ref) => { closeLayer(); go(`#/deals/${ref}`); }}
        onCopyLink={(p) => {
          const url = publicDocUrl(p);
          navigator.clipboard?.writeText(url).then(() => toast("Onboarding form link copied.", "ok")).catch(() => window.open(url, "_blank"));
        }}
        onLinked={() => { closeLayer(); void load(); }}
      />,
      "wide",
    );
  };

  const openCreate = () => {
    modal(
      <FormSubmissionModal
        mode="create"
        onClose={closeLayer}
        onSaved={(msg) => { closeLayer(); toast(msg, "ok"); void load(); }}
      />,
      "wide",
    );
  };

  const openEdit = (row: OnboardingFormRow) => {
    modal(
      <FormSubmissionModal
        mode="edit"
        row={row}
        onClose={closeLayer}
        onSaved={(msg) => { closeLayer(); toast(msg, "ok"); void load(); }}
      />,
      "wide",
    );
  };

  const openDelete = (row: OnboardingFormRow) => {
    modal(
      <DeleteSubmissionModal
        row={row}
        onClose={closeLayer}
        onDeleted={(msg) => { closeLayer(); toast(msg, "ok"); void load(); }}
      />,
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        eyebrow="Sales · Customer Intake"
        title="Onboarding Forms"
        meta={`${counts.all} submissions · ${counts.linked} linked to deals · ${counts.unassigned} unassigned`}
        actions={
          canCreate ? (
            <Button color="primary" ico="plus" onClick={openCreate}>
              Add submission
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card tight>
          <div className="p-3.5">
            <div className="text-xs font-medium text-tertiary uppercase">Total submissions</div>
            <div className="mt-1 font-mono text-xl font-semibold text-primary tnum">{counts.all}</div>
          </div>
        </Card>
        <Card tight>
          <div className="p-3.5">
            <div className="text-xs font-medium text-tertiary uppercase">Linked to deals</div>
            <div className="mt-1 font-mono text-xl font-semibold text-success-primary tnum">{counts.linked}</div>
          </div>
        </Card>
        <Card tight>
          <div className="p-3.5">
            <div className="text-xs font-medium text-tertiary uppercase">Unassigned</div>
            <div className="mt-1 font-mono text-xl font-semibold text-warning-primary tnum">{counts.unassigned}</div>
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Status"
          value={status}
          onPick={setStatus}
          options={[
            { v: "all", l: `All (${counts.all})` },
            { v: "linked", l: `Linked (${counts.linked})` },
            { v: "unassigned", l: `Unassigned (${counts.unassigned})` },
          ]}
        />
        <div className="w-full sm:w-80">
          <Input
            value={search}
            onChange={setSearch}
            ph="Search business, owner, phone, email, deal…"
          />
        </div>
      </div>

      {error ? <Alert tone="bad" title="Could not load submissions">{error}</Alert> : null}

      {loading ? (
        <PaneLoading label="Loading onboarding form submissions…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="No onboarding form submissions"
          body={query ? `No submissions matching "${query}".` : "Share a deal's onboarding form link to collect responses here."}
          action={canCreate ? <Button color="primary" onClick={openCreate}>Add submission</Button> : undefined}
        />
      ) : (
        <Table
          cols={[
            { label: "Business / Contact" },
            { label: "Email / Phone" },
            { label: "Locations" },
            { label: "Deal" },
            { label: "Source" },
            { label: "Submitted" },
            { label: "Actions", cls: "n" },
          ]}
          rows={items.map((r) => (
            <tr key={r.id}>
              <td className="cell-1">
                <button
                  type="button"
                  onClick={() => openView(r)}
                  className="text-left font-semibold text-primary hover:underline"
                >
                  {r.businessName || r.clientName || `Submission #${r.id}`}
                </button>
                {r.businessName && r.clientName ? <div className="cell-2">{r.clientName}</div> : null}
              </td>
              <td>
                <div className="text-sm text-primary">{r.email || "—"}</div>
                <div className="cell-2 font-mono tnum">{r.phone || "—"}</div>
              </td>
              <td>
                <div className="text-sm text-secondary">{r.fields?.primaryLocations || r.city || "—"}</div>
                {r.gstNumber ? <div className="cell-2 font-mono tnum">GST {r.gstNumber}</div> : null}
              </td>
              <td className="whitespace-nowrap">
                {r.dealRef ? (
                  <button
                    type="button"
                    onClick={() => go(`#/deals/${r.dealRef}`)}
                    className="font-mono text-xs font-medium text-brand-secondary hover:underline"
                  >
                    {r.dealRef}
                  </button>
                ) : (
                  <Pill xs tone="warn" text="Unassigned" />
                )}
              </td>
              <td className="whitespace-nowrap">{sourcePill(r.source)}</td>
              <td className="whitespace-nowrap text-xs text-tertiary tnum">{r.createdAt ? fmtDate(r.createdAt) : "—"}</td>
              <td className="n whitespace-nowrap">
                <div className="inline-flex items-center gap-1.5">
                  <Button color="secondary" size="xs" onClick={() => openView(r)}>View</Button>
                  {canEdit ? <Button color="secondary" size="xs" onClick={() => openEdit(r)}>Edit</Button> : null}
                  {canDelete ? <Button color="secondary-destructive" size="xs" onClick={() => openDelete(r)}>Delete</Button> : null}
                </div>
              </td>
            </tr>
          ))}
        />
      )}
    </div>
  );
}

function ViewSubmissionModal({
  row, canEdit, canDelete, onClose, onEdit, onDelete, onOpenDeal, onCopyLink, onLinked,
}: {
  row: OnboardingFormRow;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenDeal: (ref: string) => void;
  onCopyLink: (path: string) => void;
  onLinked: () => void;
}) {
  const { toast } = useShell();
  const [linkRef, setLinkRef] = useState(row.dealRefProvided || "");
  const [linking, setLinking] = useState(false);

  const linkToDeal = async () => {
    if (!linkRef.trim()) return;
    setLinking(true);
    try {
      await call(AdminOpsService.linkOnboardingForm(row.id, linkRef.trim()));
      toast(`Linked submission #${row.id} to ${linkRef.trim()}.`, "ok");
      onLinked();
    } catch (e) {
      toast(errMessage(e), "bad");
    } finally {
      setLinking(false);
    }
  };

  return (
    <ModalShell
      ico="inbox"
      tone="brand"
      title={row.businessName || row.clientName || `Submission #${row.id}`}
      sub={<>Form #{row.id} · {row.dealRef ? `Deal ${row.dealRef}` : "Unassigned"} · {row.createdAt ? fmtDate(row.createdAt) : ""}</>}
      onClose={onClose}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {row.intakeFormPath ? (
            <Button color="secondary" ico="copy" onClick={() => onCopyLink(row.intakeFormPath!)}>
              Copy form link
            </Button>
          ) : null}
          {row.dealRef ? (
            <Button color="secondary" onClick={() => onOpenDeal(row.dealRef!)}>
              Open {row.dealRef}
            </Button>
          ) : null}
          {canEdit ? <Button color="secondary" onClick={onEdit}>Edit</Button> : null}
          {canDelete ? <Button color="secondary-destructive" onClick={onDelete}>Delete</Button> : null}
          <Button color="primary" onClick={onClose}>Close</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {!row.dealRef && canEdit ? (
          <Card tight>
            <div className="flex flex-wrap items-end gap-2 p-3">
              <div className="min-w-[180px] flex-1">
                <FormField label="Link to Deal ref">
                  <Input value={linkRef} onChange={setLinkRef} ph="e.g. DL-2593" />
                </FormField>
              </div>
              <Button color="primary" isLoading={linking} isDisabled={!linkRef.trim()} onClick={() => void linkToDeal()}>
                Link to Deal
              </Button>
            </div>
          </Card>
        ) : null}

        {SECTIONS.map((sec) => {
          const pairs: [ReactNode, ReactNode][] = FORM_FIELDS
            .filter((f) => f.section === sec)
            .map((f) => [f.label, row.fields?.[f.key] || "—"]);
          return (
            <FormSection key={sec} title={sec}>
              <KvList pairs={pairs} />
            </FormSection>
          );
        })}

        <details className="group">
          <summary className="cursor-pointer text-xs font-medium text-tertiary hover:text-secondary">
            Raw JSON payload
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-secondary p-3 font-mono text-xs text-secondary">
            {row.rawPayload || "{}"}
          </pre>
        </details>
      </div>
    </ModalShell>
  );
}

function FormSubmissionModal({
  mode, row, onClose, onSaved,
}: {
  mode: "create" | "edit";
  row?: OnboardingFormRow;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const f of FORM_FIELDS) out[f.key] = row?.fields?.[f.key] || "";
    return out;
  });
  const [dealRef, setDealRef] = useState(row?.dealRef || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const setVal = (k: string, v: string) => setFields((prev) => ({ ...prev, [k]: v }));

  const submit = async () => {
    setErr(null);
    if (!fields.businessName?.trim() && !fields.contactName?.trim()) {
      setErr("Business Name or Owner/Contact Person is required.");
      return;
    }
    if (fields.email?.trim() && !fields.email.includes("@")) {
      setErr("Please enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "create") {
        await call(AdminOpsService.createOnboardingForm({ dealRef: dealRef.trim() || undefined, fields }));
        onSaved("Onboarding form submission added.");
      } else if (row) {
        await call(AdminOpsService.updateOnboardingForm(row.id, { fields }));
        onSaved(`Submission #${row.id} updated.`);
      }
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      ico="edit"
      tone="brand"
      title={mode === "create" ? "Add onboarding submission" : `Edit submission #${row?.id}`}
      sub={
        mode === "create"
          ? "Press and hold Save for 4 seconds to add this record."
          : "Press and hold Save edit for 4 seconds to update this record (syncs to linked deal)."
      }
      onClose={onClose}
      actions={
        <div className="flex items-center gap-2">
          <Button color="secondary" isDisabled={busy} onClick={onClose}>Cancel</Button>
          <HoldButton
            label={mode === "create" ? "Hold 4s to add" : "Hold 4s to save edit"}
            holdMs={4000}
            tone="brand"
            busy={busy}
            onComplete={() => void submit()}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <Notice tone="info">
          {mode === "create"
            ? "Safety check: hold the button below for 4 full seconds to create this submission."
            : "Safety check: hold the Save edit button for 4 full seconds to apply changes. Releasing early cancels."}
        </Notice>
        {err ? <Alert tone="bad">{err}</Alert> : null}

        {mode === "create" ? (
          <FormSection title="Deal link (optional)">
            <FormField label="Deal Reference">
              <Input value={dealRef} onChange={setDealRef} ph="Leave blank if unassigned, or enter e.g. DL-2593" />
            </FormField>
          </FormSection>
        ) : null}

        {SECTIONS.map((sec) => {
          const list = FORM_FIELDS.filter((f) => f.section === sec);
          return (
            <FormSection key={sec} title={sec}>
              <div className="flex flex-col gap-3">
                {list.map((f) => (
                  <FormField key={f.key} label={f.label} req={f.req} hint={f.hint}>
                    {f.type === "textarea" ? (
                      <Textarea
                        rows={2}
                        value={fields[f.key] || ""}
                        onChange={(v) => setVal(f.key, v)}
                      />
                    ) : (
                      <Input
                        value={fields[f.key] || ""}
                        onChange={(v) => setVal(f.key, v)}
                      />
                    )}
                  </FormField>
                ))}
              </div>
            </FormSection>
          );
        })}
      </div>
    </ModalShell>
  );
}

function DeleteSubmissionModal({
  row, onClose, onDeleted,
}: {
  row: OnboardingFormRow;
  onClose: () => void;
  onDeleted: (msg: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const unlocked = typed.trim().toUpperCase() === "DELETE";

  const doDelete = async () => {
    setErr(null);
    setBusy(true);
    try {
      await call(AdminOpsService.deleteOnboardingForm(row.id, typed.trim()));
      onDeleted(`Deleted submission #${row.id}.`);
    } catch (e) {
      setErr(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      ico="trash"
      tone="error"
      title={`Delete submission #${row.id}`}
      sub={row.businessName || row.clientName || "Onboarding form submission"}
      onClose={onClose}
      actions={
        <div className="flex items-center gap-2">
          <Button color="secondary" isDisabled={busy} onClick={onClose}>Cancel</Button>
          <HoldButton
            label="Hold 5s to delete"
            holdMs={5000}
            tone="danger"
            disabled={!unlocked}
            busy={busy}
            onComplete={() => void doDelete()}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Notice tone="bad">
          This permanently deletes this record from Onboarding Forms.
          {row.dealRef ? ` Note: ${row.dealRef}'s stored historical snapshot stays on the deal timeline.` : ""}
        </Notice>
        {err ? <Alert tone="bad">{err}</Alert> : null}
        <FormField label="Type DELETE to unlock the delete button" req>
          <Input
            value={typed}
            onChange={setTyped}
            ph="DELETE"
            autoFocus
          />
        </FormField>
        <p className="text-xs text-tertiary">
          {unlocked
            ? "Unlocked. Now press and hold the Delete button for 5 full seconds. Releasing early cancels."
            : "Type DELETE (exact word) above, then hold the Delete button for 5 seconds."}
        </p>
      </div>
    </ModalShell>
  );
}
