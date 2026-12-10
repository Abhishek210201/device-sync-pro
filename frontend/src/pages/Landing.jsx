import { Link } from "react-router-dom";
import { ArrowRight, Clock, Flame, Lock, QrCode, Share2, ShieldCheck, Smartphone, UserCheck, Users, WifiOff, Image as ImageIcon, Send } from "lucide-react";
import { Button } from "../components/ui.jsx";

const FEATURES = [
  { icon: Users, title: "Groups with a host", text: "Create a group with a name and optional password. Approve who joins, remove anyone, or lock the group." },
  { icon: Send, title: "Send to everyone, or one person", text: "Share with the whole group, or send privately to one member's device." },
  { icon: Flame, title: "One-time files", text: "Mark a file as one-time. It is deleted after the first download." },
  { icon: ImageIcon, title: "Photos and videos in chat", text: "Images and videos preview inside the conversation. Drop several files at once." },
  { icon: QrCode, title: "Join in one scan", text: "Share an invite link or QR code. The code is filled in for you." },
  { icon: WifiOff, title: "Works with patchy internet", text: "Text, links and clipboard content queue while you are offline and send on reconnect." },
];

const STEPS = [
  { n: "1", title: "Sign in with your email", text: "We send a 6-digit code. No password to remember." },
  { n: "2", title: "Create or join a group", text: "Name it, add a password if you want, and share the code or QR." },
  { n: "3", title: "Send and receive", text: "Files, links and messages reach the people in your group instantly." },
];

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-brand-100 via-white to-slate-100" />
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink-900">Goa trip 2026</p>
            <p className="text-xs text-ink-500">4 of 8 devices · Host</p>
          </div>
          <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs tracking-widest text-ink-700">482 915</span>
        </div>
        <div className="space-y-3 bg-canvas/60 p-4">
          <div className="flex justify-start"><div className="max-w-[80%] rounded-2xl rounded-bl-sm border border-line bg-white px-3.5 py-2 text-sm text-ink-900 shadow-card">Booked the room for Friday. Sending the map.</div></div>
          <div className="flex justify-start">
            <div className="w-56 overflow-hidden rounded-xl border border-line bg-white shadow-card">
              <div className="flex h-24 items-center justify-center bg-gradient-to-br from-sky-200 to-emerald-200"><ImageIcon className="h-6 w-6 text-white" /></div>
              <div className="px-3 py-2 text-xs text-ink-600">beach-map.jpg · 2.1 MB</div>
            </div>
          </div>
          <div className="flex justify-end"><div className="max-w-[80%] rounded-2xl rounded-br-sm bg-brand-600 px-3.5 py-2 text-sm text-white shadow-card">Perfect. Passes are one-time, I'll send them privately.</div></div>
          <div className="flex justify-end"><span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-700"><Flame className="h-3 w-3" /> One-time file sent</span></div>
        </div>
        <div className="flex items-center gap-2 border-t border-line px-4 py-3 text-xs text-ink-500">
          <Lock className="h-3.5 w-3.5" /> Join requests need your approval
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white"><Share2 className="h-4 w-4" aria-hidden /></span>
            <span className="text-sm font-semibold text-ink-900">Device Sync Pro</span>
          </Link>
          <nav className="flex items-center gap-1" aria-label="Primary">
            <a href="#features" className="hidden rounded-lg px-3 py-2 text-sm text-ink-600 hover:bg-slate-100 hover:text-ink-900 sm:inline-block">Features</a>
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-sm text-ink-600 hover:bg-slate-100 hover:text-ink-900 sm:inline-block">How it works</a>
            <Link to="/login"><Button variant="ghost" size="sm">Sign in</Button></Link>
            <Link to="/login"><Button size="sm">Get started</Button></Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-2 lg:pt-24">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700">
            <Lock className="h-3.5 w-3.5" aria-hidden /> Private groups, no sign-up password
          </p>
          <h1 className="mt-6 text-4xl font-semibold leading-[1.1] tracking-tight text-ink-900 sm:text-5xl">
            Send anything between your devices, and to the people you choose.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-500">
            Create a group, share a code, and move photos, videos, files and links in real time. You decide who joins, and you can make any file disappear after one download.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link to="/login"><Button size="lg" className="gap-2">Start for free <ArrowRight className="h-4 w-4" aria-hidden /></Button></Link>
            <a href="#how"><Button size="lg" variant="secondary">See how it works</Button></a>
          </div>
          <ul className="mt-10 grid gap-3 text-sm text-ink-600 sm:grid-cols-2">
            <li className="flex items-center gap-2"><UserCheck className="h-4 w-4 text-brand-600" aria-hidden /> Host approves every join</li>
            <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-brand-600" aria-hidden /> Shared files expire automatically</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-600" aria-hidden /> Owner-only private file access</li>
            <li className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-brand-600" aria-hidden /> Works on phone, tablet and desktop</li>
          </ul>
        </div>
        <ProductPreview />
      </section>

      <section id="features" className="border-t border-line bg-canvas">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight text-ink-900">Everything a group needs, nothing it does not.</h2>
            <p className="mt-3 text-ink-500">Built for quick, private sharing with the people around you.</p>
          </div>
          <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="bg-white p-7">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon className="h-5 w-5" aria-hidden /></div>
                <h3 className="mt-5 text-base font-semibold text-ink-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-6 py-24">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.3fr] lg:gap-20">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-ink-900">Up and running in under a minute.</h2>
            <p className="mt-3 text-ink-500">No installs. Open the app in any browser.</p>
          </div>
          <ol className="space-y-10">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-900 text-sm font-semibold text-white">{s.n}</span>
                <div>
                  <h3 className="font-semibold text-ink-900">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-500">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="px-6 pb-24">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-3xl bg-ink-900 px-8 py-14 sm:flex-row sm:items-center sm:px-14">
          <div>
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">Start your first group today.</h2>
            <p className="mt-2 max-w-md text-sm text-ink-400">Sign in with your email. You will get a code in under a minute.</p>
          </div>
          <Link to="/login"><Button size="lg" variant="secondary">Get started</Button></Link>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-8 text-sm text-ink-500 sm:flex-row sm:justify-between">
          <span>Device Sync Pro</span>
          <span>Built with React, Express, MongoDB and Socket.IO</span>
        </div>
      </footer>
    </div>
  );
}
