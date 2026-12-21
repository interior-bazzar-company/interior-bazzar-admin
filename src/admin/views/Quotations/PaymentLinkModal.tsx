import { useState } from "react";
import AdminOpsService from "../../../api/modules/adminOps";
import type { DealPaymentLinkRow, InvoiceRow, PaymentLinkCreateInput, QuotationRow, TaxMode } from "../../../api/modules/adminOps";
import { Alert, Button, Icon, ModalShell, Pill } from "../../ui";
import { inr } from "../../ui/format";
import { errMessage } from "../../../api/apiService";
import { call, rupeesToPaise } from "./api";
import { GST_RATES, STATES } from "./helpers";

export default function PaymentLinkModal({
  quotation,
  invoice,
  dealRef,
  onClose,
  onSuccess,
}: {
  quotation?: QuotationRow | null;
  invoice?: InvoiceRow | null;
  dealRef?: string | null;
  onClose: () => void;
  onSuccess?: (link: DealPaymentLinkRow) => void;
}) {
  const effectiveDeal = dealRef ?? invoice?.dealRef ?? quotation?.dealRef ?? null;
  const isStandalone = !quotation && !invoice && !effectiveDeal;

  const [customerName, setCustomerName] = useState(
    invoice?.billing?.name || quotation?.party?.name || quotation?.party?.business || ""
  );
  const [email, setEmail] = useState(invoice?.billing?.email || quotation?.party?.email || "");
  const [phone, setPhone] = useState(invoice?.billing?.phone || quotation?.party?.phone || "");
  const [amountRupees, setAmountRupees] = useState(
    invoice ? String(Math.round(invoice.grandTotalPaise / 100))
      : quotation ? String(Math.round(quotation.grandTotalPaise / 100))
      : ""
  );
  const [amountTouched, setAmountTouched] = useState(false);
  const [description, setDescription] = useState(
    invoice ? `Invoice ${invoice.invoiceNumber || "#" + invoice.id}`
      : quotation ? `Subscription (${quotation.quotationNumber || "Quote #" + quotation.id})`
      : ""
  );
  const [expireBy, setExpireBy] = useState(quotation?.validUntil || invoice?.dueDate || "");
  const [notes, setNotes] = useState("");
  const [autoCreateInvoice, setAutoCreateInvoice] = useState(false);
  const [billingBusiness, setBillingBusiness] = useState(invoice?.billing?.business || quotation?.party?.business || "");
  const [billingCity, setBillingCity] = useState(invoice?.billing?.city || quotation?.party?.city || "");
  const [billingState, setBillingState] = useState(invoice?.billing?.state || quotation?.party?.state || "Delhi");
  const [billingAddress, setBillingAddress] = useState(invoice?.billing?.address || quotation?.party?.address || "");
  const [billingGstin, setBillingGstin] = useState(invoice?.billing?.gstin || quotation?.party?.gstin || "");
  const [placeOfSupply, setPlaceOfSupply] = useState(invoice?.placeOfSupply || quotation?.placeOfSupply || "Delhi");
  const [taxMode, setTaxMode] = useState<TaxMode>(invoice?.taxMode || quotation?.taxMode || "applicable");
  const [gstRate, setGstRate] = useState<number>(invoice?.gstRate ?? quotation?.gstRate ?? 18);

  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<DealPaymentLinkRow | null>(null);
  const [copied, setCopied] = useState(false);
  const [syncedMsg, setSyncedMsg] = useState<string | null>(null);

  const amountPaise = amountRupees ? rupeesToPaise(amountRupees) : 0;
  const amountStr = createdLink ? inr(createdLink.amountPaise) : inr(amountPaise);

  const handleGenerate = () => {
    const cleanName = customerName.trim();
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();
    const cleanDigits = cleanPhone.replace(/[^0-9]/g, "");
    const cleanDesc = description.trim();
    const missing: string[] = [];

    if (!cleanName) missing.push("customerName");
    if (!amountPaise || amountPaise <= 0) missing.push("amountPaise");
    if ((!cleanEmail || !cleanEmail.includes("@")) && cleanDigits.length < 10) missing.push("customerEmail");
    if (!cleanDesc && !quotation && !invoice) missing.push("description");

    if (missing.length) {
      setMissingFields(missing);
      setError("Please fill in the highlighted required details before generating the link.");
      return;
    }

    setMissingFields([]);
    setError(null);
    setLoading(true);

    const payload: PaymentLinkCreateInput = {
      dealRef: effectiveDeal || undefined,
      quotationId: quotation?.id || undefined,
      invoiceId: invoice?.id || undefined,
      customerName: cleanName,
      customerEmail: cleanEmail || undefined,
      customerPhone: cleanPhone || undefined,
      description: cleanDesc || undefined,
      notes: notes.trim() || undefined,
      expireBy: expireBy || undefined,
      ...(amountTouched || !quotation ? { amountPaise } : {}),
      ...(!quotation && !invoice && autoCreateInvoice ? {
        autoCreateInvoice: true,
        billingBusiness: billingBusiness.trim() || undefined,
        billingCity: billingCity.trim() || undefined,
        billingState: billingState || undefined,
        billingAddress: billingAddress.trim() || undefined,
        billingGstin: billingGstin.trim() || undefined,
        placeOfSupply,
        taxMode,
        gstRate,
      } : {}),
    };

    const req = effectiveDeal && quotation && !amountTouched && !invoice
      ? AdminOpsService.createPaymentLink(effectiveDeal, quotation.id, payload)
      : AdminOpsService.createStandalonePaymentLink(payload);

    call(req)
      .then((res) => {
        setLoading(false);
        setCreatedLink(res.paymentLink);
        if (onSuccess) onSuccess(res.paymentLink);
      })
      .catch((e: unknown) => {
        setLoading(false);
        const msg = errMessage(e);
        setError(msg);
      });
  };

  const handleCopy = () => {
    if (!createdLink?.shortUrl) return;
    navigator.clipboard.writeText(createdLink.shortUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleWhatsAppShare = () => {
    if (!createdLink?.shortUrl) return;
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    const text = encodeURIComponent(
      `Hello ${customerName || "Customer"},\n\nHere is your secure Razorpay payment link for ${amountStr}${description ? ` (${description})` : ""}:\n${createdLink.shortUrl}\n\nThank you!`
    );
    const waUrl = cleanPhone ? `https://wa.me/${cleanPhone}?text=${text}` : `https://wa.me/?text=${text}`;
    window.open(waUrl, "_blank");
  };

  const handleSync = () => {
    if (!createdLink) return;
    setLoading(true);
    setSyncedMsg(null);
    call(AdminOpsService.syncPaymentLink(createdLink.id))
      .then((res) => {
        setLoading(false);
        setCreatedLink(res.paymentLink);
        setSyncedMsg(res.message || "Payment status checked successfully.");
        if (onSuccess) onSuccess(res.paymentLink);
      })
      .catch((e: unknown) => {
        setLoading(false);
        setError(errMessage(e));
      });
  };

  const subTitle = invoice
    ? `Invoice ${invoice.invoiceNumber || "Draft"}${effectiveDeal ? ` · ${effectiveDeal}` : " · Standalone"}`
    : quotation
      ? `Quote ${quotation.quotationNumber || "Draft"}${effectiveDeal ? ` · ${effectiveDeal}` : " · Standalone"}`
      : "Standalone Payment Link (no deal or quotation required)";

  const ringOf = (field: string) =>
    missingFields.includes(field)
      ? "border-error-primary ring-2 ring-error-primary/20"
      : "border-secondary";

  return (
    <ModalShell
      title="Razorpay Payment Link"
      sub={subTitle}
      ico="cash"
      tone="brand"
      onClose={onClose}
      actions={
        createdLink ? (
          <Button color="secondary" onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button color="secondary" onClick={onClose} isDisabled={loading}>Cancel</Button>
            <Button color="primary" ico="cash" onClick={handleGenerate} isDisabled={loading}>
              {loading ? "Generating Link…" : "Generate Razorpay Link"}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4 py-1">
        {error ? <Alert tone="bad" title="Missing or invalid details">{error}</Alert> : null}
        {syncedMsg ? <Alert tone="info" title="Status Update">{syncedMsg}</Alert> : null}

        {!createdLink ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Customer Name *
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Full name"
                  className={`rounded-lg border bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none ${ringOf("customerName")}`}
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Amount (₹ INR) *
                <input
                  type="number"
                  min={1}
                  value={amountRupees}
                  onChange={(e) => { setAmountRupees(e.target.value); setAmountTouched(true); }}
                  placeholder="e.g. 25000"
                  className={`rounded-lg border bg-primary px-3 py-2 font-mono text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none ${ringOf("amountPaise")}`}
                />
                {quotation && !amountTouched ? (
                  <span className="text-[11px] font-normal text-tertiary">
                    Pre-filled from quote (installment auto-calculated if split). Edit to override.
                  </span>
                ) : null}
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Customer Email (required if no 10-digit phone)
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className={`rounded-lg border bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none ${ringOf("customerEmail")}`}
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Customer Phone
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className={`rounded-lg border bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none ${ringOf("customerEmail")}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_11rem]">
              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Purpose / Description *
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Custom onboarding fee, Monthly listing plan"
                  className={`rounded-lg border bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none ${ringOf("description")}`}
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
                Link Expiry (optional)
                <input
                  type="date"
                  value={expireBy ? String(expireBy).slice(0, 10) : ""}
                  onChange={(e) => setExpireBy(e.target.value)}
                  className="rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary focus:border-brand-primary focus:outline-none"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium text-secondary">
              Internal Notes (optional)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional reference note"
                className="rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary placeholder:text-placeholder focus:border-brand-primary focus:outline-none"
              />
            </label>

            {isStandalone ? (
              <div className="rounded-lg border border-secondary bg-secondary/20 p-3 flex flex-col gap-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoCreateInvoice}
                    onChange={(e) => setAutoCreateInvoice(e.target.checked)}
                    className="size-4 accent-brand-solid"
                  />
                  Auto-generate &amp; issue a standalone Tax Invoice when paid
                </label>

                {autoCreateInvoice ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
                    <input
                      type="text"
                      value={billingBusiness}
                      onChange={(e) => setBillingBusiness(e.target.value)}
                      placeholder="Business name (optional)"
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    />
                    <input
                      type="text"
                      value={billingGstin}
                      onChange={(e) => setBillingGstin(e.target.value)}
                      placeholder="Customer GSTIN (optional)"
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 font-mono text-xs text-primary"
                    />
                    <input
                      type="text"
                      value={billingCity}
                      onChange={(e) => setBillingCity(e.target.value)}
                      placeholder="City"
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    />
                    <select
                      value={placeOfSupply}
                      onChange={(e) => { setPlaceOfSupply(e.target.value); setBillingState(e.target.value); }}
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    >
                      {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input
                      type="text"
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Billing address"
                      className="sm:col-span-2 rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    />
                    <select
                      value={taxMode}
                      onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    >
                      <option value="applicable">GST Applicable</option>
                      <option value="not_applicable">GST Not Applicable</option>
                    </select>
                    <select
                      value={gstRate}
                      disabled={taxMode === "not_applicable"}
                      onChange={(e) => setGstRate(Number(e.target.value))}
                      className="rounded-lg border border-secondary bg-primary px-2.5 py-1.5 text-xs text-primary"
                    >
                      {GST_RATES.map((r) => <option key={r} value={r}>GST {r}%</option>)}
                    </select>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-lg border border-dashed border-utility-brand-300 bg-utility-brand-50/50 dark:bg-utility-brand-950/20 p-3 text-[11px] text-tertiary leading-relaxed flex items-start gap-2">
              <Icon name="check" size="xs" className="text-brand-secondary shrink-0 mt-0.5" />
              <span>
                {quotation
                  ? <>Creates a Razorpay link. When paid, automatically marks the quotation accepted, issues the tax invoice, updates the ledger, and emails <strong>{email || customerName || "the customer"}</strong>.</>
                  : invoice
                    ? <>Creates a Razorpay link for this invoice. When paid, automatically issues it (if draft), logs the payment in the ledger, and emails <strong>{email || customerName || "the customer"}</strong>.</>
                    : autoCreateInvoice
                      ? <>Creates a standalone Razorpay link. When paid, automatically generates an issued tax invoice and payment record, and emails <strong>{email || customerName || "the customer"}</strong>.</>
                      : <>Creates a standalone Razorpay checkout link for <strong>{amountStr}</strong> with no dependency on any Deal, Quotation, or Invoice.</>}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between rounded-lg border border-secondary p-3">
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-primary">Payment Link Ready · {amountStr}</span>
                <span className="text-[11px] text-tertiary truncate font-mono">{createdLink.plinkId}</span>
              </div>
              <Pill
                text={createdLink.status === "paid" ? "Paid" : "Pending Payment"}
                tone={createdLink.status === "paid" ? "ok" : "warn"}
                dot
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-secondary">Razorpay Checkout URL</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdLink.shortUrl}
                  className="flex-1 rounded-lg border border-secondary bg-secondary/40 px-3 py-2 text-xs font-mono text-primary select-all"
                />
                <Button color={copied ? "primary" : "secondary"} size="sm" onClick={handleCopy} ico="link">
                  {copied ? "Copied!" : "Copy"}
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button color="secondary" size="sm" onClick={handleWhatsAppShare} ico="message" className="flex-1">
                Share via WhatsApp
              </Button>
              <Button color="secondary" size="sm" onClick={handleSync} ico="refresh" isDisabled={loading}>
                {loading ? "Checking…" : "Sync Status"}
              </Button>
            </div>

            {createdLink.status === "paid" && createdLink.invoiceNumber ? (
              <Alert tone="ok" title="Invoice Generated">
                Tax Invoice <strong className="font-mono">{createdLink.invoiceNumber}</strong> has been issued and emailed to the customer.
              </Alert>
            ) : null}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
