"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Layers, ArrowLeft, ArrowRight, Rocket,
  ShieldCheck, Clock, CheckCircle2,
  Eye, EyeOff, Loader2, AlertCircle
} from "lucide-react";

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20";

const fields = [
  { name: "firstName", label: "First name", max: 100 },
  { name: "lastName", label: "Last name", max: 100 },
  { name: "email", label: "Email address", max: 255, type: "email" },
  { name: "phoneNumber", label: "Phone number", max: 50, optional: true, type: "tel" },
  { name: "startupName", label: "Startup name", max: 255 },
  { name: "registrationNumber", label: "Registration number", max: 100 },
  { name: "industry", label: "Industry / Sector", max: 100 },
  { name: "headquarters", label: "Headquarters", max: 255, optional: true },
  { name: "website", label: "Website", max: 500, optional: true, type: "url" },
];

export default function RegisterPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [startupName, setStartupName] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");

    if (password !== form.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setError("Password must not exceed 72 bytes.");
      return;
    }

    const payload: Record<string, string> = {};

    form.forEach((value, key) => {
      if (key === "confirmPassword") return;
      const text = key === "password"
        ? String(value)
        : String(value).trim();

      if (text) payload[key] = text;
    });

    setLoading(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(
          Array.isArray(data.message)
            ? data.message.join(". ")
            : data.message || "Registration failed."
        );
        return;
      }

      setStartupName(payload.startupName);
      setSuccess(true);
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 lg:grid lg:grid-cols-[380px_1fr]">
      <aside className="bg-slate-950 p-8 text-white lg:p-10">
        <Link href="/" className="flex items-center gap-3 text-2xl font-bold">
          <Layers className="text-teal-400" size={30} />
          <span>STAR<span className="text-teal-400">texel</span></span>
        </Link>

        <div className="mt-12 lg:mt-24">
          <Rocket size={44} className="mb-6 text-teal-400" />
          <h1 className="text-3xl font-bold leading-tight">
            Build solutions that create public impact.
          </h1>
          <p className="mt-5 leading-relaxed text-slate-400">
            Join an innovation ecosystem connecting startups
            with government departments and public sector challenges.
          </p>

          <div className="mt-10 space-y-7">
            {[
              [Rocket, "Register your startup", "Create your organization and founder account."],
              [ShieldCheck, "Get verified", "Your application is reviewed by an administrator."],
              [Clock, "Access opportunities", "Sign in after your account is approved."],
            ].map(([Icon, title, description], index) => {
              const StepIcon = Icon as typeof Rocket;
              return (
                <div key={index} className="flex gap-4">
                  <div className="h-fit rounded-xl bg-teal-400/10 p-3 text-teal-400">
                    <StepIcon size={22} />
                  </div>
                  <div>
                    <h3 className="font-semibold">{String(title)}</h3>
                    <p className="mt-1 text-sm text-slate-400">
                      {String(description)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      <section className="px-5 py-10 sm:px-10 lg:px-16">
        <div className="mx-auto max-w-3xl">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-teal-700">
            <ArrowLeft size={16} /> Back to home
          </Link>

          {success ? (
            <div className="mt-12 rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
              <CheckCircle2 size={64} className="mx-auto text-teal-600" />
              <h2 className="mt-6 text-3xl font-bold">
                Registration submitted!
              </h2>
              <p className="mt-4 text-slate-600">
                Your application for {startupName} has been received.
              </p>
              <div className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-800">
                Account status: Pending administrator approval
              </div>
              <p className="mt-5 text-sm text-slate-500">
                You can sign in once your account has been approved.
              </p>
              <Link href="/login" className="mt-8 inline-flex rounded-xl bg-slate-900 px-7 py-3 text-white">
                Go to sign in
              </Link>
            </div>
          ) : (
            <>
              <h2 className="mt-8 text-3xl font-bold tracking-tight">
                Register your startup
              </h2>
              <p className="mt-2 text-slate-500">
                Complete your details to request access to STARtexel.
              </p>

              {error && (
                <div role="alert" className="mt-6 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  <AlertCircle size={20} className="shrink-0" />
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <h3 className="mb-6 text-lg font-bold">Account and organization details</h3>

                <div className="grid gap-5 sm:grid-cols-2">
                  {fields.map((field) => (
                    <div key={field.name}>
                      <label htmlFor={field.name} className="mb-2 block text-sm font-medium">
                        {field.label}
                        {field.optional && <span className="text-slate-400"> (optional)</span>}
                      </label>
                      <input
                        id={field.name}
                        name={field.name}
                        type={field.type || "text"}
                        maxLength={field.max}
                        required={!field.optional}
                        className={inputClass}
                        placeholder={field.name === "website" ? "https://example.com" : undefined}
                      />
                    </div>
                  ))}

                  <div>
                    <label htmlFor="stage" className="mb-2 block text-sm font-medium">
                      Startup stage
                    </label>
                    <select id="stage" name="stage" defaultValue="EARLY_STAGE" className={inputClass}>
                      <option value="IDEATION">Ideation</option>
                      <option value="EARLY_STAGE">Early stage</option>
                      <option value="GROWTH">Growth</option>
                      <option value="SCALING">Scaling</option>
                      <option value="MATURE">Mature</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="description" className="mb-2 block text-sm font-medium">
                      Startup description
                    </label>
                    <textarea
                      id="description"
                      name="description"
                      required
                      minLength={10}
                      maxLength={5000}
                      rows={4}
                      className={inputClass}
                      placeholder="Describe your startup, its technology and the problems it solves."
                    />
                  </div>

                  <div>
                    <label htmlFor="password" className="mb-2 block text-sm font-medium">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        minLength={8}
                        maxLength={72}
                        autoComplete="new-password"
                        required
                        className={inputClass + " pr-12"}
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-3.5 text-slate-500"
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Minimum 8 characters</p>
                  </div>

                  <div>
                    <label htmlFor="confirmPassword" className="mb-2 block text-sm font-medium">
                      Confirm password
                    </label>
                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="mt-7 rounded-xl bg-teal-50 p-4 text-sm text-teal-800">
                  Your account will remain pending until an administrator approves your startup.
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-slate-900 py-4 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="animate-spin" size={20} /> : <ArrowRight size={20} />}
                  {loading ? "Submitting application..." : "Register startup"}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-600">
                Already registered?{" "}
                <Link href="/login" className="font-semibold text-teal-700">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
