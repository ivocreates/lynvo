# Markdown rendering

One parser renders Markdown everywhere in the app. Bold, italics, headings,
lists and tables look the same in the editor preview, the print view and the
saved PDF.

| Surface | Component | Source |
| --- | --- | --- |
| Blog posts and the blog editor preview | `Markdown` | `components/ui/markdown.tsx` |
| Letters: editor preview, print view and PDF (all use `LetterSheet`) | `LetterMarkdown` | `components/ui/markdown.tsx` |
| Offer letters, HR documents, agreements, client reports | `DocumentBody` → `InlineMarkdown` | `components/documents/document-body.tsx` |

Parsing lives in `lib/markdown.ts`. It is pure TypeScript with no dependencies.
It returns a syntax tree and never HTML. The renderers turn that tree into React
elements.

## Supported syntax

| Syntax | Result |
| --- | --- |
| `**bold**`, `__bold__` | **bold** |
| `*italic*`, `_italic_` | *italic* |
| `***bold italic***`, `**bold *nested italic***` | nested emphasis |
| `~~struck~~` | ~~struck~~ |
| `` `code` `` | inline code (contents stay literal) |
| `[text](https://…)`, `![alt](https://…)` | link, image |
| `\*`, `\_`, `` \` ``, `\|` | the literal character |
| `#` … `######` | headings |
| `-`, `*`, `+`, `1.` lists | lists. Indent 2+ spaces to nest. Numbering continues across blank lines. |
| `\| a \| b \|` tables | tables. Inline formatting works in cells, and `:--`, `:-:`, `--:` set column alignment (letters and blog). |
| `> quote`, fenced code, `---` | quote, code block, rule (`---` is a page break in documents) |
| `[[page]]`, `[[signature]]` | page break and signature area (letters) |

Emphasis follows the CommonMark delimiter rules:

- `snake_case`, `first_last@domain` and `2 * 3` stay literal.
- `________` signature and fill-in blanks stay literal. A line of underscores is
  never turned into a rule.
- An unclosed `**` prints as typed.

## The bug and its root causes

Bold text did not render correctly in generated documents. There were three
separate causes.

1. **Documents had no inline parsing.** `DocumentBody` printed block text as-is,
   so `**bold**` appeared literally in offer letters, agreements and reports.
   `###` headings also printed with the hashes.
2. **Regex conflicts in the letter and blog renderer.** The old single regex
   alternation `\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_` caused three problems:
   - Bold could not contain a `*`. In `**bold *italic***`, the bold branch
     failed and the italic branch matched instead, so bold turned into italic.
   - `__bold__` matched the `_…_` italic branch and rendered as `_<em>bold</em>_`.
   - Underscores inside words were italicised, and nesting was impossible.
3. **Bold font weights were never loaded.** Manrope, the body font, loaded only
   weights 400 and 500. `<strong>` (700) and `font-semibold` (600) were
   faux-bolded by the browser or fell back to 500. The result looked weak on
   screen and in print/PDF. In addition, Tailwind preflight's `strong { font-weight: bolder }`
   requests weight 900 inside semibold headings and table headers, and no font
   has that weight.

## Changes

- `lib/markdown.ts` (new): the shared parser.
  - Inline emphasis uses the CommonMark delimiter-run algorithm (left/right
    flanking, the intraword `_` rule, the rule of 3) in place of competing
    regexes.
  - Blocks support headings 1–6, nested lists, ordered-list `start`, table
    alignment and escaped pipes.
- `components/ui/markdown.tsx`: now renders the shared syntax tree. CSS classes
  and the letter, print and page-break behaviour are unchanged.
- `components/documents/document-body.tsx`: headings, paragraphs, list items and
  table cells go through `InlineMarkdown`. Total-row detection ignores Markdown
  markers, so `**Total**` still gets the bold row.
- `lib/documents.ts`: `###`–`######` render as subheadings, `+` bullets are
  supported, and table cells are split with the shared helper.
- `app/layout.tsx`: Space Grotesk, Manrope and JetBrains Mono load their full
  variable weight axis, so real bold glyphs are used.
- `app/globals.css`: `b, strong { font-weight: 700 }`, a weight every font loads.

The letterhead, layout, signature and stamp placement, `[[signature]]` areas,
reference numbers and print CSS were not touched.

## Security

- No `dangerouslySetInnerHTML` is used anywhere. All text reaches the page as
  React text nodes, so `<script>` and event-handler attributes in a document are
  escaped.
- `safeUrl` allows only `http(s):`, `mailto:`, `tel:` and site-relative paths.
- `javascript:`, `data:`, protocol-relative `//host` and `/\host` URLs are
  dropped. Only the link text is shown.

## Tests

```
npm run test:markdown
```

`scripts/markdown.test.tsx` renders the real components with
`react-dom/server`. It covers the following:

- Every emphasis form, including nesting.
- Literal cases: `snake_case`, blanks, stray `*`, escapes.
- Code and links.
- XSS payloads.
- Blog, letter and document blocks.
- Every built-in legal/HR template, checked for stray formatting.
