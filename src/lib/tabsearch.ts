const LEAF = ".assumed li, .tile, .field, .q, .line, .app, .check, .notes-field, .effect, .differs, details.adv, .empty, .needs, .refine-body > .hint, .refine-body > .row";
const SKIP = new Set(["DATALIST", "SCRIPT", "STYLE"]);
const HEAD = "summary, header, .card-head";

export function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof HTMLElement) || SKIP.has(node.tagName)) return "";
  if (node.tagName === "SELECT") {
    return Array.from((node as HTMLSelectElement).selectedOptions).map((o) => o.textContent).join(" ");
  }
  let out = [node.title, node.getAttribute("aria-label")].filter(Boolean).join(" ");
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
    out += " " + node.value + " " + (node.placeholder ?? "");
    return out;
  }
  node.childNodes.forEach((c) => {
    out += " " + textOf(c);
  });
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

export function matches(text: string, terms: string[]): boolean {
  const t = norm(text);
  return terms.every((w) => t.includes(w));
}

const wasOpen = new WeakMap<HTMLDetailsElement, boolean>();

export function clearSearch(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-s]").forEach((el) => {
    el.removeAttribute("data-s");
    if (el instanceof HTMLDetailsElement && wasOpen.has(el)) {
      el.open = wasOpen.get(el)!;
      wasOpen.delete(el);
    }
  });
  Array.from(root.children).forEach((c) => ((c as HTMLElement).style.order = ""));
}

export function runSearch(root: HTMLElement, query: string): number {
  const terms = norm(query).trim().split(" ").filter(Boolean);
  if (!terms.length) {
    clearSearch(root);
    return 0;
  }
  const active = document.activeElement;
  let total = 0;

  const walk = (el: HTMLElement, ctx: string): number => {
    if (SKIP.has(el.tagName)) return 0;
    if (el.matches(LEAF)) {
      const hit = matches(textOf(el) + " " + ctx, terms) || el.contains(active);
      el.dataset.s = hit ? "hit" : "miss";
      return hit ? 1 : 0;
    }
    if (el.matches(HEAD)) return 0;
    let here = ctx;
    const head = Array.from(el.children).find((c) => c.matches(HEAD));
    if (head) here += " " + textOf(head);
    let hits = 0;
    const kids = Array.from(el.children) as HTMLElement[];
    kids.forEach((k) => (hits += walk(k, here)));
    if (hits > 0) {
      el.dataset.s = "path";
      kids.forEach((k) => {
        if (!k.dataset.s) k.dataset.s = k.matches(HEAD) ? "path" : "miss";
      });
      if (el instanceof HTMLDetailsElement) {
        if (!wasOpen.has(el)) wasOpen.set(el, el.open);
        el.open = true;
      }
    } else {
      el.dataset.s = "miss";
    }
    return hits;
  };

  const ranks = Array.from(root.children).map((c) => {
    const el = c as HTMLElement;
    if (el.dataset.role === "search") return { el, n: 0 };
    return { el, n: walk(el, "") };
  });
  ranks.forEach(({ el, n }) => {
    total += n;
    if (el.dataset.role === "search") return;
    el.style.order = n > 0 ? String(-n) : "";
    if (n === 0) el.dataset.s = "miss";
  });
  return total;
}
