/* Deals — action table (`useActs`) and barrel re-exports for split modals. */
import type { ReactNode } from "react";
import { can } from "../../shell/AdminShell";
import { useShell } from "../../shell/ShellContext";
import AdminOpsService, { call } from "../../../api/modules/adminOps";
import {
  D, STAGE, apiPriorityKey, getPrefilledIntakeFormUrl, head,
  refusalOf, setChan, useDone, useRefuse, val, render
} from "./useDeals";
import type { Params } from "./useDeals";
import { TagsModal } from "./Tags";
import { CreateModal, EditModal } from "./DealFormModals";
import { BulkReassignModal, CloseModal, ReassignModal, RemarkModal, StageModal, StageRemarkModal, ValueModal } from "./DealLifecycleModals";
import { CreateBusinessModal } from "./CreateBusinessModal";
import { LinkIntakeModal, ResponseModal } from "./IntakeModals";

export { CreateBusinessModal, LinkIntakeModal };

export function useActs(p: Params) {
  const shell = useShell();
  const done = useDone(p);
  const refuse = useRefuse();

  const modal = (node: ReactNode, size?: string) => shell.modal(node, size);
  const close = () => shell.closeLayer();

  /* One place that turns a thrown API refusal into the module's toast, so no
     handler below has to remember the envelope. */
  const failed = (e: unknown) => refuse(refusalOf(e));

  const edit = (ref: string) => modal(<EditModal dealRef={ref} onClose={close} done={done} />, "lg");
  const stageRemark = (ref: string, to: number, from: number) => {
    if (to === from) return;                    // not a change; nothing to explain
    modal(<StageRemarkModal dealRef={ref} to={to} from={from} onClose={close} done={done} />);
  };
  const closeDeal = (ref: string) => modal(<CloseModal dealRef={ref} onClose={close} done={done} />);

  return {
    create() {
      if (!can("deals", "create"))
        return shell.toast("403 — you do not have deal-creation access.", "bad");
      modal(<CreateModal onClose={close} done={done} />, "lg");
    },
    edit,
    createBusiness(ref: string) {
      if (!can("deals", "create"))
        return shell.toast("403 — you do not have business-creation access.", "bad");
      modal(<CreateBusinessModal dealRef={ref} onClose={close} done={done} />, "lg");
    },
    linkIntake(ref: string) {
      if (!can("deals", "edit"))
        return shell.toast("403 — you do not have edit access.", "bad");
      modal(<LinkIntakeModal dealRef={ref} onClose={close} done={done} />, "wide");
    },
    copyFormLink(dl: any) {
      const url = getPrefilledIntakeFormUrl(dl);
      if (!url) {
        return shell.toast("Onboarding form link is unavailable for this deal.", "bad");
      }
      const bizName = dl?.business_name || dl?.customer_name || dl?.deal_id || "client";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
          shell.toast(`Onboarding form link copied for ${bizName}! Ready to share via WhatsApp/Email.`, "ok");
        }).catch(() => {
          window.open(url, "_blank");
        });
      } else {
        window.open(url, "_blank");
      }
    },
    /* Read-only, so no permission check and no `done` — it writes nothing and
       there is nothing for the list to re-fetch afterwards. Anyone who can
       already open the deal can read the form that created it. */
    response(ref: string) { modal(<ResponseModal dealRef={ref} onClose={close} />, "wide"); },

    /* ---------------------------------------------------------- remarks */
    remark(ref: string) { modal(<RemarkModal dealRef={ref} onClose={close} done={done} />); },
    /* Three clicks and one text field — the most repeated action in the
       module. Adding a remark also clears the stalled flag, server-side. */
    quick(ref: string) {
      const text = val("dlQuickRemark");
      call(AdminOpsService.dealRemark(ref, text))
        .then(() => { shell.toast("Remark added. Stalled flag cleared."); render(); })
        .catch(failed);
    },
    /* The chat composer. Returns a promise the composer awaits so it only
       clears the box on a write the server actually accepted. `channel`
       tags how the agent reached the customer (manual/whatsapp/email);
       reset to manual on success, same as the prototype's CHAN reset. */
    send(ref: string, text: string, channel?: string) {
      return call(AdminOpsService.dealRemark(ref, text, undefined, channel))
        .then(() => { setChan("manual"); render(); return true; })
        .catch((e: unknown) => { failed(e); return false; });
    },

    /* ----------------------------------------------------------- stages */
    stage(ref: string, from: number) {
      modal(<StageModal dealRef={ref} from={from} onClose={close}
        onPick={(to: number) => {
          // Won and Lost stay pickable here — every stage is a legal target
          // from every other — but committing either from this generic list
          // would skip the reason field Close deal exists to show. Land on the
          // one guarded flow, not two.
          close();
          if (to === STAGE.LOST || to === STAGE.WON) closeDeal(ref);
          else stageRemark(ref, to, from);
        }} />);
    },
    stageRemark,
    priority(ref: string, to: number) {
      call(AdminOpsService.updateDeal(ref, { priorityKey: apiPriorityKey(String(to)) }))
        .then(() => { shell.toast("Priority set to " + D.PRIORITY[to] + "."); render(); })
        .catch(failed);
    },
    clearNext(ref: string) {
      // null CLEARS it server-side; omitting the key would leave it alone.
      call(AdminOpsService.updateDeal(ref, { nextActionDate: null }))
        .then(() => { shell.toast("Next action cleared."); render(); })
        .catch(failed);
    },

    /* ------------------------------------------------------------ money */
    value(ref: string) { modal(<ValueModal dealRef={ref} onClose={close} done={done} />); },

    /* ---------------------------------------------------------- closing */
    closeDeal,

    /* --------------------------------------------------------- ownership */
    reassign(ref: string) { modal(<ReassignModal dealRef={ref} onClose={close} done={done} />); },
    /* THE HANDOVER. Operates on the rows currently FILTERED, which is the same
       set Export CSV takes — so the manager's move is: filter Owner to the
       person who left, then reassign what comes back. There is deliberately no
       per-row checkbox: the filter already expresses "this person's open
       deals" better than fourteen ticks do, and it is the control that was
       missing in the first place. */
    bulkReassign(rows: any[]) {
      modal(<BulkReassignModal rows={rows} onClose={close}
        onSaved={(msg: string) => { close(); shell.toast(msg); render(); }} />);
    },

    /* ------------------------------------------------------------- tags */
    tags(ref: string) {
      modal(<TagsModal dealRef={ref} onClose={close} onSaved={(msg: string) => {
        close(); shell.toast(msg); render();
      }} />);
    },
    untag(ref: string, slug: string) {
      call(AdminOpsService.dealTag(ref, slug, false))
        .then(() => { shell.toast("Removed from the list — " + ref + "."); render(); })
        .catch(failed);
    },

    /* ----------------------------------------------------------- export */
    /* What the list endpoint actually returns, and nothing more. The old
       version wrote collected/outstanding/quotation/invoice columns out of the
       local engine's seed money — a spreadsheet of figures with no source. */
    exportCsv(list: any[]) {
      if (!head()) return shell.toast("403 — Export is a Sales Head action.", "bad");
      const rows: (string | number)[][] = [["deal_ref", "customer", "business", "phone", "city",
        "stage", "priority", "owner", "deal_value_paise", "expected_close", "next_action", "tags"]];
      list.forEach((d: any) => {
        rows.push([d.deal_id, d.customer_name, d.business_name || "", d.phone, d.city,
          D.STAGES[d.stage].label, D.PRIORITY[d.priority], d.owner_id || "",
          d.deal_value == null ? "" : d.deal_value, d.expected_close_date || "",
          d.next_action ? d.next_action.date : "",
          (d.tags || []).map((t: any) => t.slug).join(" ")]);
      });
      const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
      const a = document.createElement("a");
      a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
      a.download = "deals.csv"; a.click();
      shell.toast("Exported " + (rows.length - 1) + " deals — the rows currently filtered. " +
        "Amounts are in paise, unrounded.");
    },

    /* ------------------------------------------------------- automation */
    stallJob() {
      call(AdminOpsService.dealStallSweep())
        .then((r) => {
          shell.toast("Stall sweep ran — " + r.flagged + " flagged, " + r.cleared +
            " cleared, " + r.scanned + " scanned.");
          render();
        })
        .catch(failed);
    },
  };
}

/* Loads the one deal a dialog is about. Every modal below opens over a ref,
   not over a row somebody passed in: the list row may be a page old, and a
   form that saves what it was showing rather than what is stored is how two
   people overwrite each other. */
