import { ApiStatus } from "@/components/ApiStatus";
import { GenerateForm } from "@/components/GenerateForm";

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_0%,rgba(26,107,122,0.22),transparent_50%),radial-gradient(ellipse_at_85%_20%,rgba(15,28,36,0.08),transparent_45%),linear-gradient(165deg,var(--canvas)_0%,var(--canvas-deep)_100%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-24 top-16 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(26,107,122,0.18),transparent_70%)] blur-2xl"
        aria-hidden
      />

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-16 sm:px-10 sm:py-20">
        <p className="font-display text-5xl leading-none text-[var(--ink)] sm:text-6xl md:text-7xl">
          Study Radio
        </p>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-[var(--muted)] sm:text-xl">
          Dual-host Cantonese study shows from your notes — upload a file or
          paste text to generate a script and audio.
        </p>
        <ApiStatus />
        <GenerateForm />
      </main>
    </div>
  );
}
