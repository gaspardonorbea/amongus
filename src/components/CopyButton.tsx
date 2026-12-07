import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ text, label, className = "btn btn-ghost btn-sm" }: {
  text: string;
  label: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // Fallback for browsers that block the async clipboard API.
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      setState(ok ? "copied" : "failed");
    }
    setTimeout(() => setState("idle"), 2200);
  }
  return (
    <button type="button" onClick={copy} className={className} aria-live="polite">
      {state === "copied" ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
      {state === "copied" ? "Gekopieerd!" : state === "failed" ? "Kopiëren mislukt: selecteer het zelf" : label}
    </button>
  );
}
