/* =============================================================================
   Interior bazzar — Admin · view registry
   -----------------------------------------------------------------------------
   The prototype's `Views[route]` lookup, as a React map. The shell renders
   whatever is registered here for the current route; a registered MODULES entry
   with no view here is "coming soon", an unregistered route is a 404, and a
   route the signed-in member cannot see is refused.

   EVERY VIEW IS LAZY. The registry is the single place that knows every route,
   so it is the single place code-splitting happens: a module's code arrives
   when its route is first opened, and the entry chunk carries the shell, the
   library and nothing else. A module that fails to load renders the panel's
   error state, not a blank page.

   Adding a surface is one line here plus one row in shell/modules.ts. There is
   no third place.
   ========================================================================== */
import { lazy, Suspense } from "react";
import type { ComponentType } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Button, EmptyState, Notice, PageHeader, PaneLoading, ReasonModal } from "../ui";
import AdminOpsService, { call } from "../../api/modules/adminOps";
import { useShell } from "../shell/ShellContext";
import { getItems, homeRoute, HOME_ROUTE } from "../shell/modules";
import type { ModuleItem } from "../shell/modules";
import { can, useNav } from "../shell/AdminShell";
import { getSession } from "../auth/session";

const Overview = lazy(() => import("./Overview"));
const Audit = lazy(() => import("./Audit"));
const Plans = lazy(() => import("./Plans"));
const Team = lazy(() => import("./Team"));
const Roles = lazy(() => import("./Roles"));
const Deals = lazy(() => import("./Deals"));
const Quotations = lazy(() => import("./Quotations"));
const Invoices = lazy(() => import("./Invoices"));
const OnboardingForms = lazy(() => import("./OnboardingForms"));
const BusinessEnquiries = lazy(() => import("./BusinessEnquiries"));
const Users = lazy(() => import("./Users"));
const Finance = lazy(() => import("./Finance"));
const Resources = lazy(() => import("./Resources"));
const Agreements = lazy(() => import("./Agreements"));
const Attendance = lazy(() => import("./Team/Attendance"));
const Work = lazy(() => import("./Team/Work"));
const TeamReports = lazy(() => import("./Team/Reports"));
const Cms = lazy(() => import("./Cms"));

/** route key → the component that owns that workspace. */
export const VIEWS: Record<string, ComponentType> = {
  /* The landing page. Frontend-only by nature — it reads the other modules'
     stores and API hooks and owns no records. */
  overview: Overview,
  audit: Audit,
  plans: Plans,
  team: Team,
  roles: Roles,
  deals: Deals,
  quotations: Quotations,
  invoices: Invoices,
  "onboarding-forms": OnboardingForms,
  "business-enquiries": BusinessEnquiries,
  users: Users,
  finance: Finance,
  "finance-installments": Finance,
  /* The same component five times over, on purpose: Finance is ONE module
     reading ONE store, and the five keys exist so the sidebar can name what
     is inside it and the server can grant the sections separately. */
  "finance-salaries": Finance,
  "finance-transactions": Finance,
  "finance-refunds": Finance,
  "finance-analytics": Finance,
  attendance: Attendance,
  work: Work,
  reports: TeamReports,
  resources: Resources,
  agreements: Agreements,
  /* The CMS: one key, every content resource under #/content/<resource>. */
  content: Cms,
};

export function ViewHost() {
  const location = useLocation();
  const route = (location.pathname.split("/").filter(Boolean)[0] || HOME_ROUTE).toLowerCase();
  const item = getItems()[route];

  if (!item) return <NotFound route={route} />;
  /* Your own record (#/team/<your id>) is always yours to open — "My account" in the profile menu. */
  const own = route === "team" && location.pathname.split("/").filter(Boolean)[1] === String(getSession()?.user?.id ?? "");
  if (!own && !can(item.key)) {
    /* THE HOME PAGE FORWARDS instead of refusing: a session without the
       Overview grant that lands on it (a bookmark, a typed URL, `?next=`
       after sign-in) goes to its own first page. Every other module still
       says it is not in your access. `home` is null only for a session with
       nothing allowed at all, which then gets the refusal rather than a loop. */
    const home = item.key === HOME_ROUTE ? homeRoute() : null;
    return home ? <Navigate to={"/" + home} replace /> : <Denied item={item} />;
  }

  const View = VIEWS[route];
  if (!View) return <ComingSoon item={item} />;
  /* KEYED ON THE ROUTE ONLY, never on the record id: a record change is a
     change of what a module is SHOWING, not a change of module. */
  return (
    <Suspense fallback={<PaneLoading />}>
      <View key={route} />
    </Suspense>
  );
}

function NotFound({ route }: { route: string }) {
  const { go } = useNav();
  return (
    <div className="mx-auto max-w-lg py-10">
      <EmptyState
        icon="search"
        title="Nothing at this address"
        body={
          <>
            There is no module at <span className="font-mono">/{route}</span>. It may have been renamed, or the link is stale.
          </>
        }
        action={
          <Button color="primary" data-go={"#/" + (homeRoute() || HOME_ROUTE)} onClick={() => go("#/" + (homeRoute() || HOME_ROUTE))}>
            Back to Overview
          </Button>
        }
      />
    </div>
  );
}

/* A module the signed-in member HOLDS, that this panel has no surface for. */
function ComingSoon({ item }: { item: ModuleItem }) {
  return (
    <div>
      <PageHeader title={item.label} meta="Nothing to show here yet." />
      <Notice tone="warn">
        <b>{item.label} is in your access, but this panel has no surface for it yet.</b> Every screen here reads live records from the server, and there is no{" "}
        {item.label.toLowerCase()} API to read. This screen comes back once the data behind it is real.
      </Notice>
    </div>
  );
}

function Denied({ item }: { item: ModuleItem }) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <EmptyState
        icon="shield"
        title="You do not have access to this module"
        body={
          <>
            {item.label} is not in your effective access for this session. Access is granted by role, not requested per page — send a request below and an
            Admin will review it under Team → Access requests.
          </>
        }
        action={<RequestAccess item={item} />}
      />
    </div>
  );
}

/* ASKING FROM WHERE YOU WERE REFUSED. The request is for the module's `view`,
   the gate every other verb sits behind, and it lands in Members → Access
   requests for someone holding team.requests to approve into a role. A refusal
   (already asked, already held, unknown module) stays in the dialog. */
function RequestAccess({ item }: { item: ModuleItem }) {
  const { modal, closeLayer, toast } = useShell();
  return (
    <Button
      color="primary"
      ico="unlock"
      data-act="request-access"
      onClick={() =>
        modal(
          <ReasonModal
            heading={"Request access to " + item.label}
            sub="An Admin reviews it and adds you to a role that holds it."
            label="Why do you need it?"
            confirmLabel="Send request"
            onClose={closeLayer}
            run={async (reason) => {
              await call(AdminOpsService.createAccessRequest({ module: item.key, action: "view", reason }));
              closeLayer();
              toast("Request sent. An Admin will review it.");
            }}
          />,
        )
      }
    >
      Request access
    </Button>
  );
}
