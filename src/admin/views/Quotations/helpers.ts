import type { PlanRow, QuotationRow } from "../../../api/modules/adminOps";
import { cap } from "../../ui";

export function partyLine(q: QuotationRow): string {
  const p = q.party;
  if (!p) return "—";
  return p.business ? p.name + " · " + p.business : p.name;
}

/** Every quotation carries exactly one plan-shaped line and any number of
 *  one-off addon lines — see QuotationsController._recalc. */
export function planItemOf(q: QuotationRow) {
  return q.items.find((i) => i.kind === "plan") || null;
}
export function addonsOf(q: QuotationRow) {
  return q.items.filter((i) => i.kind === "addon");
}

/* The letterhead, matching interior_deals_billing/pricing.py SELLER — the
   backend prints the real document from that dict, this is only the FROM strip
   the builder shows beside it. Kept to the fields the strip renders; anything
   the customer actually receives still comes from the server. */
export const SELLER = {
  brand: "Interior bazzar",
  tagline: "Unit of FEELSAFE TECHNOLOGY INDIA PRIVATE LIMITED",
  addr: "Plot no. 42, First Floor, Kh no. 27/14, Shiv Park, Kakrola, "
    + "New Delhi, South West Delhi 110078, Delhi",
  phone: "+91 89208 98168",
  email: "help@interiorbazzar.com",
  domain: "interiorbazzar.com",
  cin: "U62090DL2024PTC434514",
  udyam: "UDYAM-DL-10-0098290",
  gstin: "",            // registration in progress — the row prints CIN instead
  state: "Delhi",
};

/** The 36 states/UTs, same list `pricing.STATES` validates against. Place of
 *  supply drives the CGST/SGST ↔ IGST split, so it is a pick, not a text box. */
export const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Delhi", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Jammu and Kashmir", "Ladakh", "Chandigarh", "Puducherry", "Andaman and Nicobar Islands",
  "Dadra and Nagar Haveli and Daman and Diu", "Lakshadweep",
];

export const GST_RATES = [0, 5, 12, 18, 28];

export const LEAD_DISCLAIMER_TERM =
  "Leads, enquiries, or connections associated with any plan are subject to prevailing market demand and platform activity, and do not constitute a guarantee or binding promise of volume, conversion, or business outcome.";

const SHARED_TERMS_BODY = [
  "2. Subscription Activation: The subscription period commences upon service activation, ensuring the client receives the agreed subscription duration.",
  "3. Taxes: Applicable GST shall be reflected in the respective invoice.",
  "5. Scope of Services: The selected subscription includes the features and services outlined in the plan, governed by Interior bazzar's applicable Terms of Service.",
  "6. Service Objective: Interior bazzar aims to enhance business visibility, attract relevant customer enquiries and support business growth through digital marketing and sales automation.",
  "7. Performance & Outcomes: Actual business outcomes may vary depending on market conditions, customer preferences, geographical factors and other business-related variables. Specific enquiries, conversions, revenue or returns are not assured.",
  "8. Enquiry Qualification: The platform assists in identifying and qualifying potential customer opportunities. However, individual customer requirements, preferences and purchasing decisions may vary.",
  "9. Performance Estimates: Any figures, projections or examples shared during discussions are intended for illustrative and planning purposes only.",
  "10. Collaborative Approach: Effective results are supported by timely communication, consistent follow-ups, competitive offerings and active customer engagement from the client's business team.",
  "11. Service Dependencies: Certain features may rely on third-party platforms and service providers. Any related changes or disruptions will be managed within Interior bazzar's reasonable operational capacity.",
];

export const DEFAULT_QUOTATION_TERMS = [
  "1. Quotation Validity: This quotation is valid until the date mentioned above. Pricing and promotional offers may be updated thereafter.",
  SHARED_TERMS_BODY[0],
  SHARED_TERMS_BODY[1],
  "4. Payment Terms: Payments shall be made according to the mutually agreed commercial terms mentioned in the quotation.",
  ...SHARED_TERMS_BODY.slice(2),
  "12. Acceptance: Acceptance of this quotation or payment confirmation constitutes agreement to the selected plan, commercial terms and applicable Terms of Service.",
].join("\n");

export const DEFAULT_INVOICE_TERMS = [
  "1. Invoice & Payment Due: This tax invoice records the goods or services described above. Payment is due by the date mentioned above.",
  SHARED_TERMS_BODY[0],
  SHARED_TERMS_BODY[1],
  "4. Payment Terms: Payments shall be made according to the mutually agreed commercial terms mentioned on this invoice.",
  ...SHARED_TERMS_BODY.slice(2),
  "12. Acceptance: Payment confirmation constitutes agreement to the selected plan, commercial terms and applicable Terms of Service.",
].join("\n");

export const OPTIONAL_TERMS: { label: string; text: string }[] = [
  {
    label: "Non-refundable",
    text: "All amounts paid are non-refundable and non-transferable once the subscription or service is activated.",
  },
  {
    label: "No mid-term cancellation",
    text: "Subscriptions cannot be cancelled, paused, or downgraded mid-term; fees remain payable for the agreed duration.",
  },
  {
    label: "100% advance",
    text: "Services and subscription activation commence only after receipt of 100% advance payment.",
  },
  {
    label: "Late payment fee",
    text: "Overdue amounts may attract interest at 1.5% per month and temporary suspension of platform access until settled.",
  },
  {
    label: "Scope & add-ons",
    text: "Any deliverables, customisations, or services outside the line items listed above will be quoted and billed separately.",
  },
  {
    label: "Demo / trial offer",
    text: "This is a limited-period promotional/demo offering and does not guarantee renewal at the same rate or feature set.",
  },
];

const stripTermPrefix = (line: string) => line.replace(/^\s*(?:\d+[.)]|[-•·])\s*/, "").trim();

export function hasTermLine(terms: string, clause: string): boolean {
  const needle = clause.trim().toLowerCase();
  return terms.split("\n").some((ln) => stripTermPrefix(ln).toLowerCase() === needle);
}

/** Toggle a preset clause inside newline-separated numbered terms text. */
export function toggleTermLine(terms: string, clause: string): string {
  const lines = terms.split("\n").map((l) => l.trim()).filter(Boolean);
  const needle = clause.trim().toLowerCase();
  const idx = lines.findIndex((ln) => stripTermPrefix(ln).toLowerCase() === needle);
  if (idx >= 0) {
    lines.splice(idx, 1);
  } else {
    lines.push(clause.trim());
  }
  return lines.map((ln, i) => `${i + 1}. ${stripTermPrefix(ln)}`).join("\n");
}

/** How a catalogue plan is named ON the quotation: "Business · Signature".
 *  One function, so the picker, the header and the stored line all agree —
 *  the stored name is matched back against the catalogue by this exact
 *  string. */
export function planLabel(p: Pick<PlanRow, "planFamily" | "title">): string {
  return cap(p.planFamily || "business") + " · " + p.title;
}

/** What the picked tier INCLUDES, read back out of the catalogue by the name
 *  stored on the line — the same match `planLabel` defines, and the only join
 *  available: a quotation item carries the plan's name, never its features.
 *
 *  So this is a LIVE read, not a snapshot. A tier since renamed, or a line
 *  whose name was typed by hand, returns nothing and the document simply
 *  prints without the list rather than inventing one. Editing the plan sheet
 *  changes what an already-issued quotation displays here, which is the known
 *  cost of there being nowhere on the row to freeze it. */
export function featuresOf(plans: PlanRow[], name: string | null | undefined): string[] {
  if (!name) return [];
  const cat = plans.find((c) => planLabel(c) === name);
  if (!cat) return [];
  return (cat.features || [])
    .map((f) => (typeof f === "string" ? f : f && f.text) || "")
    .filter(Boolean);
}

/** base / discount / net for one line. `taxableAmountPaise` is what the server
 *  already computed the net to be (pricing.line_net), so the discount is read
 *  back off it rather than recomputed here — two implementations of the same
 *  subtraction is how the panel and the document start disagreeing. */
export function lineNet(it: { amountPaise: number; taxableAmountPaise: number }) {
  const base = it.amountPaise || 0;
  const net = it.taxableAmountPaise || 0;
  return { base, net, disc: Math.max(0, base - net) };
}

/* ---------------------------------------------------------- live pricing ---
   `lineNet` above reads a discount BACK off what the server stored. These two
   compute it FORWARD, from the numbers still sitting in the builder's inputs,
   so the rail can show what Save is about to write instead of what the last
   save wrote. They are a line-for-line port of
   interior_deals_billing/pricing.py -- `line_net` and `price` -- and must stay
   one: the server recomputes everything on save, and a rail that disagrees
   with the document is worse than a rail that lags.

   Units are the server's, not the form's: `pct` is a whole percent, `amt` is
   PAISE. Math.round matches pricing._round (half-away-from-zero) on the
   non-negative figures both sides deal in. */
export type LiveLine = { amountPaise: number; discountType: string; discountValue: number };
export type LineNet = { base: number; disc: number; net: number };

/** pricing.line_net -- disc clamped to [0, base]. */
export function lineNetOf(l: LiveLine): LineNet {
  const base = Math.max(0, Math.round(l.amountPaise || 0));
  const raw = l.discountType === "amt"
    ? Math.round(Number(l.discountValue) || 0)
    : Math.round(base * (Number(l.discountValue) || 0) / 100);
  const disc = Math.max(0, Math.min(raw, base));
  return { base, disc, net: base - disc };
}

export type LiveTotals = {
  nets: LineNet[]; subtotalPaise: number; discountAmountPaise: number; taxablePaise: number;
  cgstPaise: number; sgstPaise: number; igstPaise: number; taxAmountPaise: number;
  grandTotalPaise: number; gstRate: number; placeOfSupply: string; intra: boolean;
  taxApplicable: boolean;
};

/** pricing.recalc_quotation_items + pricing.price. Halves the GST TOTAL and
 *  derives the twin (cgst = round(gst/2), sgst = gst - cgst) rather than
 *  halving the rate -- same rounding order as the server, so CGST + SGST never
 *  misses the GST total by a paisa. */
export function liveTotals(input: {
  lines: LiveLine[]; gstRate: number; taxMode: string; placeOfSupply: string;
}): LiveTotals {
  const nets = input.lines.map(lineNetOf);
  const gross = nets.reduce((a, n) => a + n.base, 0);
  const disc = nets.reduce((a, n) => a + n.disc, 0);
  const taxable = Math.max(0, gross - disc);

  const taxApplicable = input.taxMode !== "not_applicable";
  const gstRate = taxApplicable ? Number(input.gstRate) || 0 : 0;
  const intra = input.placeOfSupply === SELLER.state;
  const gst = taxApplicable ? Math.round(taxable * gstRate / 100) : 0;
  const cgst = taxApplicable && intra ? Math.round(gst / 2) : 0;
  const sgst = taxApplicable && intra ? gst - cgst : 0;
  const igst = taxApplicable && !intra ? gst : 0;

  return {
    nets,
    subtotalPaise: gross,              // gross before discount, as pricing does it
    discountAmountPaise: disc,
    taxablePaise: taxable,
    cgstPaise: cgst, sgstPaise: sgst, igstPaise: igst,
    taxAmountPaise: cgst + sgst + igst,
    grandTotalPaise: taxable + cgst + sgst + igst,
    gstRate, placeOfSupply: input.placeOfSupply, intra, taxApplicable,
  };
}

/** The Discount box offers "%" or "₹", and the server reads an `amt` value as
 *  PAISE (pricing.line_net). So the rupees somebody types have to be scaled the
 *  same way the amount beside them is, or ₹5,000 off becomes ₹50 off and the
 *  payable looks like the undiscounted plan cost. One function, used by the
 *  request AND by the rail, so the two cannot drift. */
export function discountToServer(type: string, typed: string | number): number {
  const n = Number(typed) || 0;
  return type === "amt" ? Math.round(n * 100) : n;
}

/** The same trip back, for seeding the box from a stored row. Without it an
 *  existing ₹ discount reads as its own paise figure and is multiplied by a
 *  hundred again on the next save. */
export function discountFromServer(type: string, stored: number | null | undefined): number {
  const n = Number(stored) || 0;
  return type === "amt" ? n / 100 : n;
}

/** The installment amounts the server will write on accept
 *  (pricing.installment_schedule): the GST-inclusive grand total split evenly
 *  over `count`, each row rounded down to whole rupees, and the whole
 *  remainder on the LAST row so the parts foot exactly to the total. */
export function evenSchedule(totalPaise: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count || 1));
  const total = Math.floor(totalPaise || 0);
  let base = Math.floor(total / n);
  if (base - (base % 100) > 0) base -= base % 100;
  const rows = Array.from({ length: n }, () => base);
  rows[n - 1] += total - base * n;
  return rows;
}

export type Blocker = { code: string; text: string };

/** Why Issue would refuse, stated before you press it. These mirror the four
 *  guards in QuotationsController.Issue — the server re-checks every one, this
 *  only stops the page from inviting a click it knows will 422. */
export function blockersOf(q: QuotationRow): Blocker[] {
  const out: Blocker[] = [];
  const plan = planItemOf(q);
  const addons = addonsOf(q);
  if (!q.items.length || (plan && !plan.amountPaise && !addons.some((a) => a.amountPaise > 0)))
    out.push({ code: "quotation_empty", text: plan ? "The plan line needs an amount." : "Add at least one line item." });
  if (!q.party?.name?.trim()) out.push({ code: "missing_party", text: "Customer name is required." });
  if (!q.placeOfSupply) out.push({ code: "validation_failed", text: "A place of supply is required." });
  if (!q.validUntil) out.push({ code: "invalid_validity", text: "A validity date is required." });
  else if (daysUntil(q.validUntil) < 0)
    out.push({ code: "quotation_lapsed", text: "This quotation lapsed on " + String(q.validUntil).slice(0, 10) + ". Move its valid-until date forward before issuing." });
  if (q.grandTotalPaise <= 0) out.push({ code: "invalid_pricing", text: "The grand total must be greater than zero." });
  return out;
}

/** Whole days from today to a date-only ISO string. Local-time field parse,
 *  same reason fmtDate does it that way. */
export function daysUntil(iso: string | null | undefined): number {
  if (!iso) return 0;
  const p = String(iso).slice(0, 10).split("-");
  const then = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((then.getTime() - now.getTime()) / 86400000);
}

/** Issued and within 3 days of lapsing — the one attention state that earns a
 *  cell on the strip, same rule as the prototype expiringSoon(). */
export function expiringSoon(q: QuotationRow): boolean {
  if (q.status !== "issued") return false;
  const d = daysUntil(q.validUntil);
  return d >= 0 && d <= 3;
}

/** The strip's seven numbers, counted over the WHOLE page — never over the
 *  narrowed rows, or every cell but the one you picked reads 0. `awaiting` and
 *  `agreed` are sums of real per-quotation grand totals, nothing estimated.
 *  "Whole page" is now as much as the CALLER WAS GIVEN, though: the API hands a
 *  scoped session only the quotations on its own deals, so these are that
 *  viewer's totals rather than the company's. The strip labels the difference
 *  (index.tsx) — anything else rendering these has to do the same. */
export function summarize(all: QuotationRow[]) {
  const byStatus: Record<string, number> = {};
  let awaitingPaise = 0, agreedPaise = 0, expiring = 0;
  all.forEach((q) => {
    byStatus[q.status] = (byStatus[q.status] || 0) + 1;
    if (q.status === "issued") awaitingPaise += q.grandTotalPaise;
    if (q.status === "accepted") agreedPaise += q.grandTotalPaise;
    if (expiringSoon(q)) expiring += 1;
  });
  return { total: all.length, byStatus, expiring, awaitingPaise, agreedPaise };
}

/** Status / owner / free-text, applied in that order. Client-side because the
 *  strip above has to keep counting what you filtered out. */
export function filterQuotations(
  all: QuotationRow[], f: { status?: string; owner?: string; q?: string }
): QuotationRow[] {
  let r = all;
  if (f.status === "expiring") r = r.filter(expiringSoon);
  else if (f.status) r = r.filter((x) => x.status === f.status);
  if (f.owner) r = r.filter((x) => String(x.owner ? x.owner.id : "") === f.owner);
  if (f.q) {
    const s = f.q.toLowerCase();
    r = r.filter((x) => ((x.quotationNumber || "draft") + " " + (x.dealRef || "standalone") + " " + partyLine(x))
      .toLowerCase().includes(s));
  }
  return r;
}
