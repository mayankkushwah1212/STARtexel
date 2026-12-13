import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Rocket,
  ShieldCheck,
  BrainCircuit,
  ClipboardCheck,
  Layers,
  Globe,
  CheckCircle2,
  Landmark,
  Users,
} from "lucide-react";

const features = [
  {
    icon: Building2,
    title: "Government Challenges",
    description: "Discover public sector challenges and opportunities for meaningful innovation.",
  },
  {
    icon: BrainCircuit,
    title: "Intelligent Matching",
    description: "Planned AI-powered matching to connect relevant startup solutions with government needs.",
  },
  {
    icon: ClipboardCheck,
    title: "Structured Evaluation",
    description: "Evaluate startup proposals through transparent and standardized assessment criteria.",
  },
  {
    icon: Layers,
    title: "Pilot Management",
    description: "Track implementation, project milestones and measurable outcomes.",
  },
  {
    icon: Landmark,
    title: "Procurement",
    description: "Manage the transition from successful pilots to procurement opportunities.",
  },
  {
    icon: ShieldCheck,
    title: "Accountable Governance",
    description: "Maintain traceable activity records through cryptographically linked audit logs.",
  },
];

const steps = [
  "Publish Challenge",
  "Submit Proposal",
  "Evaluate Solution",
  "Launch Pilot",
  "Procurement",
];

const roles = [
  {
    icon: Building2,
    title: "Government Departments",
    description: "Publish challenges and manage innovation projects.",
  },
  {
    icon: Rocket,
    title: "Startups",
    description: "Discover opportunities and propose innovative solutions.",
  },
  {
    icon: ClipboardCheck,
    title: "Evaluators",
    description: "Assess proposals using structured evaluation criteria.",
  },
  {
    icon: ShieldCheck,
    title: "Auditors",
    description: "Review activity records and verify audit integrity.",
  },
  {
    icon: Users,
    title: "Administrators",
    description: "Manage users, approvals and platform governance.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-3">
            <div className="rounded-xl bg-slate-900 p-2.5 text-teal-400">
              <Layers size={24} />
            </div>
            <span className="text-2xl font-bold tracking-tight">
              STAR<span className="text-teal-600">texel</span>
            </span>
          </Link>

          <div className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#features">Platform</a>
            <a href="#workflow">How it works</a>
            <a href="#roles">User portals</a>
            <Link href="/problems">Challenges</Link>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/register"
              className="hidden rounded-lg border border-teal-600 px-4 py-2.5 text-sm font-semibold text-teal-700 hover:bg-teal-50 sm:inline-flex"
            >
              Register Startup
            </Link>
            <Link
              href="/login"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
            >
              Sign in
            </Link>
          </div>
        </nav>
      </header>

      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div className="absolute inset-0 bg-gradient-to-br from-teal-900/40 via-transparent to-blue-900/30" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-6 py-24 lg:grid-cols-2 lg:py-32">
          <div>
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-4 py-2 text-sm text-teal-300">
              <Globe size={16} />
              Government meets innovation
            </div>

            <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              Transforming public challenges into
              <span className="text-teal-400"> real-world solutions.</span>
            </h1>

            <p className="mt-7 max-w-xl text-lg leading-relaxed text-slate-300">
              A unified collaboration platform connecting government
              departments, innovative startups and expert evaluators
              through a transparent innovation lifecycle.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">
              <Link
                href="/problems"
                className="flex items-center gap-3 rounded-xl bg-teal-400 px-6 py-4 font-semibold text-slate-950 hover:bg-teal-300"
              >
                Explore Challenges <ArrowRight size={19} />
              </Link>

              <Link
                href="/login"
                className="rounded-xl border border-slate-600 px-6 py-4 font-semibold hover:bg-white/10"
              >
                Access Portal
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-5 text-sm text-slate-400">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-teal-400" />
                Role-based access
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-teal-400" />
                Traceable workflows
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/5 p-7 shadow-2xl backdrop-blur">
            <div className="mb-7 flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-400">Platform overview</p>
                <h2 className="mt-1 text-xl font-semibold">
                  Innovation ecosystem
                </h2>
              </div>
              <div className="rounded-full bg-teal-400/10 p-3 text-teal-400">
                <Rocket size={24} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                ["05", "User roles"],
                ["05", "Lifecycle stages"],
                ["RBAC", "Access control"],
                ["SHA-256", "Audit hashing"],
              ].map(([value, label]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-white/10 bg-slate-900/70 p-5"
                >
                  <p className="text-2xl font-bold text-teal-300">
                    {value}
                  </p>
                  <p className="mt-2 text-sm text-slate-400">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-2xl border border-teal-500/20 bg-teal-500/10 p-5">
              <div className="flex items-center gap-3">
                <ShieldCheck className="shrink-0 text-teal-400" />
                <div>
                  <p className="font-semibold">
                    Transparency by design
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    Accountable decisions across the innovation lifecycle.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-teal-600">
            Platform capabilities
          </p>
          <h2 className="mt-4 text-4xl font-bold tracking-tight">
            Everything innovation needs
          </h2>
          <p className="mt-4 text-slate-600">
            From identifying public challenges to managing
            implementation and procurement.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <article
              key={feature.title}
              className="rounded-2xl border border-slate-200 p-7 transition hover:border-teal-300 hover:shadow-lg"
            >
              <div className="mb-5 inline-flex rounded-xl bg-teal-50 p-3 text-teal-700">
                <feature.icon size={26} />
              </div>
              <h3 className="text-xl font-semibold">
                {feature.title}
              </h3>
              <p className="mt-3 leading-relaxed text-slate-600">
                {feature.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="workflow" className="bg-slate-50 px-6 py-24">
        <div className="mx-auto max-w-7xl">
          <div className="mb-14 text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-teal-600">
              Innovation lifecycle
            </p>
            <h2 className="mt-4 text-4xl font-bold">
              From challenge to impact
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {steps.map((step, index) => (
              <div
                key={step}
                className="rounded-2xl border border-slate-200 bg-white p-6"
              >
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-full bg-slate-900 font-bold text-white">
                  {index + 1}
                </div>
                <h3 className="font-semibold">{step}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="roles" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mb-14 text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-teal-600">
            Role-based portals
          </p>
          <h2 className="mt-4 text-4xl font-bold">
            One platform. Five perspectives.
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {roles.map((role) => (
            <article
              key={role.title}
              className="flex flex-col rounded-2xl border border-slate-200 p-6"
            >
              <role.icon size={28} className="mb-5 text-teal-600" />
              <h3 className="font-bold">{role.title}</h3>
              <p className="mb-5 mt-3 flex-1 text-sm leading-relaxed text-slate-600">
                {role.description}
              </p>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700"
              >
                Access portal <ArrowRight size={16} />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 pb-24">
        <div className="rounded-3xl bg-slate-900 px-8 py-16 text-center text-white">
          <h2 className="text-4xl font-bold">
            Be part of the innovation ecosystem.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-slate-300">
            Connect ideas, institutions and technology to solve
            meaningful public sector challenges.
          </p>
          <Link
            href="/register"
            className="mt-8 inline-flex items-center gap-3 rounded-xl bg-teal-400 px-7 py-4 font-semibold text-slate-950"
          >
            Register your startup <ArrowRight size={19} />
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-200 px-6 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <span className="text-xl font-bold">
            STAR<span className="text-teal-600">texel</span>
          </span>
          <p className="text-sm text-slate-500">
            Academic Project | Government-Startup Collaboration Platform
          </p>
        </div>
      </footer>
    </main>
  );
}
