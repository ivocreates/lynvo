"use client";

import { useEffect, useState, useTransition } from "react";
import { MapPin, Mail, ShieldCheck } from "lucide-react";
import DocumentSigner from "@/components/staff/document-signer";
import { declineLetter, markViewed, sendSignCode, signLetter, verifySignCode } from "@/app/sign/[token]/actions";

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2.5 text-base focus:border-brand-700 focus:outline-none";

type Geo = { status: "idle" | "asking" | "granted" | "denied" | "unavailable" | "timeout"; lat?: number; lng?: number; accuracy?: number };

function locate(): Promise<Geo> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve({ status: "unavailable" });
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ status: "granted", lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy }),
      (error) => resolve({ status: error.code === error.PERMISSION_DENIED ? "denied" : error.code === error.TIMEOUT ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  });
}

export default function PublicSigner({ token, signerName }: { token: string; signerName: string }) {
  const [step, setStep] = useState<"identify" | "code" | "sign" | "done" | "declined">("identify");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [geo, setGeo] = useState<Geo>({ status: "idle" });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    void markViewed(token);
  }, [token]);

  const run = (task: () => Promise<{ ok: boolean; message: string }>, next?: typeof step) =>
    start(async () => {
      const result = await task();
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok && next) setStep(next);
    });

  if (step === "done" || step === "declined") {
    return (
      <div className="rounded-card border border-success/40 bg-success/10 p-5 text-sm text-success" role="status">
        {message?.text ?? "Done."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="flex gap-2 text-xs">
        {[
          ["identify", "1. Confirm it's you"],
          ["code", "2. Email code"],
          ["sign", "3. Sign"],
        ].map(([key, label]) => (
          <li key={key} className={`flex-1 rounded-full px-3 py-1.5 text-center ${step === key ? "bg-brand-700 text-text-inverse" : "bg-canvas-warm text-text-primary/60"}`}>
            {label}
          </li>
        ))}
      </ol>

      {step === "identify" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => sendSignCode(token, email, phone), "code");
          }}
          className="space-y-3 rounded-card border border-border bg-white p-4"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
            <Mail aria-hidden className="h-4 w-4" /> Confirm your email and phone
          </p>
          <label className="block text-xs text-text-primary/70">
            Email this letter was sent to
            <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={FIELD} />
          </label>
          <label className="block text-xs text-text-primary/70">
            Your mobile number
            <input type="tel" required autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={FIELD} placeholder="98xxxxxxxx" />
          </label>
          <button type="submit" disabled={pending} className="w-full rounded-card bg-brand-700 px-4 py-3 text-sm font-semibold text-text-inverse disabled:opacity-60">
            {pending ? "Sending…" : "Email me a code"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => verifySignCode(token, code), "sign");
          }}
          className="space-y-3 rounded-card border border-border bg-white p-4"
        >
          <p className="text-sm font-semibold text-ink-900">Enter the 6-digit code from your email</p>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            minLength={6}
            className={`${FIELD} text-center font-mono text-2xl tracking-[0.5em]`}
            aria-label="Code"
          />
          <button type="submit" disabled={pending || code.length !== 6} className="w-full rounded-card bg-brand-700 px-4 py-3 text-sm font-semibold text-text-inverse disabled:opacity-60">
            {pending ? "Checking…" : "Confirm"}
          </button>
          <button type="button" onClick={() => run(() => sendSignCode(token, email, phone))} disabled={pending} className="w-full text-xs text-brand-700 underline">
            Send a new code
          </button>
        </form>
      )}

      {step === "sign" && (
        <>
          <div className="rounded-card border border-border bg-white p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-ink-900">
              <MapPin aria-hidden className="h-4 w-4" /> Signing location
            </p>
            <p className="mt-1 text-xs text-text-primary/70">
              Sharing your location adds it to the signature record. It&apos;s optional: if you skip it, your approximate location from your internet
              connection is recorded instead.
            </p>
            {geo.status === "granted" ? (
              <p className="mt-2 text-xs text-success">
                Location added ({geo.lat?.toFixed(4)}, {geo.lng?.toFixed(4)}, ±{Math.round(geo.accuracy ?? 0)} m).
              </p>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setGeo({ status: "asking" });
                  setGeo(await locate());
                }}
                disabled={geo.status === "asking"}
                className="mt-2 rounded-card border border-border px-3 py-2 text-xs font-medium hover:bg-canvas-warm"
              >
                {geo.status === "asking" ? "Waiting for permission…" : geo.status === "idle" ? "Share my location" : "Location not shared — try again"}
              </button>
            )}
          </div>
          <DocumentSigner
            documentId={token}
            mode="any"
            signerName={signerName}
            action={signLetter}
            consentAlways
            title="Sign the letter"
            submitLabel="Sign letter"
            consentText="I agree that this electronic signature is my legal signature on this letter. My name, email, phone, the date and time, my IP address and (if shared) my location are recorded."
            beforeSubmit={async (formData) => {
              let current = geo;
              if (current.status === "idle") {
                current = await locate();
                setGeo(current);
              }
              formData.append("geo_status", current.status);
              if (current.status === "granted" && current.lat !== undefined && current.lng !== undefined) {
                formData.append("geo_lat", String(current.lat));
                formData.append("geo_lng", String(current.lng));
                formData.append("geo_accuracy", String(current.accuracy ?? ""));
              }
              return true;
            }}
            onSigned={() => {
              setMessage({ ok: true, text: "Signed. Thank you — a confirmation has been emailed to you. You can close this page." });
              setStep("done");
            }}
          />
          <p className="flex items-center gap-1.5 text-xs text-text-primary/60">
            <ShieldCheck aria-hidden className="h-3.5 w-3.5" /> Your signature is placed only on this letter and shared only with LYNVO.
          </p>
        </>
      )}

      {message && step !== "sign" && (
        <p role="status" className={`text-sm ${message.ok ? "text-success" : "text-error"}`}>
          {message.text}
        </p>
      )}

      <div className="border-t border-border pt-3 text-xs">
        {declining ? (
          <div className="space-y-2">
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className={FIELD} placeholder="Reason (optional)" />
            <button
              type="button"
              onClick={() => run(() => declineLetter(token, reason), "declined")}
              disabled={pending}
              className="rounded-card border border-error/50 px-3 py-2 text-error"
            >
              Decline to sign
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setDeclining(true)} className="text-text-primary/60 underline">
            I don&apos;t want to sign this
          </button>
        )}
      </div>
    </div>
  );
}
