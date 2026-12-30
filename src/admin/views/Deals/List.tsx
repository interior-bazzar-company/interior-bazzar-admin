/* =============================================================================
   Deals — THE LIST WORKSPACE. Two faces over one fetch: the table (the densest
   read of the pipeline) and the pipeline board (the same deals, arranged by
   where they are stuck).

   The page reads top to bottom the way every list page in the panel does:
   PageHeader → FilterBar → StatStrip → the data → Pagination. The stat cells
   are the filters, so the number that tells you where the pipeline is stuck is
   also the thing you press to go and look at it.
   ============================================================================= */
import { useMemo, useState } from "react";
import {
  Alert, Button, EmptyState, FilterBar, FilterChips, ListSkeleton, ListTable,
  MoreMenu, PageHeader, Pagination, Pill, Rail, SearchField, Segmented, Select, qs
} from "../../ui";
import { go } from "../../ui/nav";
import { can } from "../../shell/AdminShell";
import {
  ALL_STAGES, D, STAGE, daysFrom, dealHash, dealScope, widerThanOwn, hasFilters, head, inr,
  localSort, merge, omit, place, useDealCounts, useFilters
} from "./useDeals";
import type { Counts, DealsApiState, Params } from "./useDeals";
import { legacyPriorityInt, legacyStageInt } from "./adapter";
import { ChainDots, DealCard, MoneyCell, NextCell, OwnerCell, StageChip, StageColumn, TagChips, railTone, railWhy } from "./bits";
import { useActs } from "./Modals";

/** The table shows 50 rows at a time. The fetch is one page of 500 (see
 *  useDealsApi) — this is the reading window over it, and it lives in the URL
 *  like every other thing that changes what you are looking at. */
const PAGE_SIZE = 50;

/* ========================================================== THE STRIP ======
   One row of cells of equal build, ruled off from each other, on one baseline.
   Total first, then the funnel one stage per cell, then the two money
   read-outs.

   Every count is also the filter for itself — pressing Followup IS the stage
   filter, and Total is how you clear it. That is why the stage split lives
   here rather than only in the Stage dropdown.

   Money is deliberately not pressable. A cell that highlights on hover and
   does nothing on click is worse than one that never invited the press, so the
   two read-outs render as plain cells and are visibly quieter. */
export function AttnStrip({ p, m }: { p: Params; m: Counts }) {
  const openCount = Math.max(0, (m.total || 0) - (m.byStage[STAGE.WON] || 0) - (m.byStage[STAGE.LOST] || 0));
  const wonCount = m.byStage[STAGE.WON] || 0;
  const lostCount = m.byStage[STAGE.LOST] || 0;
  const instCount = m.byStage[STAGE.INSTALLMENT] || 0;
  const pipe = p.pipe || (p.stage ? "custom" : "all");

  const cell = (k: string, v: string | number, opts?: { to?: string; on?: boolean; tone?: string; title?: string }) => {
    const cls = "flex min-w-0 flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-left outline-focus-ring transition duration-100 " +
      (opts?.to ? "cursor-pointer hover:bg-primary_hover focus-visible:outline-2 " : "") +
      (opts?.on ? "bg-brand-primary ring-1 ring-brand ring-inset" : "");
    const inner = (
      <>
        <span className="label-mono whitespace-nowrap">{k}</span>
        <span className={"font-mono text-md font-semibold tnum " + (opts?.tone || "text-primary")}>{v}</span>
      </>
    );
    return opts?.to
      ? <button key={k} type="button" title={opts.title} aria-pressed={opts.on} className={cls} onClick={() => go(opts.to!)}>{inner}</button>
      : <div key={k} title={opts?.title} className={cls}>{inner}</div>;
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-stretch gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-xl bg-primary px-3 py-2 ring-1 ring-secondary">
          {cell("Total", m.total, {
            to: "#/deals" + qs(omit(p, ["stage", "stalled", "next", "priority", "page", "pipe"])),
            on: !p.stage && !p.stalled && !p.next && !p.priority && (!p.pipe || p.pipe === "all"),
          })}
          {cell("Open", openCount, {
            to: "#/deals" + qs(merge(omit(p, ["stage", "page"]), { pipe: "open" })),
            on: pipe === "open",
          })}
          {cell("Installment", instCount, {
            to: "#/deals" + qs(merge(omit(p, ["page"]), { stage: String(p.stage) === String(STAGE.INSTALLMENT) ? "" : STAGE.INSTALLMENT })),
            on: String(p.stage) === String(STAGE.INSTALLMENT),
          })}
          {cell("Stalled", m.stalled || 0, {
            to: "#/deals" + qs(merge(omit(p, ["page"]), { stalled: p.stalled === "1" ? "" : "1" })),
            on: p.stalled === "1",
            tone: m.stalled ? "text-error-primary" : "text-primary",
          })}
          {cell("Won", wonCount, {
            to: "#/deals" + qs(merge(omit(p, ["stage", "page"]), { pipe: "won" })),
            on: pipe === "won",
            tone: "text-success-primary",
          })}
          {cell("Lost", lostCount, {
            to: "#/deals" + qs(merge(omit(p, ["stage", "page"]), { pipe: "lost" })),
            on: pipe === "lost",
            tone: "text-tertiary",
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-primary px-3 py-2 ring-1 ring-secondary">
          {cell("Outstanding", inr(m.outstanding, { compact: true }), {
            tone: "text-warning-primary",
            title: "Unpaid balance on active Installment and Won deals in this pipeline",
          })}
          {cell("Collected", inr(m.collected, { compact: true }), {
            tone: "text-success-primary",
            title: "Net payments recorded on deal invoices in this pipeline",
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          sm
          label="Deal scope"
          value={pipe === "custom" ? "" : pipe}
          onPick={(v) => go("#/deals" + qs(merge(omit(p, ["stage", "page"]), { pipe: v || "all" })))}
          options={[
            { v: "all", l: "All deals" },
            { v: "open", l: "Open pipeline" },
            { v: "won", l: "Won" },
            { v: "lost", l: "Lost" },
          ]}
        />
        <span className="text-xs text-tertiary">
          Chain: <b className="font-mono text-secondary">Q</b> Quote · <b className="font-mono text-secondary">I</b> Invoice · <b className="font-mono text-secondary">₹</b> Paid
        </span>
      </div>
    </div>
  );
}

/* ======================================================= THE TOPBAR ========
   Compact pipeline summary chip for Chat view (replaces the cramped 7-counter
   row). Clicking opens a concise stage breakdown where each stage filters. */
export function TbStats({ p }: { p: Params }) {
  const m = useDealCounts();
  const [open, setOpen] = useState(false);
  const openCount = Math.max(0, (m.total || 0) - (m.byStage[STAGE.WON] || 0) - (m.byStage[STAGE.LOST] || 0));
  const wonCount = m.byStage[STAGE.WON] || 0;

  return (
    <span className="relative hidden min-w-0 items-center gap-2 xl:flex" role="group" aria-label="Pipeline summary">
      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border-secondary" />
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary ring-1 ring-secondary outline-focus-ring transition duration-100 hover:ring-primary focus-visible:outline-2"
      >
        <span>Pipeline</span>
        <strong className="font-mono text-primary tnum">{openCount} open</strong>
        <span className="text-quaternary">·</span>
        <strong className="font-mono text-success-primary tnum">{wonCount} won</strong>
        {m.stalled ? (
          <>
            <span className="text-quaternary">·</span>
            <span className="inline-flex items-center gap-1 text-error-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-error-solid" />
              <strong className="font-mono tnum">{m.stalled}</strong> stalled
            </span>
          </>
        ) : null}
        <span aria-hidden="true" className="text-quaternary">▾</span>
      </button>
      <span
        className="hidden shrink-0 items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-xs ring-1 ring-secondary 2xl:inline-flex"
        title="Net payments recorded on deal invoices"
      >
        <span className="text-tertiary">Collected</span>
        <strong className="font-mono text-success-primary tnum">{inr(m.collected, { compact: true })}</strong>
      </span>
      {open ? (
        <div
          className="absolute top-full left-4 z-50 mt-2 w-72 rounded-xl bg-primary p-3 shadow-lg ring-1 ring-secondary"
          role="dialog"
          aria-label="Stage breakdown"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="label-mono">Stage breakdown</span>
            <button type="button" className="cursor-pointer text-xs text-tertiary hover:text-primary" onClick={() => setOpen(false)}>Close</button>
          </div>
          <div className="flex flex-col gap-1">
            {ALL_STAGES.map((s) => {
              const on = String(p.stage) === String(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    go("#/deals" + qs(merge(omit(p, ["page"]), { stage: on ? "" : s })));
                  }}
                  className={"flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs outline-focus-ring transition hover:bg-primary_hover focus-visible:outline-2 " + (on ? "bg-brand-primary font-semibold text-brand-secondary" : "text-secondary")}
                >
                  <span>{D.STAGES[s].label}</span>
                  <span className="font-mono font-semibold text-primary tnum">{m.byStage[s] || 0}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                go("#/deals" + qs(merge(omit(p, ["page"]), { stalled: p.stalled === "1" ? "" : "1" })));
              }}
              className={"mt-1 flex cursor-pointer items-center justify-between rounded-lg border-t border-secondary px-2.5 pt-2 pb-1.5 text-xs outline-focus-ring hover:bg-primary_hover focus-visible:outline-2 " + (p.stalled === "1" ? "font-semibold text-error-primary" : "text-error-primary")}
            >
              <span>Stalled</span>
              <span className="font-mono font-semibold tnum">{m.stalled || 0}</span>
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-secondary pt-2 text-xs text-tertiary">
            <span>Outstanding</span>
            <strong className="font-mono text-warning-primary tnum">{inr(m.outstanding, { compact: true })}</strong>
          </div>
        </div>
      ) : null}
    </span>
  );
}

/* Stage/Priority Select options, sourced from the API's own vocabulary once it
   has loaded — so a stage or priority row added server-side shows up here with
   no code edit. Falls back to the local D.STAGES/D.PRIORITY vocabulary while
   the first fetch is still in flight. Values stay legacy ints either way — see
   the comment above apiStageKey() in useDeals.ts for why the URL param cannot
   just be the raw API key. */
function stageOptions(apiStages: { key: string; label: string; tone: string }[]) {
  return (apiStages.length
    ? apiStages.map((s) => ({ v: String(legacyStageInt(s)), l: s.label, dot: s.tone || "neutral" }))
    : ALL_STAGES.map((s) => ({ v: String(s), l: D.STAGES[s].label, dot: D.STAGES[s].tone || "neutral" })));
}
function priorityOptions(apiPriorities: { key: string; label: string }[]) {
  const dots: Record<string, string> = { "3": "bad", "2": "warn", "1": "neutral" };
  return (apiPriorities.length
    ? apiPriorities.map((pr) => ({ v: String(legacyPriorityInt(pr)), l: pr.label, dot: dots[String(legacyPriorityInt(pr))] }))
    : [{ v: "3", l: "Urgent", dot: "bad" }, { v: "2", l: "High", dot: "warn" }, { v: "1", l: "Normal", dot: "neutral" }]);
}

/* The panel's existing "no access" copy (registry.tsx's Denied, for the whole-
   module gate) — repeated here rather than imported, since that one is for a
   module you cannot see at all and this is a 403 arriving mid-session from a
   live fetch. Same words, so the two never read as different rules. */
function DealsDenied() {
  return (
    <EmptyState icon="shield" title="You do not have access to this module"
      body="Deals is not in your effective access for this session. Access is granted by role, not requested per page — ask an Admin to review your role under Team → Access requests." />
  );
}

/* ==========================================================================
   THE PAGE
   ====================================================================== */
export function DealsList({ id, p, api }: {
  id: string | null; p: Params; api: DealsApiState;
}) {
  const acts = useActs(p);
  /* Filters are applied WITHOUT the page number, so narrowing the list always
     lands you on its first page rather than on page 3 of something shorter. */
  const fp = useMemo(() => omit(p, ["page"]), [p]);
  const { onFilter, onSearch, onUnfilter } = useFilters(fp, id);
  const view = p.view === "board" ? "board" : "table";
  const canCreate = can("deals", "create");
  const [moreOpen, setMoreOpen] = useState(false);
  const moreCount = (p.priority ? 1 : 0) + (p.tag ? 1 : 0) + (p.sort ? 1 : 0);

  const pipe = p.pipe || (p.stage ? "custom" : "all");
  const scopedList = useMemo(() => {
    if (p.stage) return api.list;
    if (pipe === "open") return api.list.filter((r) => r.stage < STAGE.WON);
    if (pipe === "won") return api.list.filter((r) => r.stage === STAGE.WON);
    if (pipe === "lost") return api.list.filter((r) => r.stage === STAGE.LOST);
    return api.list;
  }, [api.list, pipe, p.stage]);

  /* `value` and the default order come back already sorted; stage age, close
     date and last activity are ordered here, over the page that arrived. */
  const rows = localSort(scopedList, p.sort);
  const page = Math.max(1, parseInt(p.page || "1", 10) || 1);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = view === "board" ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const tagsHash = "#/deals" + qs(merge(fp, { view: "tags" }));
  const pageHash = (n: number) => "#/deals" + qs(merge(p, { page: n <= 1 ? "" : n }));

  if (api.loading && !api.list.length) return <ListSkeleton />;
  if (api.forbidden) return <DealsDenied />;

  /* Everything head-only lives behind one menu rather than a row of icons the
     rest of the team can see and not press. Export stays offered to everybody
     — the server answers it, and its refusal is the honest one. */
  const menu = [
    { icon: "download", label: "Export CSV", act: () => acts.exportCsv(rows), title: "The rows currently filtered" },
    /* THE HANDOVER, on the same set Export takes. A manager moving a leaver's
       pipeline filters Owner to them and reassigns what comes back — one
       operation, which is what this menu was missing while offering an export
       and a cron job. Same grant as the single-deal Reassign. */
    ...(head() && rows.length
      ? [{ icon: "recon", label: "Reassign these deals…", act: () => acts.bulkReassign(rows),
           title: "Hand the " + rows.length + " rows currently filtered to one owner" }]
      : []),
    ...(head()
      ? [{ icon: "clock", label: "Run the stall sweep now", act: () => acts.stallJob(), title: "The same sweep cron runs nightly" }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Deals"
        meta={
          <>
            <span className="tnum">{api.counts.total} in the pipeline</span>
            {api.counts.stalled ? (
              <button
                type="button"
                className="cursor-pointer font-medium text-error-primary hover:underline tnum"
                onClick={() => go("#/deals" + qs(merge(omit(p, ["page"]), { stalled: p.stalled === "1" ? "" : "1" })))}
              >
                {api.counts.stalled} stalled
              </button>
            ) : null}
            {rows.length !== api.counts.total ? <span className="tnum">{rows.length} match these filters</span> : null}
            {/* SAY WHOSE PIPELINE THIS IS, and only when it is not everyone's.
                "your deals only" over a manager's team list is a lie that got
                the company pipeline reported as empty. */}
            {dealScope() === "all" ? null
              : <Pill xs tone="neutral" text={dealScope() === "team" ? "your team's deals" : "your deals only"} />}
          </>
        }
        actions={
          <>
            <MoreMenu label="Actions" items={menu} />
            {canCreate
              ? <Button color="primary" ico="plus" data-act="dl-create" onClick={() => acts.create()}>New deal</Button>
              : null}
          </>
        }
      />

      <FilterBar
        search={<SearchField ph="Search name, business, email, phone, city or deal ref…" val={p.q} onFilter={onSearch} />}
        filters={
          <>
            <Select name="stage" label="Stage" value={p.stage} onFilter={onFilter} options={stageOptions(api.stages)} />
            {widerThanOwn()
              ? <Select name="owner" label="Owner" value={p.owner} onFilter={onFilter} options={api.owners.map((o) => ({ v: String(o.id), l: o.name }))} />
              : null}
            <Button
              color={moreCount ? "primary" : "secondary"}
              size="sm"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((o) => !o)}
            >
              More filters{moreCount ? ` (${moreCount})` : ""} ▾
            </Button>
          </>
        }
        right={
          <Button color="secondary" ico="tag" data-act="dl-tags" onClick={() => go(tagsHash)}>Lists</Button>
        }
        chips={
          <FilterChips params={omit(p, ["view", "page", "pipe"])} onUnfilter={onUnfilter}
            values={{ owner: Object.fromEntries(api.owners.map((o) => [String(o.id), o.name])) }}
            labels={{ q: "Search", stage: "Stage", owner: "Owner", priority: "Priority",
              next: "Next action", stalled: "Stalled", sort: "Sort", tag: "List" }} />
        }
      />
      {moreOpen ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-primary px-3 py-2.5 ring-1 ring-secondary">
          <Select name="priority" label="Priority" value={p.priority} onFilter={onFilter} options={priorityOptions(api.priorities)} />
          <Select name="tag" label="List" value={p.tag} onFilter={onFilter} options={api.tags.map((t) => ({ v: t.slug, l: t.label, dot: t.tone || "neutral" }))} />
          <Select name="sort" label="Sort" value={p.sort} onFilter={onFilter} allLabel="Sort: newest first"
            options={[{ v: "age", l: "Stage age" }, { v: "close", l: "Expected close" },
              { v: "value", l: "Deal value" }, { v: "act", l: "Last activity" }]} />
          <Button color="link-gray" size="xs" className="ml-auto" onClick={() => setMoreOpen(false)}>Done</Button>
        </div>
      ) : null}

      <AttnStrip p={p} m={api.counts} />

      {api.error ? <Alert tone="bad" title="Could not load deals">{api.error} The list below is whatever was already in hand.</Alert> : null}

      {view === "board"
        ? <Board list={rows} sel={id} p={p} />
        : <>
            <DealsTable list={shown} sel={id} p={p} onCreate={() => acts.create()} onClearFilters={() => onUnfilter("*")} acts={acts} />
            {/* The count line is worth reading whenever there is anything to
                count; over an empty list it said "1–0 of 0 deals", which is a
                sentence about nothing sitting under a state that already
                explains itself. */}
            {rows.length
              ? <Pagination page={page} pages={pages} total={rows.length} unit="deals" pageSize={PAGE_SIZE}
                  shown={shown.length} alwaysCount onPage={(n) => go(pageHash(n))} />
              : null}
          </>}
    </div>
  );
}

/* ========================================================== THE TABLE ======
   The rail is the exception stripe: stalled, overdue, urgent. The primary cell
   is the person, the secondary line under it the business and the reference —
   most deals have both and it is how the office actually refers to them.
   ------------------------------------------------------------------------- */
function DealsTable({ list, sel, p, onCreate, onClearFilters, acts }: {
  list: any[]; sel: string | null; p: Params; onCreate: () => void; onClearFilters: () => void;
  acts: ReturnType<typeof useActs>;
}) {
  const filtered = hasFilters(p);
  const canCreate = can("deals", "create");
  /* A scoped session is only sent the deals its scope reaches, so "No deals
     yet" would be a claim about a pipeline this viewer cannot see. But "No
     deals assigned to you" is the opposite lie on a TEAM list — it says the
     list is about the reader when it is about the desk they run, which is how
     an empty team pipeline got reported as an empty company. Three scopes,
     three sentences, and only `all` gets the literal reading. */
  const scope = dealScope();
  const empty = {
    own: ["No deals assigned to you", "Deals you own or co-own appear here."],
    team: ["No deals on your team", "Deals owned by you or by anyone reporting to you appear here."],
    all: ["No deals yet", "Nothing in the pipeline yet."],
  }[scope];

  if (!list.length) return (
    <EmptyState icon="deal"
      title={filtered ? "No deals match these filters" : empty[0]}
      body={filtered
        ? "Nothing in the pipeline matches. Clear a filter to widen the search."
        : empty[1] + (canCreate ? " Create one for an inbound call, a walk-in or a referral." : "")}
      action={filtered
        ? <Button color="secondary" data-unfilter="*" onClick={onClearFilters}>Clear all filters</Button>
        : (canCreate ? <Button color="primary" ico="plus" data-act="dl-create" onClick={onCreate}>New deal</Button> : null)} />
  );

  return (
    /* FIXED LAYOUT, DELIBERATELY. In auto layout a cell's `truncate` is a lie:
       the column simply grows to the longest business name in the page, and the
       row-actions column walks off the right edge. Fixed layout makes the
       declared widths real, so every cell truncates inside its own column and
       the table stays the width the page has. */
    <ListTable min="60rem" cls="table-fixed" head={
      <tr>
        <th className="rail" />
        <th className="w-72">Deal</th>
        <th className="w-32">Stage</th>
        <th className="w-24">Chain</th>
        <th className="n w-36">Value / Collected</th>
        <th className="w-40">Owner</th>
        <th className="w-36">Next action</th>
        <th className="acts w-24"><span className="sr-only">Actions</span></th>
      </tr>
    }>
      {list.map((d: any) => {
        const to = dealHash(d.deal_id, p);
        return (
          <tr key={d.deal_id}
            className={"clickable" + (sel === d.deal_id ? " on" : "")}
            data-go={to} onClick={() => go(to)}>
            <Rail tone={railTone(d)} title={railWhy(d)} />
            <td className="cell-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <a
                  href={to}
                  className="truncate rounded text-primary outline-focus-ring hover:underline focus-visible:outline-2"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); go(to); }}
                >
                  {d.customer_name}
                </a>
                {d.is_stalled ? <Pill xs tone="bad" dot text="Stalled" /> : null}
                {d.tags && d.tags.length ? <TagChips max={2} tags={d.tags} /> : null}
              </div>
              <div className="cell-2 truncate">
                <span className="font-mono tnum">{d.deal_id}</span>
                {d.business_name ? " · " + d.business_name : ""}
                {" · " + place(d)}
                {d.interested_in ? " · " + d.interested_in : ""}
              </div>
            </td>
            <td>
              <StageChip stage={d.stage} />
              <div className="cell-2 tnum">{Math.abs(daysFrom(d.stage_since))}d in stage</div>
            </td>
            <td><ChainDots d={d} /></td>
            <td className="n">
              <MoneyCell d={d} />
              {d.revenue_collected ? (
                <div className="cell-2 font-mono text-success-primary tnum">Paid {inr(d.revenue_collected)}</div>
              ) : null}
            </td>
            <td><OwnerCell d={d} /></td>
            <td><NextCell d={d} /></td>
            <td className="acts">
              <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
                <RowMenu d={d} acts={acts} />
              </span>
            </td>
          </tr>
        );
      })}
    </ListTable>
  );
}

/* Every action a row can take without opening the record. Destructive last and
   apart — the shared menu draws the separator and the tone. */
function RowMenu({ d, acts }: { d: any; acts: ReturnType<typeof useActs> }) {
  const ref = d.deal_id;
  const items = [
    { icon: "eye", label: "Open deal", act: () => go("#/deals/" + encodeURIComponent(ref)) },
    { icon: "note", label: "Add remark", act: () => acts.remark(ref) },
    { icon: "route", label: "Change stage", act: () => acts.stage(ref, d.stage) },
    { icon: "rupee", label: d.deal_value ? "Change deal value" : "Set deal value", act: () => acts.value(ref) },
    { icon: "edit", label: "Edit deal", act: () => acts.edit(ref) },
    { icon: "tag", label: "Lists", act: () => acts.tags(ref) },
    ...(head() ? [{ icon: "recon", label: "Reassign", act: () => acts.reassign(ref) }] : []),
    ...(head() ? [{ icon: "x", label: "Close deal", act: () => acts.closeDeal(ref), tone: "bad" }] : []),
  ];
  return <MoreMenu small ico label={"Actions for " + (d.customer_name || ref)} items={items} />;
}

/* ======================================================= THE PIPELINE ======
   One column per stage, scrolling sideways. Won and Lost are columns like the
   rest — they are where the pipeline ends, and a board that hides its own
   outcomes cannot answer "what did this week actually produce".

   Drag is deliberately NOT wired: a board move must route through the same
   dialog as the drawer so the change is logged with an actor, and a silent
   drop is a stage change nobody can attribute later.
   ------------------------------------------------------------------------- */
function Board({ list, sel, p }: { list: any[]; sel: string | null; p: Params }) {
  if (!list.length) return (
    <EmptyState icon="columns" title={hasFilters(p) ? "No deals match these filters" : "Nothing on the board"}
      body={hasFilters(p) ? "Clear a filter to widen the search." : "Deals appear here the moment one exists."} />
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3 overflow-x-auto pb-2" role="list" aria-label="Deals by stage">
        {ALL_STAGES.map((st: number) => (
          <StageColumn key={st} stage={st} sel={sel} p={p} items={list.filter((d: any) => d.stage === st)} />
        ))}
      </div>
      <p className="text-xs text-tertiary">
        Stage changes open a logged confirmation dialog — click any card to move its stage.
      </p>
    </div>
  );
}

/* Re-exported so the pipeline card and the table row are provably the same
   drawing wherever they are read. */
export { DealCard, StageColumn };
export const SETTLED = [STAGE.WON, STAGE.LOST];
