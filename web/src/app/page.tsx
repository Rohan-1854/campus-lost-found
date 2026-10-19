import { ButtonLink } from "@/components/ui";
import { ClaimTag } from "@/components/ClaimTag";

const steps = [
  {
    title: "Report what you found",
    body: "Take a photo of the item and the spot, pick the block, and note one detail only the owner would know.",
  },
  {
    title: "Hand it to security",
    body: "The app points you to the nearest security office. The officer logs it in and stores it.",
  },
  {
    title: "The owner books a visit",
    body: "Owners spot their item on the board and pick a time slot at that office.",
  },
  {
    title: "Verified handover",
    body: "The officer checks the hidden details, records the visit and hands the item back.",
  },
];

export default function Home() {
  return (
    <div className="space-y-16 sm:space-y-24">
      <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <h1 className="text-[2.4rem] font-extrabold sm:text-6xl">
            Lost something on campus? It&rsquo;s probably waiting at a security desk.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            One place for every found item across all blocks, hostels, messes, parks and parking. Owners get
            their things back only after proving it&rsquo;s theirs.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/board" variant="signal">
              Browse found items
            </ButtonLink>
            <ButtonLink href="/report" variant="ghost">
              I found something
            </ButtonLink>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-sm" aria-hidden>
          <div className="absolute -right-3 top-6 w-full rotate-3 opacity-60">
            <ClaimTag refCode="LF-2610-0041" title="Blue water bottle" status="Returned" tone="returned">
              Found at Food Court 1
            </ClaimTag>
          </div>
          <div className="relative -rotate-2">
            <ClaimTag refCode="LF-2610-0042" title="Black backpack" status="In custody">
              <p>Found at CSE Block, 2nd floor near the lift</p>
              <p className="mt-2 font-semibold text-ink">Collect from Academic Zone Security Desk</p>
              <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs">
                Contents and markings are hidden. You&rsquo;ll be asked about them at the desk.
              </p>
            </ClaimTag>
          </div>
        </div>
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="text-3xl font-bold">
          How an item gets back to its owner
        </h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="border-t-2 border-ink pt-4">
              <span className="tabular font-display text-3xl font-extrabold text-signal-deep">{i + 1}</span>
              <h3 className="mt-2 text-lg font-bold">{s.title}</h3>
              <p className="mt-1 text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-6 rounded-3xl bg-ink p-7 text-paper sm:p-10 lg:grid-cols-2">
        <h2 className="text-3xl font-bold">What other people can see, and what they can&rsquo;t</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-signal">Shown on the board</p>
            <p className="mt-1 opacity-85">Item photo, type, colour, the block it was found in, the date, and where to collect it.</p>
          </div>
          <div>
            <p className="font-semibold text-signal">Kept private</p>
            <p className="mt-1 opacity-85">
              Hidden details for verification, who found it, and the owner&rsquo;s visit record. Only security and
              admin can open these, and they&rsquo;re stored encrypted.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
