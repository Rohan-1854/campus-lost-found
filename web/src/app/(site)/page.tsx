import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { CollectionPoints, HeroSearch, RecentCounter } from "@/components/HomeLive";

const FOUND_STEPS = [
  { title: "Report it", body: "Take a photo of the item and where you found it. Add one detail only the owner would know." },
  { title: "Hand it in", body: "The app tells you which security office is nearest. The officer logs it in front of you." },
  { title: "Know it went home", body: "You get a note when the owner collects it. Your name is never shown to them." },
];

const LOST_STEPS = [
  { title: "Search or report", body: "Look through the found items, or tell us what you lost and we'll email you when it turns up." },
  { title: "Book a visit", body: "Pick a time at the office holding it, so you don't wait in a queue." },
  { title: "Prove it's yours", body: "Answer a question about it, show your ID card, and collect it with a one-time code." },
];

function Steps({ title, steps, action }: { title: string; steps: { title: string; body: string }[]; action: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-card p-6 sm:p-8">
      <h3 className="text-lg">{title}</h3>
      <ol className="mt-6 space-y-6">
        {steps.map((s, i) => (
          <li key={s.title} className="grid grid-cols-[2.25rem_1fr] gap-4">
            <span className="tabular grid h-9 w-9 place-items-center rounded-full border-2 border-brand font-semibold text-brand">{i + 1}</span>
            <div>
              <p className="font-semibold">{s.title}</p>
              <p className="mt-0.5 text-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-8">{action}</div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="space-y-20 sm:space-y-28">
      {/* Hero: the search is the page's job */}
      <section className="grid items-start gap-12 pt-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16 lg:pt-6 [&>*]:min-w-0">
        <div>
          <h1 className="max-w-[16ch] text-[2.6rem] leading-[1.04] sm:text-[3.6rem] lg:text-[4.1rem]">Lost something on campus?</h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            Everything handed in to campus security is listed here. Find yours, book a time, and collect it from the desk.
          </p>
          <HeroSearch />
          <p className="mt-8 text-[0.98rem]">
            Found something instead?{" "}
            <Link href="/report" className="font-semibold text-brand underline decoration-2 underline-offset-4 hover:decoration-[3px]">
              Report it in a minute
            </Link>
          </p>
        </div>
        <RecentCounter />
      </section>

      {/* Where to collect */}
      <section id="collect" aria-labelledby="collect-title" className="scroll-mt-28">
        <div className="max-w-2xl">
          <h2 id="collect-title" className="text-3xl sm:text-[2.3rem]">
            Where to collect
          </h2>
          <p className="mt-2 text-muted">
            Found items are kept at these security offices. Bring your college ID card. Each item&rsquo;s page tells you which office has it.
          </p>
        </div>
        <div className="mt-8">
          <CollectionPoints />
        </div>
      </section>

      {/* How it works, for both sides */}
      <section id="how" aria-labelledby="how-title" className="scroll-mt-28">
        <div className="max-w-2xl">
          <h2 id="how-title" className="text-3xl sm:text-[2.3rem]">
            How it works
          </h2>
          <p className="mt-2 text-muted">Every item passes through campus security, and every step is recorded.</p>
        </div>
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <Steps
            title="If you found something"
            steps={FOUND_STEPS}
            action={
              <ButtonLink href="/report" variant="primary">
                Report a found item
              </ButtonLink>
            }
          />
          <Steps
            title="If you lost something"
            steps={LOST_STEPS}
            action={
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/board" variant="primary">
                  Browse found items
                </ButtonLink>
                <ButtonLink href="/lost/new" variant="ghost">
                  Report a lost item
                </ButtonLink>
              </div>
            }
          />
        </div>
      </section>

      {/* Before it's lost, and privacy */}
      <section className="grid gap-5 lg:grid-cols-[1.15fr_1fr] [&>*]:min-w-0">
        <div className="grid items-center gap-8 overflow-hidden rounded-xl bg-ink p-7 text-paper sm:grid-cols-[1fr_auto] sm:p-10 dark:bg-[#0a101c] dark:text-ink">
          <div>
            <h2 className="text-[1.9rem]">Get it back faster next time</h2>
            <p className="mt-3 max-w-md opacity-80">
              Register your bag, laptop or bottle and print its QR sticker. Whoever finds it scans the sticker, and you hear about it straight away.
            </p>
            <Link
              href="/belongings"
              className="mt-7 inline-flex min-h-11 items-center rounded-lg bg-signal px-5 font-semibold text-[#13213c] hover:bg-[color-mix(in_srgb,var(--signal)_88%,white)]"
            >
              Make a sticker
            </Link>
          </div>
          {/* the sticker itself */}
          <div className="mx-auto w-40 rotate-[3deg] rounded-lg bg-white p-3 text-[#13213c] shadow-[var(--shadow-lg)] sm:mx-0" aria-hidden>
            <svg viewBox="0 0 21 21" className="w-full" shapeRendering="crispEdges">
              {QR.map(([x, y], i) => (
                <rect key={i} x={x} y={y} width="1" height="1" fill="#13213c" />
              ))}
            </svg>
            <p className="mt-2 text-center text-[11px] font-semibold leading-tight">If found, scan me</p>
            <p className="tabular text-center text-[10px] text-[#5a657a]">T4K7PQR</p>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-card p-7 sm:p-10">
          <h2 className="text-[1.9rem]">What others can see</h2>
          <dl className="mt-6 space-y-5">
            <div className="border-l-[3px] border-brand pl-4">
              <dt className="font-semibold">On the public list</dt>
              <dd className="mt-0.5 text-muted">A photo, the type of item, its colour, where and when it was found, and which office has it.</dd>
            </div>
            <div className="border-l-[3px] border-signal pl-4">
              <dt className="font-semibold">Kept private and encrypted</dt>
              <dd className="mt-0.5 text-muted">The details only the owner would know, who found it, and who collected it. ID cards and wallets are never photographed publicly.</dd>
            </div>
          </dl>
          <Link href="/privacy" className="mt-6 inline-block text-sm font-semibold text-brand hover:underline">
            Read how your data is handled
          </Link>
        </div>
      </section>
    </div>
  );
}

/* A fixed decorative QR pattern for the sticker illustration (finder patterns plus a few modules). */
const QR: [number, number][] = (() => {
  const cells: [number, number][] = [];
  const finder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6;
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (edge || core) cells.push([ox + x, oy + y]);
      }
  };
  finder(0, 0);
  finder(14, 0);
  finder(0, 14);
  const seed = "1011001110100101101011100101011010011101001011010110100111010010110101101001110100101101";
  let k = 0;
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++) {
      const inFinder = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
      if (inFinder) continue;
      if (seed[k++ % seed.length] === "1" && (x + y) % 3 !== 0) cells.push([x, y]);
    }
  return cells;
})();
