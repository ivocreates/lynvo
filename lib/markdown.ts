/**
 * Safe, dependency-free Markdown parser shared by every renderer in the app:
 * blog posts, the blog editor preview, letters (editor preview + print/PDF) and
 * HR / legal documents (offer letters, agreements, reports).
 *
 * It produces a plain syntax tree, never HTML. The React renderers in
 * components/ui/markdown.tsx turn the tree into elements, so user text is
 * always escaped by React and no markup in a document can reach the page.
 * Links and images are limited to http(s), mailto/tel and site-relative URLs.
 *
 * Inline emphasis follows the CommonMark delimiter-run rules, so:
 *   **bold**  __bold__  *italic*  _italic_  ***both***  ~~struck~~  `code`
 * nest freely (`**bold *italic* bold**`), `snake_case` and blank lines such
 * as `________` stay literal, and a backslash escapes any marker (`\*`).
 */

export type Inline =
  | { type: "text"; value: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "del"; children: Inline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "image"; src: string; alt: string; title?: string };

/** Returns the URL if it is safe to put in href/src, otherwise null. */
export function safeUrl(url: string): string | null {
  const value = url.trim();
  if (/^https?:\/\//i.test(value) || /^(mailto|tel):/i.test(value)) return value;
  // Site-relative paths only: "//host" and "/\host" are treated as other origins by browsers.
  if (/^\/(?![/\\])/.test(value)) return value;
  return null;
}

/* ------------------------------------------------------------------ inline */

type DelimChar = "*" | "_" | "~";
type Delim = { type: "delim"; char: DelimChar; count: number; orig: number; canOpen: boolean; canClose: boolean };
type Pending = { type: "strong" | "em" | "del"; children: Item[] };
type Item = Exclude<Inline, { type: "strong" | "em" | "del" }> | Pending | Delim;

const ESCAPABLE = /[!-/:-@[-`{-~]/;
const WHITESPACE = /\s/u;
const PUNCTUATION = /[!-/:-@[-`{-~\p{P}\p{S}]/u;
// [text](url "title") and ![alt](url "title"); the url may be wrapped in <>.
const LINK = /!?\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>\n]*>|[^\s)]+)(?:\s+"([^"]*)")?\s*\)/y;

const unescape = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, "$1");

export function parseInline(source: string): Inline[] {
  const items: Item[] = [];
  let buffer = "";
  const flushText = () => {
    if (buffer) items.push({ type: "text", value: buffer });
    buffer = "";
  };

  let i = 0;
  while (i < source.length) {
    const ch = source[i];

    // \* \_ \` … → the literal character.
    if (ch === "\\" && i + 1 < source.length && ESCAPABLE.test(source[i + 1])) {
      buffer += source[i + 1];
      i += 2;
      continue;
    }

    // `code` – contents are literal; the closing run must be the same length.
    if (ch === "`") {
      let run = 1;
      while (source[i + run] === "`") run += 1;
      let end = -1;
      for (let j = i + run; j < source.length; ) {
        if (source[j] !== "`") {
          j += 1;
          continue;
        }
        let closing = 1;
        while (source[j + closing] === "`") closing += 1;
        if (closing === run) {
          end = j;
          break;
        }
        j += closing;
      }
      if (end === -1) {
        buffer += "`".repeat(run);
        i += run;
        continue;
      }
      let code = source.slice(i + run, end).replace(/\n/g, " ");
      if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
      flushText();
      items.push({ type: "code", value: code });
      i = end + run;
      continue;
    }

    // [link](url) and ![image](url)
    if (ch === "[" || (ch === "!" && source[i + 1] === "[")) {
      LINK.lastIndex = i;
      const match = LINK.exec(source);
      if (match) {
        flushText();
        const url = match[2].replace(/^<|>$/g, "");
        if (ch === "!") {
          const src = safeUrl(url);
          const alt = unescape(match[1]);
          items.push(src ? { type: "image", src, alt, title: match[3] } : { type: "text", value: alt });
        } else {
          const href = safeUrl(url);
          const children = parseInline(match[1]) as Item[];
          if (href) items.push({ type: "link", href, children: children as Inline[] });
          else items.push(...children);
        }
        i += match[0].length;
        continue;
      }
    }

    // Emphasis delimiter runs: * _ (any length) and ~~ (exactly two).
    if (ch === "*" || ch === "_" || ch === "~") {
      let run = 1;
      while (source[i + run] === ch) run += 1;
      if (ch === "~" && run !== 2) {
        buffer += ch.repeat(run);
        i += run;
        continue;
      }
      const before = i === 0 ? " " : source[i - 1];
      const after = i + run >= source.length ? " " : source[i + run];
      const beforeSpace = WHITESPACE.test(before);
      const afterSpace = WHITESPACE.test(after);
      const beforePunct = PUNCTUATION.test(before);
      const afterPunct = PUNCTUATION.test(after);
      const leftFlanking = !afterSpace && (!afterPunct || beforeSpace || beforePunct);
      const rightFlanking = !beforeSpace && (!beforePunct || afterSpace || afterPunct);
      // Underscores never open or close inside a word (snake_case, file_name_v2).
      const canOpen = ch === "_" ? leftFlanking && (!rightFlanking || beforePunct) : leftFlanking;
      const canClose = ch === "_" ? rightFlanking && (!leftFlanking || afterPunct) : rightFlanking;
      flushText();
      items.push({ type: "delim", char: ch, count: run, orig: run, canOpen, canClose });
      i += run;
      continue;
    }

    buffer += ch;
    i += 1;
  }
  flushText();

  processEmphasis(items);
  return finalize(items);
}

/**
 * CommonMark "process emphasis": walk closers left to right, pair each with the
 * nearest compatible opener, and wrap everything between them. Using two
 * characters when both runs allow it is what makes ** bold and * italic, so a
 * bold run can never be mistaken for two italics.
 */
function processEmphasis(items: Item[]) {
  let current = 0;
  while (current < items.length) {
    const closer = items[current];
    if (closer.type !== "delim" || !closer.canClose) {
      current += 1;
      continue;
    }

    let openerIndex = -1;
    for (let o = current - 1; o >= 0; o -= 1) {
      const opener = items[o];
      if (opener.type !== "delim" || opener.char !== closer.char || !opener.canOpen) continue;
      if (closer.char === "~") {
        if (opener.count !== 2 || closer.count !== 2) continue;
      } else if (
        (opener.canClose || closer.canOpen) &&
        (opener.orig + closer.orig) % 3 === 0 &&
        !(opener.orig % 3 === 0 && closer.orig % 3 === 0)
      ) {
        continue; // "rule of 3"
      }
      openerIndex = o;
      break;
    }

    if (openerIndex === -1) {
      // Nothing to close: stays available as an opener (if it can open), otherwise plain text.
      closer.canClose = false;
      current += 1;
      continue;
    }

    const opener = items[openerIndex] as Delim;
    const use = closer.char === "~" ? 2 : opener.count >= 2 && closer.count >= 2 ? 2 : 1;
    const type = closer.char === "~" ? "del" : use === 2 ? "strong" : "em";
    opener.count -= use;
    closer.count -= use;

    const node: Pending = { type, children: items.slice(openerIndex + 1, current) };
    items.splice(openerIndex + 1, current - openerIndex - 1, node);
    current = openerIndex + 2; // the closer's new position

    if (opener.count === 0) {
      items.splice(openerIndex, 1);
      current -= 1;
    }
    if (closer.count === 0) items.splice(current, 1);
    // A closer with characters left (e.g. the third * of ***) is examined again.
  }
}

/** Unmatched delimiters become text again; neighbouring text is merged. */
function finalize(items: Item[]): Inline[] {
  const out: Inline[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last?.type === "text") last.value += value;
    else out.push({ type: "text", value });
  };
  for (const item of items) {
    if (item.type === "delim") pushText(item.char.repeat(item.count));
    else if (item.type === "text") pushText(item.value);
    else if (item.type === "link") out.push({ ...item, children: finalize(item.children as Item[]) });
    else if (item.type === "code" || item.type === "image") out.push(item);
    else out.push({ type: item.type, children: finalize(item.children) } as Inline);
  }
  return out;
}

/** Plain text of a line with Markdown markers removed (for comparisons like "is this a total row"). */
export function inlineText(source: string): string {
  const walk = (nodes: Inline[]): string =>
    nodes
      .map((node) =>
        node.type === "text" || node.type === "code" ? node.value : node.type === "image" ? node.alt : walk(node.children)
      )
      .join("");
  return walk(parseInline(source));
}

/* ------------------------------------------------------------------- blocks */

export type ListItem = { text: string; children: Block[] };
export type Align = "left" | "center" | "right" | null;

export type Block =
  | { kind: "h"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { kind: "p"; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { kind: "quote"; text: string }
  | { kind: "code"; text: string }
  | { kind: "img"; alt: string; src: string; caption?: string }
  | { kind: "table"; rows: string[][]; align: Align[] }
  | { kind: "pagebreak" }
  | { kind: "hr" };

const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const TABLE_SEPARATOR = /^:?-{2,}:?$/;

const indentOf = (raw: string) => (raw.replace(/\t/g, "    ").match(/^ */) as RegExpMatchArray)[0].length;

/** Splits a | a | b | row on unescaped pipes; `\|` stays for the inline parser to unescape. */
export function tableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.trim());
}

export const isTableSeparator = (cells: string[]) => cells.length > 0 && cells.every((cell) => TABLE_SEPARATOR.test(cell));

const cellAlign = (cell: string): Align =>
  cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : cell.startsWith(":") ? "left" : null;

function parseList(lines: string[], start: number, breaks: boolean): { block: Block; next: number } {
  const first = LIST_ITEM.exec(lines[start]) as RegExpExecArray;
  const base = indentOf(lines[start]);
  const ordered = /\d/.test(first[2]);
  const items: ListItem[] = [];
  let i = start;

  while (i < lines.length) {
    const raw = lines[i];

    // A blank line ends the list unless the next line carries on with it.
    if (!raw.trim()) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j += 1;
      const next = j < lines.length ? LIST_ITEM.exec(lines[j]) : null;
      if (next && items.length && (indentOf(lines[j]) > base + 1 || /\d/.test(next[2]) === ordered) && indentOf(lines[j]) >= base) {
        i = j;
        continue;
      }
      break;
    }

    const indent = indentOf(raw);
    const match = LIST_ITEM.exec(raw);
    if (indent < base) break;

    if (indent > base + 1 && items.length) {
      if (match) {
        const sub = parseList(lines, i, breaks);
        items[items.length - 1].children.push(sub.block);
        i = sub.next;
      } else {
        // Indented continuation line of the previous item.
        const item = items[items.length - 1];
        item.text += (breaks ? "\n" : " ") + raw.trim();
        i += 1;
      }
      continue;
    }

    if (!match || /\d/.test(match[2]) !== ordered) break;
    items.push({ text: match[3], children: [] });
    i += 1;
  }

  return { block: { kind: "list", ordered, start: ordered ? parseInt(first[2], 10) || 1 : 1, items }, next: i };
}

/**
 * Block parser. `breaks` keeps single newlines inside a paragraph (addresses,
 * sign-offs) and enables [[page]] breaks – used for letters.
 */
export function parseBlocks(source: string, breaks = false): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", text: paragraph.join(breaks ? "\n" : " ") });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();

    if (line.startsWith("```")) {
      flush();
      const code: string[] = [];
      for (i += 1; i < lines.length && !lines[i].trim().startsWith("```"); i += 1) code.push(lines[i]);
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (!line) {
      flush();
      continue;
    }
    if (breaks && /^\[\[\s*page(\s*break)?\s*\]\]$/i.test(line)) {
      flush();
      blocks.push({ kind: "pagebreak" });
      continue;
    }
    // | a | b | rows form a table; the |---|---| separator row sets column alignment.
    if (line.startsWith("|") && line.length > 1) {
      flush();
      const rows: string[][] = [];
      let align: Align[] = [];
      for (; i < lines.length && lines[i].trim().startsWith("|"); i += 1) {
        const cells = tableCells(lines[i]);
        if (isTableSeparator(cells)) align = cells.map(cellAlign);
        else rows.push(cells);
      }
      i -= 1;
      if (rows.length) blocks.push({ kind: "table", rows, align });
      continue;
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(line);
    if (image) {
      flush();
      blocks.push({ kind: "img", alt: image[1], src: image[2], caption: image[3] });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "h", level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, text: heading[2] });
      continue;
    }
    // "____" lines are left alone: letters use them as blanks to sign or fill in by hand.
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flush();
      blocks.push({ kind: "hr" });
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const quote = [line.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && /^>\s?/.test(lines[i + 1].trim())) quote.push(lines[++i].trim().replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: quote.join(breaks ? "\n" : " ") });
      continue;
    }
    if (LIST_ITEM.test(raw)) {
      flush();
      const { block, next } = parseList(lines, i, breaks);
      blocks.push(block);
      i = next - 1;
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
