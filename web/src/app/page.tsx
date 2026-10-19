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
  { who: "Found by a student", where: "CSE Block, 2nd floor", time: "10:42" },
  { who: "Received by officer", where: "Academic Zone Security Desk", time: "11:05" },
  { who: "Stored", where: "Shelf B, bin 12", time: "11:06" },
  { who: "Handed to verified owner", where: "Same desk, OTP confirmed", time: "16:20" },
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
          <h1 className="mt-6 text-[2.6rem] font-extrabold sm:text-[4.4rem]">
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

        <TiltStage className="mx-auto w-full max-w-md py-10">
          {/* back layer: glass office card */}
          <div
            className="glass absolute -left-6 -top-6 w-64 rounded-[26px] p-5"
            style={{ transform: "translateZ(-70px)" }}
            aria-hidden
          >
            <p className="text-sm text-muted">Collect from</p>
            <p className="font-display text-lg font-bold">Academic Zone Security Desk</p>
            <p className="mt-2 text-sm text-muted">Admin Block, room G-04. Open 09:00 to 17:30</p>
          </div>

          {/* middle layer: skeuomorphic tag */}
          <div className="relative ml-auto mt-44 w-[78%]" style={{ transform: "translateZ(40px)" }}>
            <ClaimTag refCode="LF-2610-0042" title="Black backpack" status="In custody" withString>
              <p>Found at CSE Block, 2nd floor near the lift</p>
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
        <h2 id="how" className="text-4xl font-extrabold">
          How an item gets back to its owner
        </h2>
        <div className="bento mt-8 lg:grid-rows-[auto_auto]">
          {/* steps: wide tile */}
          <div className="glass p-6 sm:col-span-2 sm:p-8 lg:col-span-2 lg:row-span-2">
            <ol className="space-y-6">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="clay tabular grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-signal font-display text-lg font-extrabold text-[#16213e]">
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
    </div>
  );
}
