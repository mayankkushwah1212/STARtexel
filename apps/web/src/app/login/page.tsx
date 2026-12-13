"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { sanitizeRedirectPath } from "@/lib/security";
import {
  Layers, ShieldCheck, ArrowLeft, ArrowRight,
  Eye, EyeOff, Loader2, AlertCircle,
  Building2, Rocket, ClipboardCheck
} from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = sanitizeRedirectPath(
    searchParams.get("redirect"),
    "/dashboard"
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(
          Array.isArray(data.message)
            ? data.message.join(". ")
            : data.message || "Unable to sign in."
        );
        setLoading(false);
        return;
      }

      router.push(redirectPath);
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-teal-700">
        <ArrowLeft size={16} /> Back to home
      </Link>

      <h1 className="mt-8 text-4xl font-bold tracking-tight">
        Welcome back
      </h1>
      <p className="mt-3 text-slate-500">
        Sign in to your STARtexel workspace.
      </p>

      {error && (
        <div role="alert" className="mt-6 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={20} className="shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-8 space-y-6">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-semibold">
            Email address
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-semibold">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 pr-12 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-4 top-4 text-slate-500"
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-slate-900 py-4 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? <Loader2 size={20} className="animate-spin" /> : <ArrowRight size={20} />}
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="mt-8 border-t border-slate-200 pt-6 text-center text-sm text-slate-600">
        New startup?{" "}
        <Link href="/register" className="font-bold text-teal-700 hover:underline">
          Register your startup
        </Link>
      </div>

      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
        <ShieldCheck size={16} />
        Secure authentication and role-based access
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-white text-slate-900 lg:grid lg:grid-cols-2">
      <aside className="flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-10 text-white lg:p-16">
        <Link href="/" className="flex items-center gap-3 text-2xl font-bold">
          <Layers size={30} className="text-teal-400" />
          <span>STAR<span className="text-teal-400">texel</span></span>
        </Link>

        <div className="my-14">
          <p className="mb-5 text-sm font-semibold uppercase tracking-widest text-teal-400">
            Innovation workspace
          </p>
          <h2 className="max-w-xl text-4xl font-bold leading-tight lg:text-5xl">
            Connecting innovation with public purpose.
          </h2>
          <p className="mt-6 max-w-lg leading-relaxed text-slate-400">
            One collaborative workspace for government departments,
            startups, evaluators, administrators and auditors.
          </p>

          <div className="mt-10 hidden space-y-4 lg:block">
            {[
              { icon: Building2, text: "Discover public sector challenges" },
              { icon: Rocket, text: "Develop innovative solutions" },
              { icon: ClipboardCheck, text: "Manage transparent evaluations" },
              { icon: ShieldCheck, text: "Maintain accountable workflows" },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/5 p-4">
                <item.icon size={22} className="text-teal-400" />
                <span className="text-sm text-slate-200">{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-500">
          STARtexel | Academic Innovation Platform
        </p>
      </aside>

      <section className="flex items-center justify-center px-6 py-14 lg:p-16">
        <Suspense fallback={<p>Loading sign in...</p>}>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
