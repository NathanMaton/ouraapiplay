"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase";
import { authReturnUrl, type SignupIntent } from "@/lib/signup-intent";
import { trackFunnel } from "@/lib/funnel-events";

export function AuthDialog({
  mode: initialMode,
  intent,
  onClose,
}: {
  mode: "signin" | "signup";
  intent: SignupIntent;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const trigger =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.current?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  function trapFocus(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab") return;
    const elements = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]',
      ),
    ).filter((el) => el.getClientRects().length > 0);
    const first = elements[0];
    const last = elements.at(-1);
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    if (
      e.shiftKey &&
      (document.activeElement === first ||
        document.activeElement === e.currentTarget)
    ) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function markStarted() {
    try {
      localStorage.setItem("labofone.auth-started", "1");
    } catch {
      /* optional */
    }
    trackFunnel(
      "signup_started",
      intent.plan === "pro" ? intent.interval : undefined,
    );
  }
  async function google() {
    setBusy(true);
    setError("");
    markStarted();
    try {
      const { error } = await getBrowserSupabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: authReturnUrl(window.location.origin, intent) },
      });
      if (error) throw error;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in.");
      setBusy(false);
    }
  }
  async function emailAuth(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    markStarted();
    try {
      const auth = getBrowserSupabase().auth;
      if (mode === "signin") {
        const { error } = await auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      } else {
        const { data, error } = await auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: authReturnUrl(window.location.origin, intent),
          },
        });
        if (error) throw error;
        if (!data.session)
          setNotice(
            "Check your email for a confirmation link, then sign in. Your plan selection is saved.",
          );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="marketing-auth"
      aria-labelledby="auth-title"
      onKeyDown={trapFocus}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          onClose();
      }}
    >
      <button
        className="auth-close"
        onClick={onClose}
        aria-label="Close sign in"
      >
        <X size={20} />
      </button>
      <span className="eyebrow">YOUR OWN HEALTH WORKSPACE</span>
      <h2 id="auth-title">
        {mode === "signin"
          ? "Welcome back."
          : intent.plan === "pro"
            ? "A little more clarity."
            : "Start with your own data."}
      </h2>
      <p>
        {intent.plan === "pro"
          ? `${intent.interval === "month" ? "$9/month" : "$79/year billed annually"} · 14-day Pro trial for eligible accounts. Review billing after creating your account.`
          : "Your CPAP + wearable dashboard is free. No card needed."}
      </p>
      <button
        className="m-button secondary auth-google"
        disabled={busy}
        onClick={google}
      >
        Continue with Google <ArrowRight size={16} />
      </button>
      <div className="auth-divider">or use your email</div>
      <form onSubmit={emailAuth}>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={
              mode === "signup" ? "new-password" : "current-password"
            }
            minLength={6}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        <button className="m-button primary" disabled={busy}>
          {busy
            ? "Please wait…"
            : mode === "signin"
              ? "Sign in"
              : "Create free account"}{" "}
          <ArrowRight size={16} />
        </button>
      </form>
      <button
        className="auth-switch"
        onClick={() => {
          setMode(mode === "signin" ? "signup" : "signin");
          setError("");
          setNotice("");
        }}
      >
        {mode === "signin"
          ? "New here? Create an account"
          : "Already have an account? Sign in"}
      </button>
    </dialog>
  );
}
