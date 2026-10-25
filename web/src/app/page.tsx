import { ButtonLink } from "@/components/ui";
import { ClaimTag } from "@/components/ClaimTag";
import { TiltStage } from "@/components/TiltStage";

const steps = [
  { title: "Report what you found", body: "Photo of the item and the spot, the block, and one detail only the owner would know." },
  { title: "Hand it to security", body: "The app points you to the nearest office. The officer logs it in." },
  { title: "Owner books a visit", body: "They spot it on the board and pick a time slot at that office." },
  { title: "Verified handover", body: "The officer checks the hidden details and records who collected it." },
];

const custody = [
  { who: "Found by a student", where: "Block 34, 2nd floor", time: "10:42" },
  { who: "Received by officer", where: "Central Library Security Office", time: "11:05" },
  { who: "Stored", where: "Shelf B, bin 12", time: "11:06" },
  { who: "Handed to verified owner", where: "Same desk, OTP confirmed", time: "16:20" },
];

const features = [
  {
    title: "Live on every screen",
    body: "The desk sees an item coming the moment it's reported. Finders and owners see each step as it happens.",
    icon: "M3 12h4l3-8 4 16 3-8h4",
  },
  {
    title: "Scan, don't type",
    body: "QR codes on the finder's phone and the owner's visit ticket open the right record at the desk.",
    icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z",
  },
  {
    title: "Stickers for your things",
    body: "Register a bag or laptop and stick on its QR code. Whoever finds it can tell you in a minute.",
    icon: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  },
  {
    title: "Matches by photo",
    body: "Found items are compared with lost reports by type, words, colour, place, time and the photos themselves.",
    icon: "M21 21l-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z",
  },
];

export default function Home() {
  return (
    <div className="space-y-20 sm:space-y-28">
      {/* Maximal hero: big type, layered spatial cards */}
      <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="glass inline-flex rounded-full px-4 py-1.5 text-sm font-semibold">
            For every block, hostel, mess, park and parking on campus
          </p>
          <h1 className="mt-6 text-[2.4rem] font-bold leading-[1.08] sm:text-[3.5rem]">
            Lost something? It&rsquo;s probably waiting at a security desk.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted">
            Found items are logged, stored and returned only to the person who can prove they own them.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <ButtonLink href="/board" variant="signal" className="px-7 py-3.5 text-base">
              Browse found items
            </ButtonLink>
            <ButtonLink href="/report" variant="ghost">
              I found something
            </ButtonLink>
          </div>
        </div>

        <TiltStage className="mx-auto w-full max-w-md pb-14">
          {/* back layer: glass office card */}
          <div
            className="glass relative w-64 rounded-2xl p-5"
            style={{ transform: "translateZ(-70px)" }}
            aria-hidden
          >
            <p className="text-sm text-muted">Collect from</p>
            <p className="font-display text-lg font-bold">Central Library Security Office</p>
            <p className="mt-2 text-sm text-muted">Next to the Central Library. Open 09:00 to 17:30</p>
          </div>

          {/* middle layer: skeuomorphic tag */}
          <div className="relative ml-auto -mt-6 w-[78%]" style={{ transform: "translateZ(40px)" }}>
            <ClaimTag refCode="LF-2610-0042" title="Black backpack" status="In custody" withString>
              <p>Found at Block 34, 2nd floor near the lift</p>
              <p className="mt-3 rounded-lg bg-[#16213e]/[0.06] px-3 py-2 text-xs">
                Contents and markings are hidden. You&rsquo;ll be asked about them at the desk.
              </p>
            </ClaimTag>
          </div>

          {/* front layer: liquid glass verification chip */}
          <div
            className="liquid absolute -bottom-6 -right-2 flex items-center gap-3 rounded-full py-2.5 pl-3 pr-5"
            style={{ transform: "translateZ(120px)" }}
            aria-hidden
          >
            <span className="clay grid h-9 w-9 place-items-center rounded-full bg-[#1e7f55] text-white">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-sm font-bold">Owner verified, OTP confirmed</span>
          </div>
        </TiltStage>
      </section>

      {/* Bento grid */}
      <section aria-labelledby="how">
        <h2 id="how" className="text-3xl font-bold">
          How an item gets back to its owner
        </h2>
        <div className="bento mt-8 lg:grid-rows-[auto_auto]">
          {/* steps: wide tile */}
          <div className="glass p-6 sm:col-span-2 sm:p-8 lg:col-span-2 lg:row-span-2">
            <ol className="space-y-6">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="clay tabular grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-signal font-display text-lg font-bold text-[#16213e]">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{s.title}</h3>
                    <p className="text-muted">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* privacy: ink tile */}
          <div className="bg-[#16213e] p-6 text-[#eceff5] sm:p-7 lg:col-span-2">
            <h3 className="text-2xl font-bold">What others see, and what they don&rsquo;t</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="font-semibold text-[#ffc72c]">On the board</p>
                <p className="mt-1 text-sm opacity-85">Photo, type, colour, block, date, where to collect.</p>
              </div>
              <div>
                <p className="font-semibold text-[#ffc72c]">Private, encrypted</p>
                <p className="mt-1 text-sm opacity-85">Hidden details, who found it, and the owner&rsquo;s visit record.</p>
              </div>
            </div>
          </div>

          {/* booking: neumorphic tile */}
          <div className="neu-raised p-6">
            <h3 className="text-xl font-bold">Book a time, skip the queue</h3>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm font-semibold" aria-hidden>
              {["10:00", "10:15", "10:30", "10:45", "11:00", "11:15"].map((t, i) => (
                <span key={t} className={`tabular rounded-xl py-2 ${i === 2 ? "clay bg-ink text-paper" : "neu-inset"}`}>
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* brutal tile */}
          <div className="brutal flex flex-col justify-between bg-signal p-6 text-[#16213e]">
            <h3 className="text-xl font-bold">Found something right now?</h3>
            <a href="/report" className="mt-4 font-bold underline decoration-2 underline-offset-4">
              Report it in under a minute
            </a>
          </div>

          {/* custody chain: full-width glass */}
          <div className="glass p-6 sm:col-span-2 sm:p-8 lg:col-span-4">
            <h3 className="text-2xl font-bold">Every hand it passed through, on record</h3>
            <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {custody.map((c, i) => (
                <li key={c.who} className="relative border-l-2 border-ink/20 pl-4">
                  <span className={`absolute -left-[7px] top-1 h-3 w-3 rounded-full ${i === custody.length - 1 ? "bg-[#1e7f55]" : "bg-signal-deep"}`} />
                  <p className="tabular text-sm text-muted">{c.time}</p>
                  <p className="font-semibold">{c.who}</p>
                  <p className="text-sm text-muted">{c.where}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section aria-labelledby="features">
        <h2 id="features" className="text-3xl font-bold">
          Built for a 600-acre campus
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <li key={f.title} className="glass rounded-2xl p-5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-info-bg text-brand" aria-hidden>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={f.icon} />
                </svg>
              </span>
              <h3 className="mt-4 text-lg">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
