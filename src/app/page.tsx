import Link from "next/link";
import { Badge, btnPrimary, btnSecondary, card, Footer, Nav } from "@/components/ui";

const AGENTS = [
  { icon: "🧹", name: "Data checker", text: "Fills missing days, merges duplicate rows, caps one-off spikes and leaves stockout days out of the forecast, because those days hide real demand." },
  { icon: "📈", name: "Forecaster", text: "Tries four methods per item (weekly pattern, trend, smoothing, weekday average), tests each on the last 14 days and keeps the most accurate." },
  { icon: "🧮", name: "Planner", text: "Sets safety stock from the real forecast error, works out reorder points and order sizes, and spots items that will run out before a delivery can arrive." },
  { icon: "🛒", name: "Buyer", text: "Rounds to full cases and minimum orders, caps perishables at what you can use before they expire, respects storage space and funds critical items first within budget." },
  { icon: "🛡️", name: "Reviewer", text: "Checks every purchase order line against the rules and the supplier's minimum order before you approve it." },
  { icon: "📝", name: "Briefer", text: "Writes a plain-English morning summary. With an AI key the model writes it, and every number is checked against the plan." },
];

const SECTORS = [
  { icon: "🍽️", id: "saffron-table", name: "Restaurants", text: "Perishable ingredients, weekend rushes, next-day deliveries and shelf lives of a few days." },
  { icon: "🏭", id: "northfield", name: "Factories", text: "Raw materials with 2 to 4 week lead times, minimum order sizes and a purchasing budget." },
  { icon: "🏥", id: "st-aurelia", name: "Hospitals", text: "Critical supplies with higher safety levels, flu-season demand and fixed case packs." },
];

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-14">
          <div className="max-w-3xl">
            <Badge tone="blue">AI inventory agent</Badge>
            <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl">
              Never run out. <span className="text-sky-700">Never over-order.</span>
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              StockPilot reads your usage history, forecasts what you&apos;ll need and warns you before anything runs out. It drafts purchase orders that respect case packs, minimum orders, shelf life, storage space and your budget. You approve every order before it goes to a supplier.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/app?sample=saffron-table" className={btnPrimary}>
                Try it with a sample business
              </Link>
              <Link href="/app#upload" className={btnSecondary}>
                Upload my own data
              </Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-12">
          <div className="grid gap-4 sm:grid-cols-3">
            {SECTORS.map((s) => (
              <Link key={s.id} href={`/app?sample=${s.id}`} className={`${card} p-5 transition hover:border-sky-400`}>
                <span className="text-3xl" aria-hidden="true">
                  {s.icon}
                </span>
                <h2 className="mt-2 font-semibold text-slate-900">{s.name}</h2>
                <p className="mt-1 text-sm text-slate-600">{s.text}</p>
                <span className="mt-3 inline-block text-sm font-semibold text-sky-700">See the sample →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-12">
            <h2 className="text-2xl font-bold text-slate-900">Six agents, one plan</h2>
            <p className="mt-2 text-slate-600">Each agent hands its work to the next, and you can see what each one did and why.</p>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {AGENTS.map((a, i) => (
                <li key={a.name} className={`${card} p-5`}>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl" aria-hidden="true">
                      {a.icon}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">STEP {i + 1}</span>
                  </div>
                  <h3 className="mt-2 font-semibold text-slate-900">{a.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{a.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12">
          <div className="rounded-2xl bg-sky-800 p-8 text-white sm:p-10">
            <h2 className="text-2xl font-bold">Ask &ldquo;what if?&rdquo;</h2>
            <p className="mt-2 max-w-2xl text-sky-100">What if demand jumps 20% next month? What if the supplier is a week late? Change the numbers and every forecast, order and warning updates.</p>
            <Link href="/app?sample=st-aurelia" className="mt-6 inline-block rounded-lg bg-white px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50">
              Try it on the hospital sample
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
