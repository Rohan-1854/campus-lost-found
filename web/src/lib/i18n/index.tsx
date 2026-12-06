"use client";

/**
 * English / Hindi for the screens students use. Text is written in English in the code; the Hindi
 * dictionary (hi.ts) maps each English sentence to Hindi. Anything not in the dictionary stays in
 * English, so a missing translation never breaks a page.
 *
 *   const t = useT();  t("Found items")  t("Hi, {name}", { name })
 *   <T>Found items</T>   (works inside server components too)
 *
 * The choice is kept in this browser (localStorage) and in a cookie for next time.
 *
 * Most screens are written in plain English JSX. When Hindi is chosen, PageTranslator swaps the
 * English text on the page for its Hindi entry as it appears (and swaps it back for English). It only
 * changes text and a few attributes, never the page structure, and does nothing at all in English.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { hi, hiPatterns } from "./hi";

export type Lang = "en" | "hi";
const KEY = "lf_lang";

type Vars = Record<string, string | number>;
type TFn = (text: string, vars?: Vars) => string;

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: TFn }>({
  lang: "en",
  setLang: () => {},
  t: (s, v) => fill(s, v),
});

function fill(s: string, vars?: Vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Hindi for one piece of English text, or null if there is none. */
export function toHindi(text: string): string | null {
  const key = text.trim();
  if (!key || !/[A-Za-z]/.test(key)) return null;
  let out = hi[key] ?? null;
  if (out === null) {
    for (const [re, fn] of hiPatterns) {
      const m = re.exec(key);
      if (m) {
        out = fn(...m);
        break;
      }
    }
  }
  if (out === null) return null;
  // Keep the spaces around the text (they separate it from links and bold words next to it).
  const lead = text.match(/^\s*/)![0];
  const trail = text.match(/\s*$/)![0];
  return lead + out + trail;
}

export function translate(lang: Lang, text: string, vars?: Vars) {
  return fill(lang === "hi" ? (toHindi(text) ?? text) : text, vars);
}

const ATTRS = ["placeholder", "aria-label", "title", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "NOSCRIPT"]);

/**
 * Swaps English text on the page for Hindi while `on`, and back when turned off. Remembers each
 * piece's English so React's own updates (new English text) are picked up and translated too.
 */
function usePageTranslator(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const english = new WeakMap<Node, string>(); // text node -> its English
    const shown = new WeakMap<Node, string>(); // text node -> the Hindi we put there
    const attrEnglish = new WeakMap<Element, Record<string, string>>();
    const touchedText = new Set<Text>();
    const touchedEls = new Set<Element>();

    const skip = (el: Element | null) => {
      for (let e = el; e; e = e.parentElement) {
        if (SKIP.has(e.tagName) || e.getAttribute("translate") === "no" || (e as HTMLElement).isContentEditable) return true;
      }
      return false;
    };

    const doText = (n: Text) => {
      const now = n.nodeValue ?? "";
      if (shown.get(n) === now) return; // our own Hindi
      const hindi = toHindi(now);
      if (hindi === null || skip(n.parentElement)) return;
      english.set(n, now);
      shown.set(n, hindi);
      touchedText.add(n);
      n.nodeValue = hindi;
    };

    const doAttrs = (el: Element) => {
      if (skip(el)) return;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const saved = attrEnglish.get(el) ?? {};
        if (saved[`hi:${a}`] === v) continue; // our own Hindi
        const hindi = toHindi(v);
        if (hindi === null) continue;
        saved[a] = v;
        saved[`hi:${a}`] = hindi;
        attrEnglish.set(el, saved);
        touchedEls.add(el);
        el.setAttribute(a, hindi);
      }
    };

    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      doAttrs(root as Element);
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
        else doAttrs(n as Element);
      }
    };

    // Wait until React has finished attaching to the server-rendered page before changing anything.
    let observer: MutationObserver | null = null;
    const englishTitle = document.title;
    const start = window.setTimeout(() => {
      walk(document.body);
      document.title = toHindi(document.title)?.trim() ?? document.title;
      observer = new MutationObserver((records) => {
        for (const r of records) {
          if (r.type === "characterData") doText(r.target as Text);
          else if (r.type === "attributes") doAttrs(r.target as Element);
          else r.addedNodes.forEach(walk);
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    }, 50);

    return () => {
      window.clearTimeout(start);
      observer?.disconnect();
      // Back to English
      if (document.title !== englishTitle && toHindi(englishTitle)?.trim() === document.title) document.title = englishTitle;
      touchedText.forEach((n) => {
        if (n.isConnected && shown.get(n) === n.nodeValue) n.nodeValue = english.get(n) ?? n.nodeValue;
      });
      touchedEls.forEach((el) => {
        const saved = attrEnglish.get(el);
        if (!saved || !el.isConnected) return;
        for (const a of ATTRS) if (saved[a] && el.getAttribute(a) === saved[`hi:${a}`]) el.setAttribute(a, saved[a]);
      });
    };
  }, [on]);
}

export function LangProvider({ children }: { children: React.ReactNode }) {
  // The first render is always English (it matches the server); the saved choice applies right after.
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "hi" || saved === "en") setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem(KEY, l);
    document.cookie = `${KEY}=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  usePageTranslator(lang === "hi");
  const t = useCallback<TFn>((text, vars) => translate(lang, text, vars), [lang]);
  return <LangContext.Provider value={{ lang, setLang, t }}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
export const useT = () => useContext(LangContext).t;

/** Translated text, for use anywhere (also inside server components). */
export function T({ children, vars }: { children: string; vars?: Vars }) {
  return <>{useT()(children, vars)}</>;
}

/** "English | हिंदी" switch for the header. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <div className={`inline-flex items-center gap-1 ${className}`} role="group" aria-label="Language / भाषा">
      {(["en", "hi"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`rounded px-1.5 py-0.5 ${lang === l ? "font-bold underline underline-offset-4" : "opacity-80 hover:opacity-100"}`}
        >
          {l === "en" ? "English" : "हिंदी"}
        </button>
      ))}
    </div>
  );
}
