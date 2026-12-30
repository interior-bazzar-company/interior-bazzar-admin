import { useEffect, useRef, useState } from "react";
import {
  Button, FormField, FormSection, Icon, Input, ModalShell, Notice, PaneLoading,
} from "../../ui";
import { useShell } from "../../shell/ShellContext";
import AdminOpsService from "../../../api/modules/adminOps";
import { STAGE, refusalOf, render, useDealApi } from "./useDeals";
import type { Refusal } from "./useDeals";
import { ErrSlot } from "./bits";
import { isIntakeSubmitted } from "./adapter";
import { Commit } from "./modalShared";

/* -------------------------------------------------- CreateBusinessModal --- */
export function CreateBusinessModal({
  dealRef,
  onClose,
  done,
}: {
  dealRef: string;
  onClose: () => void;
  done: (msg: string, ref?: string) => void;
}) {
  const { deal, loading } = useDealApi(dealRef);
  const shell = useShell();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Refusal | null>(null);
  const [createdResult, setCreatedResult] = useState<any | null>(null);

  // Form fields
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [address, setAddress] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const dl = deal as any;
  const initialChecked = useRef(false);

  // Auto-fill from deal data & submission
  useEffect(() => {
    if (!dl || createdResult) return;
    if (!initialChecked.current) {
      initialChecked.current = true;
      if (dl.customer) {
        const usernameStr = typeof dl.customer === "object" ? dl.customer.username : dl.customer;
        shell.toast(`A business account (@${usernameStr}) is already created for this deal.`, "warn");
        onClose();
        return;
      }
    }
    let subData: any = {};
    if (dl.submission) {
      try {
        subData = JSON.parse(dl.submission);
        if (typeof subData !== "object" || subData === null) subData = {};
      } catch {
        subData = {};
      }
    }

    const initialBiz = (
      dl.business_name ||
      subData.businessName ||
      subData.companyName ||
      subData.firmName ||
      dl.customer_name ||
      ""
    );
    setBusinessName(initialBiz);

    const emailStr = (dl.email || subData.email || "").trim().toLowerCase();
    const phoneStr = (dl.phone || subData.phone || "").replace(/\D/g, "");
    setUsername(emailStr || (phoneStr.length >= 10 ? phoneStr.slice(-10) : ""));

    setCity(dl.city || subData.city || "");
    setState(dl.state || subData.state || "");
    setAddress(subData.address || subData.fullAddress || "");
    setPinCode(subData.pinCode || subData.pincode || subData.pin || "");

    // Generate strong default password
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let randPass = "";
    for (let i = 0; i < 8; i++) {
      randPass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(randPass + "!9");
  }, [dl, createdResult]);

  const generateNewPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let randPass = "";
    for (let i = 0; i < 8; i++) {
      randPass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(randPass + "!9");
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const sendCredEmail = () => {
    if (!createdResult) return;
    const targetEmail = (createdResult.email || (createdResult.username.includes("@") ? createdResult.username : "")).trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      shell.toast("No valid recipient email available to send credentials.", "warn");
      return;
    }
    setEmailSending(true);
    setEmailError(null);
    AdminOpsService.sendDealCredentials(dealRef, {
      recipientEmail: targetEmail,
      username: createdResult.username,
      password: createdResult.password,
      businessName: createdResult.businessName,
      contactName: createdResult.contactName,
      loginUrl: createdResult.loginUrl,
      planName: createdResult.planName,
    })
      .then((res) => {
        setEmailSending(false);
        if (res.response === false) {
          const detail = (res.data as any)?.message || "Failed to send credentials email.";
          setEmailError(detail);
          shell.toast(detail, "bad");
        } else {
          setEmailSentTo(targetEmail);
          shell.toast(`Credentials successfully emailed to ${targetEmail}!`, "good");
        }
      })
      .catch((err) => {
        setEmailSending(false);
        const detail = refusalOf(err).detail || "Failed to send credentials email.";
        setEmailError(detail);
        shell.toast(detail, "bad");
      });
  };

  const commit = () => {
    if (dl && dl.customer) {
      const usernameStr = typeof dl.customer === "object" ? dl.customer.username : dl.customer;
      shell.toast(`A business account (@${usernameStr}) is already created for this deal.`, "warn");
      onClose();
      return;
    }
    if (dl && dl.stage !== STAGE.WON) {
      shell.toast("Only Won deals can create a business account.", "warn");
      return;
    }
    if (!username.trim()) {
      shell.toast("Username / Email is required", "bad");
      return;
    }
    if (!password.trim()) {
      shell.toast("Password is required", "bad");
      return;
    }

    setBusy(true);
    setErr(null);

    AdminOpsService.createBusinessFromDeal(dealRef, {
      username: username.trim(),
      password: password.trim(),
      businessName: businessName.trim(),
      city: city.trim(),
      state: state.trim(),
      address: address.trim(),
      pinCode: pinCode.trim(),
    })
      .then((res) => {
        setBusy(false);
        if (res.response === false) {
          const detail = (res.data as any)?.message || "Could not create business account.";
          if (
            detail.toLowerCase().includes("already linked") ||
            detail.toLowerCase().includes("already created") ||
            detail.toLowerCase().includes("already exists")
          ) {
            shell.toast(detail, "warn");
            onClose();
            render();
            return;
          }
          setErr({
            http: 400,
            code: "creation_failed",
            detail,
          });
          return;
        }
        setCreatedResult(res.data);
      })
      .catch((e) => {
        setBusy(false);
        const refusal = refusalOf(e);
        if (
          refusal.detail &&
          (refusal.detail.toLowerCase().includes("already linked") ||
            refusal.detail.toLowerCase().includes("already created") ||
            refusal.detail.toLowerCase().includes("already exists"))
        ) {
          shell.toast(refusal.detail, "warn");
          onClose();
          render();
          return;
        }
        setErr(refusal);
      });
  };

  if (loading || !dl) {
    return (
      <ModalShell title="Create Business Account" mono sub={dealRef} onClose={onClose}>
        <PaneLoading label="Loading deal details…" />
      </ModalShell>
    );
  }

  // If successfully created, render ONE-TIME CREDENTIALS SCREEN
  if (createdResult) {
    const waMessage = `Hello *${createdResult.contactName || "Partner"}*,\n\nYour Interior Bazzar seller portal account is now active! 🚀\n\n🌐 *Login URL:* ${createdResult.loginUrl || "https://interiorbazzar.com/login"}\n👤 *Username:* ${createdResult.username}\n🔑 *Password:* ${createdResult.password}\n📦 *Plan:* ${createdResult.planName || "Active Subscription"}\n\nYou can log in now to update your profile, add catalogue items, and connect with clients across Interior Bazzar.\n\nNeed assistance? Feel free to reply here.`;

    const finish = () => {
      onClose();
      done("Business account active.", dealRef);
    };

    return (
      <ModalShell
        ico="shield"
        title="Business Account Created"
        mono
        sub={<>{dealRef} · {createdResult.businessName}</>}
        onClose={finish}
        actions={
          <Button color="primary" onClick={finish}>
            Done
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <Notice tone="ok">
            Platform account, seller profile, and subscription plan have been activated and linked to this deal.
          </Notice>

          <div className="rounded-lg border border-warning-primary/30 bg-warning-primary/10 p-3 text-xs text-warning-primary">
            <b>⚠️ Copy these credentials now.</b> For security reasons, the plaintext password is shown only once and cannot be recovered from the database later.
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-surface-secondary/70 p-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs uppercase font-semibold tracking-wider text-tertiary">Username / Email</span>
                <span className="font-mono text-base font-bold text-primary">{createdResult.username}</span>
              </div>
              <Button
                size="xs"
                color="secondary"
                ico={copied === "user" ? "check" : "copy"}
                onClick={() => copyToClipboard(createdResult.username, "user")}
              >
                {copied === "user" ? "Copied!" : "Copy"}
              </Button>
            </div>

            <div className="h-px w-full bg-border-secondary" />

            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs uppercase font-semibold tracking-wider text-tertiary">Password</span>
                <span className="font-mono text-base font-bold text-brand-secondary bg-brand-primary/10 px-2 py-0.5 rounded">
                  {createdResult.password}
                </span>
              </div>
              <Button
                size="xs"
                color="secondary"
                ico={copied === "pass" ? "check" : "copy"}
                onClick={() => copyToClipboard(createdResult.password, "pass")}
              >
                {copied === "pass" ? "Copied!" : "Copy"}
              </Button>
            </div>

            <div className="h-px w-full bg-border-secondary" />

            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs uppercase font-semibold tracking-wider text-tertiary">Login Portal</span>
                <span className="font-mono text-xs text-secondary">{createdResult.loginUrl}</span>
              </div>
              <Button
                size="xs"
                color="secondary"
                ico={copied === "url" ? "check" : "copy"}
                onClick={() => copyToClipboard(createdResult.loginUrl, "url")}
              >
                {copied === "url" ? "Copied!" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-secondary bg-surface-secondary/70 p-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-primary">Send Credentials via Email</span>
                <span className="text-xs text-secondary font-mono">
                  {createdResult.email || (createdResult.username.includes("@") ? createdResult.username : "No email available for this account")}
                </span>
              </div>
              {emailSentTo ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-lg">
                  <Icon name="check" size="xs" /> Emailed to {emailSentTo}
                </span>
              ) : (
                <Button
                  color="secondary"
                  size="sm"
                  ico="note"
                  isDisabled={emailSending || (!createdResult.email && !createdResult.username.includes("@"))}
                  onClick={sendCredEmail}
                >
                  {emailSending ? "Sending Email…" : "Send Credentials Email"}
                </Button>
              )}
            </div>
            {emailError && <span className="text-xs text-danger-primary">{emailError}</span>}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-brand/30 bg-brand-primary/5 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-primary">Send Welcome Message via WhatsApp</span>
              <Button
                color="primary"
                size="sm"
                ico="message"
                onClick={() => {
                  const phone = (createdResult.phone || "").replace(/\D/g, "");
                  const cleanPhone = phone.length === 10 ? "91" + phone : phone;
                  const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waMessage)}`;
                  window.open(waUrl, "_blank", "noopener,noreferrer");
                }}
              >
                Open WhatsApp Chat
              </Button>
            </div>
            <Button
              color="secondary"
              size="xs"
              ico={copied === "wa" ? "check" : "copy"}
              onClick={() => copyToClipboard(waMessage, "wa")}
              className="self-start mt-1"
            >
              {copied === "wa" ? "WhatsApp Message Copied!" : "Copy Message Text"}
            </Button>
          </div>
        </div>
      </ModalShell>
    );
  }

  const hasIntake = isIntakeSubmitted(dl.submission);
  const hasFunnel = Boolean(dl.submission && !hasIntake);

  return (
    <ModalShell
      ico="shield"
      title="Create Business & Subscription Account"
      mono
      sub={<>{dealRef} · {dl.customer_name || "Client"}</>}
      onClose={onClose}
      actions={
        <Commit
          onClose={onClose}
          onGo={commit}
          busy={busy}
          label="Create Account"
          busyLabel="Creating Account…"
          act="dl-create-business-go"
          dealRef={dealRef}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <ErrSlot err={err} />

        {hasIntake ? (
          <div className="flex items-center gap-2 rounded-lg border border-brand/20 bg-brand-primary/10 px-3 py-2 text-xs text-brand-secondary font-medium">
            <span>✓ Pre-filled using Google Form onboarding intake data</span>
          </div>
        ) : hasFunnel ? (
          <div className="flex items-center gap-2 rounded-lg border border-border-secondary bg-surface-secondary px-3 py-2 text-xs text-secondary font-medium">
            <span>✓ Pre-filled using marketing lead contact details</span>
          </div>
        ) : null}

        <FormSection title="Account Credentials">
          <FormField label="Username / Login Email" req hint="The seller will use this to sign in.">
            <Input
              value={username}
              onChange={setUsername}
              ph="e.g. client@example.com or 9876543210"
            />
          </FormField>
          <FormField label="Account Password" req hint="Temporary password for client onboarding.">
            <div className="flex items-center gap-2">
              <Input
                value={password}
                onChange={setPassword}
                ph="Set password..."
              />
              <Button
                color="secondary"
                onClick={generateNewPassword}
                title="Generate new secure password"
              >
                Generate
              </Button>
            </div>
          </FormField>
        </FormSection>

        <FormSection title="Business Profile">
          <FormField label="Business Name" req>
            <Input
              value={businessName}
              onChange={setBusinessName}
              ph="Firm / Company Name"
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="City">
              <Input value={city} onChange={setCity} ph="e.g. Delhi" />
            </FormField>
            <FormField label="State">
              <Input value={state} onChange={setState} ph="e.g. Haryana" />
            </FormField>
          </div>
          <FormField label="Address">
            <Input value={address} onChange={setAddress} ph="Plot/Street/Area" />
          </FormField>
          <FormField label="Pin Code">
            <Input value={pinCode} onChange={setPinCode} ph="6-digit pin" />
          </FormField>
        </FormSection>
      </div>
    </ModalShell>
  );
}

/* =============================================================================
   LINK INTAKE MODAL — Search and connect unassigned Google Form / Webhook submissions.
   Form data takes priority upon connecting, updating business name, phone,
   email, city, state, and address on the deal.
   ============================================================================= */
