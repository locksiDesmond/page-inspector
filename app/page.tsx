"use client";

import { type FormEvent, useState } from "react";
import type { PageReport } from "@/lib/analyze";
import { getFlags } from "@/lib/flags";
import styles from "./page.module.css";

type Result = PageReport & { url: string };

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; result: Result }
  | { status: "error"; message: string };

export default function Home() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const loading = state.status === "loading";

  async function inspect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState({ status: "loading" });

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await response.json();
      setState(
        response.ok
          ? { status: "done", result: data }
          : { status: "error", message: data.error.message },
      );
    } catch {
      setState({ status: "error", message: "Something went wrong. Try again." });
    }
  }

  return (
    <>
      <header className={styles.header}>
        <span className={styles.wordmark}>Page Inspector</span>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <h1>Inspect any page</h1>
          <p>See the title, meta description, H1 count and word count of any URL.</p>

          <form className={styles.search} onSubmit={inspect}>
            <SearchIcon />
            <label htmlFor="url" className={styles.srOnly}>
              Page URL
            </label>
            {/* type="text", not "url": the browser would reject "example.com" without https:// */}
            <input
              id="url"
              type="text"
              inputMode="url"
              autoComplete="url"
              placeholder="Paste a URL…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className={styles.input}
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className={styles.button}
            >
              {loading ? "Inspecting…" : "Inspect"}
            </button>
          </form>
        </section>

        <section aria-live="polite">
          {state.status === "loading" && <Spinner />}
          {state.status === "error" && (
            <p role="alert" className={styles.error}>
              {state.message}
            </p>
          )}
          {state.status === "done" && <ResultCard result={state.result} />}
        </section>
      </main>
    </>
  );
}

function SearchIcon() {
  return (
    <svg className={styles.searchIcon} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Spinner() {
  return (
    <div className={styles.spinner} role="status">
      <span className={styles.srOnly}>Inspecting…</span>
    </div>
  );
}

function ResultCard({ result }: { result: Result }) {
  const host = new URL(result.url).hostname.replace(/^www\./, "");
  const flags = getFlags(result);

  return (
    <article className={styles.card}>
      <a href={result.url} target="_blank" rel="noreferrer" className={styles.source}>
        <span className={styles.badge} aria-hidden="true">
          {host[0]?.toUpperCase()}
        </span>
        {host}
      </a>

      <h2 className={result.title ? styles.title : styles.titleMissing}>
        {result.title ?? "No title tag"}
      </h2>
      <p className={result.description ? styles.description : styles.descriptionMissing}>
        {result.description ?? "No meta description"}
      </p>

      <dl className={styles.stats}>
        <div>
          <dt>H1 headings</dt>
          <dd>{result.h1Count}</dd>
        </div>
        <div>
          <dt>Words</dt>
          <dd>{result.wordCount.toLocaleString()}</dd>
        </div>
      </dl>

      {flags.length > 0 && (
        <div className={styles.notes}>
          <h3>SEO notes</h3>
          <ul>
            {flags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
