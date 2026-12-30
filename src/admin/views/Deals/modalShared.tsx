import { Alert, Button, ModalShell, PaneLoading, Segmented } from "../../ui";
import { useDealApi } from "./useDeals";

export function useDeal(ref: string) {
  const { deal, loading } = useDealApi(ref);
  return { dl: deal, loading };
}

/** The two footer buttons every dialog here ends on, in the panel's order:
 *  cancel first, the commit last and primary. */
export function Commit({ onClose, onGo, busy, label, busyLabel, act, dealRef, ico, tone, blocked, why }: {
  onClose: () => void; onGo: () => void; busy?: boolean; label: string; busyLabel: string;
  act: string; dealRef?: string; ico?: string; tone?: "bad";
  /** Not yet answerable — the dialog is missing something it needs. Refusing
   *  the click beats accepting it and answering with a made-up "400". */
  blocked?: boolean; why?: string;
}) {
  return (
    <>
      <Button color="secondary" data-close="1" isDisabled={busy} onClick={onClose}>Cancel</Button>
      <Button color={tone === "bad" ? "primary-destructive" : "primary"} ico={ico} title={blocked ? why : undefined}
        data-act={act} data-ref={dealRef} isDisabled={busy || blocked} onClick={onGo}>
        {busy ? busyLabel : label}
      </Button>
    </>
  );
}

/* THE DEAL IS NOT THERE. useDealApi() reports both "no such deal" and "not in
   your scope" as `deal: null` — the API answers an out-of-scope read with
   not-found, so the dialog cannot tell them apart and does not pretend to.
   Every modal below used to `return null` for it, which left the shell's modal
   layer up over a completely blank dialog. That is reachable any time the list
   is a few seconds stale, which scoping made the ordinary case. */
export function Gone({ title, dealRef, onClose }: { title: string; dealRef: string; onClose: () => void }) {
  return (
    <ModalShell title={title} sub={dealRef} mono ico="alert" tone="warning" onClose={onClose}
      actions={<Button color="secondary" data-close="1" onClick={onClose}>Close</Button>}>
      <Alert tone="bad" title="This deal is no longer available.">
        It may have been deleted, or reassigned to somebody else since this list was loaded.
        Close this and reload the list.
      </Alert>
    </ModalShell>
  );
}

/** The waiting state of a dialog that opens over a ref it still has to fetch. */
export function Opening({ title, dealRef, onClose }: { title: string; dealRef: string; onClose: () => void }) {
  return (
    <ModalShell title={title} sub={dealRef} mono onClose={onClose}>
      <PaneLoading label={"Opening " + dealRef + "…"} />
    </ModalShell>
  );
}

/* ==========================================================================
   NEW DEAL
   ====================================================================== */
/* Identity first, then what they want, then how hard to chase — the order a
   person actually takes an inbound call in. Priority is a segmented control
   rather than a dropdown: three options are not worth a menu. */
export const PRIO_PICKS = [{ v: "1", l: "Normal" }, { v: "2", l: "High" }, { v: "3", l: "Urgent" }];

export function PrioRow({ id, value, onPick }: { id: string; value: string; onPick: (v: string) => void }) {
  return (
    <>
      <Segmented sm label="Priority" options={PRIO_PICKS} value={value} onPick={onPick} />
      {/* The segmented picker writes to a hidden input, so anything still
          reading plain values through val() keeps working. */}
      <input type="hidden" id={id} value={value} readOnly />
    </>
  );
}

