"use client";

import { useEffect, useRef, useState } from "react";

type Lookup = { tool: string; input: Record<string, unknown> };
type Turn = { question: string; answer?: string; lookups?: Lookup[]; error?: string };

const EXAMPLES = ["What was net revenue last month?", "Which products sold most in the last 30 days?", "How much did we spend on Meta last week, and what did Meta report back?"];

export function AskBox({ initial }: { initial?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const started = useRef(false);
  useEffect(() => {
    // A question handed over from the search box (Ctrl K) is asked once, as the screen opens.
    if (initial && !started.current) {
      started.current = true;
      void ask(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setText("");
    setTurns((t) => [...t, { question: q }]);
    let turn: Turn;
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }) });
      const data = (await res.json()) as { answer?: string; lookups?: Lookup[]; error?: string };
      turn = res.ok ? { question: q, answer: data.answer, lookups: data.lookups } : { question: q, error: data.error ?? "Something went wrong." };
    } catch {
      turn = { question: q, error: "Couldn't reach the app. Try again." };
    }
    setTurns((t) => [...t.slice(0, -1), turn]);
    setBusy(false);
  }

  return (
    <div className="max-w-3xl space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ask about your sales, products or ad spend" aria-label="Your question"
          className="min-w-0 flex-1 rounded-lg border border-line-strong bg-page px-3 py-2 text-sm" />
        <button type="submit" disabled={busy || !text.trim()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-page disabled:opacity-50">{busy ? "Looking…" : "Ask"}</button>
      </form>
      {turns.length === 0 && (
        <ul className="space-y-1 text-sm text-ink-2">
          {EXAMPLES.map((e) => (<li key={e}><button type="button" className="underline" onClick={() => void ask(e)}>{e}</button></li>))}
        </ul>
      )}
      {turns.map((t, i) => (
        <section key={i} className="rounded-lg border border-line-strong p-4" aria-live="polite">
          <p className="text-sm font-medium">{t.question}</p>
          {!t.answer && !t.error && <p className="mt-2 text-sm text-ink-2">Looking up your figures…</p>}
          {t.error && <p className="mt-2 text-sm text-critical">{t.error}</p>}
          {t.answer && <p className="mt-2 whitespace-pre-wrap text-sm">{t.answer}</p>}
          {t.lookups && t.lookups.length > 0 && (
            <details className="mt-3 text-xs text-muted">
              <summary>Figures looked up ({t.lookups.length})</summary>
              <ul className="mt-1 space-y-0.5">{t.lookups.map((l, j) => (<li key={j}>{l.tool} {JSON.stringify(l.input)}</li>))}</ul>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}
