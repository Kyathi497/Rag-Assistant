"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/icons";
import { Button, Field, inputClass, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) router.replace("/chat");
  }, [user, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
      router.replace("/chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  const registering = mode === "register";

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Left: the pitch, with one slow glow behind it */}
      <section className="relative hidden overflow-hidden border-r border-line bg-sunken lg:block">
        <div className="orb absolute -left-40 top-1/4 h-[640px] w-[640px] rounded-full" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-2.5">
            <Logo size={26} />
            <span className="font-display text-xl font-semibold">Marginalia</span>
          </div>

          <div className="max-w-md">
            <h1 className="font-display text-5xl font-medium leading-[1.08] tracking-tight">
              Ask the handbook.
              <br />
              <span className="text-accent">See the page.</span>
            </h1>
            <p className="mt-5 text-[17px] leading-relaxed text-ink-2">
              Marginalia answers from the documents your team already has, and
              marks every claim with the file, page and section it came from.
            </p>
          </div>

          {/* A sample answer so the product explains itself */}
          <figure className="max-w-md rounded-lg border border-line bg-surface/80 p-4 backdrop-blur">
            <p className="text-sm leading-relaxed">
              Full-time staff get 25 days of paid leave a year
              <sup className="mx-0.5 rounded bg-accent-soft px-1 font-mono text-[10px] font-semibold text-accent">1</sup>
              , and up to 5 unused days can roll over
              <sup className="mx-0.5 rounded bg-accent-soft px-1 font-mono text-[10px] font-semibold text-accent">2</sup>.
            </p>
            <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 font-mono text-[11px] text-ink-3">
              <span>[1] Leave policy · p. 4</span>
              <span>[2] HR handbook · Carry-over</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Right: the form */}
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo size={26} />
            <span className="font-display text-xl font-semibold">Marginalia</span>
          </div>

          <h2 className="font-display text-3xl font-medium tracking-tight">
            {registering ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-1.5 text-sm text-ink-2">
            {registering
              ? "New accounts start as viewers. An admin can raise your role."
              : "Sign in to ask questions and manage documents."}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            {registering && (
              <div className="rise">
                <Field label="Your name">
                  <input
                    className={inputClass}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                    maxLength={100}
                  />
                </Field>
              </div>
            )}
            <Field label="Work email">
              <input
                className={inputClass}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </Field>
            <Field label="Password">
              <input
                className={inputClass}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={registering ? "new-password" : "current-password"}
                required
                minLength={registering ? 8 : 1}
                maxLength={72}
              />
              {registering && (
                <span className="mt-1.5 block text-xs text-ink-3">
                  At least 8 characters.
                </span>
              )}
            </Field>

            {error && (
              <p role="alert" className="rise rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}

            <Button type="submit" variant="primary" className="h-10 w-full" disabled={busy}>
              {busy && <Spinner className="border-accent-ink/40 border-t-accent-ink" />}
              {registering ? "Create account" : "Sign in"}
            </Button>
          </form>

          <p className="mt-6 text-sm text-ink-2">
            {registering ? "Already have an account?" : "No account yet?"}{" "}
            <button
              type="button"
              className="font-medium text-accent underline-offset-4 hover:underline"
              onClick={() => {
                setMode(registering ? "login" : "register");
                setError(null);
              }}
            >
              {registering ? "Sign in" : "Create one"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
