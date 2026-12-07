import { describe, expect, it } from "vitest";
import { bingResults, parseSearch } from "./websearch";

const files = import.meta.glob("./__fixtures__/search/*.txt", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const load = (f: string) => files[`./__fixtures__/search/${f}.txt`];

describe("web search parsing", () => {
  it("reads address, phone, name and domain from search results", () => {
    const q = parseSearch(load("Qantas"), "Qantas");
    expect(q.address).toBe("10 Bourke Road, Mascot NSW 2020 Australia");
    expect(q.phone).toBe("+61 2 9691 3636");
    expect(q.officialName).toBe("Qantas Airways Ltd");
    expect(q.country).toBe("Australia");
    expect(q.domain).toBe("qantas.com");
  });

  it("handles a university whose domain does not contain its full name", () => {
    const o = parseSearch(load("University_of_Otago"), "University of Otago");
    expect(o.domain).toBe("otago.ac.nz");
    expect(o.address).toContain("362 Leith Street");
    expect(o.country).toBe("New Zealand");
    expect(o.officialName).not.toMatch(/holdings/i);
  });

  it("reads a US headquarters", () => {
    const s = parseSearch(load("SailPoint"), "SailPoint");
    expect(s.address).toBe("11120 Four Points Drive, Suite 100, Austin, TX 78726");
    expect(s.country).toBe("United States");
    expect(s.domain).toBe("sailpoint.com");
  });

  it("copes with a name that carries a state suffix", () => {
    const w = parseSearch(load("Water_Corporation_WA"), "Water Corporation WA");
    expect(w.domain).toBe("watercorporation.com.au");
    expect(w.phone).toBe("(08) 9420 2555");
    expect(w.address).toContain("629 Newcastle St");
  });

  it("returns nothing for unrelated text", () => {
    const n = parseSearch("No results found.", "Zzzxq");
    expect(n.address + n.phone + n.domain).toBe("");
  });
});

describe("search result pages", () => {
  it("reads the real address, title and snippet from Bing results", () => {
    const html = `<ol><li class="b_algo" iid="1"><h2><a href="https://www.bing.com/ck/a?!&amp;&amp;p=abc&amp;u=a1aHR0cHM6Ly93d3cuYnVubmluZ3MuY28ubnovaG9tZQ&amp;ntb=1">Bunnings Warehouse &amp; Trade</a></h2><div class="b_caption"><p>Home improvement, New Zealand.</p></div></li>
      <li class="b_algo" iid="2"><h2><a href="https://example.org/page">Other</a></h2><p>Another result</p></li></ol>`;
    const r = bingResults(html);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ host: "www.bunnings.co.nz", title: "Bunnings Warehouse & Trade", snippet: "Home improvement, New Zealand." });
    expect(r[1].host).toBe("example.org");
  });
});
