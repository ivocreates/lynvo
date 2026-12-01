/**
 * Tests for the shared Markdown renderer (lib/markdown.ts + components/ui/markdown.tsx)
 * and the document generator (DocumentBody). Run: npm run test:markdown
 */
import { renderToStaticMarkup } from "react-dom/server";
import Markdown, { InlineMarkdown, LetterMarkdown } from "@/components/ui/markdown";
import DocumentBody from "@/components/documents/document-body";
import { parseDocumentBody } from "@/lib/documents";
import { inlineText } from "@/lib/markdown";
import { LEGAL_TEMPLATES } from "@/lib/legal-templates";

let failed = 0;
let passed = 0;
const inl = (text: string) => renderToStaticMarkup(<InlineMarkdown text={text} />);
function eq(name: string, actual: string, expected: string) {
  if (actual === expected) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}\n  expected: ${expected}\n  actual:   ${actual}`);
  }
}
function has(name: string, actual: string, ...needles: string[]) {
  const missing = needles.filter((n) => !actual.includes(n));
  if (!missing.length) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}\n  missing: ${missing.join(" | ")}\n  actual:  ${actual}`);
  }
}
function lacks(name: string, actual: string, ...needles: string[]) {
  const found = needles.filter((n) => actual.includes(n));
  if (!found.length) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}\n  must not contain: ${found.join(" | ")}\n  actual: ${actual}`);
  }
}

// --- inline: bold / italic
eq("** bold", inl("a **bold** b"), "a <strong>bold</strong> b");
eq("__ bold", inl("a __bold__ b"), "a <strong>bold</strong> b");
eq("* italic", inl("a *it* b"), "a <em>it</em> b");
eq("_ italic", inl("a _it_ b"), "a <em>it</em> b");
eq("*** both", inl("***both***"), "<em><strong>both</strong></em>");
eq("___ both", inl("___both___"), "<em><strong>both</strong></em>");
eq("bold containing italic (old bug: became italic)", inl("**bold *it* bold**"), "<strong>bold <em>it</em> bold</strong>");
eq("bold ending in italic", inl("**bold *it***"), "<strong>bold <em>it</em></strong>");
eq("italic containing bold", inl("*it **b** it*"), "<em>it <strong>b</strong> it</em>");
eq("mixed markers", inl("__bold _it_ x__"), "<strong>bold <em>it</em> x</strong>");
eq("bold with underscore inside", inl("**snake_case**"), "<strong>snake_case</strong>");
eq("two bolds on a line", inl("**A** and **B**"), "<strong>A</strong> and <strong>B</strong>");
eq("bold adjacent to punctuation", inl("Pay **₹50,000**."), "Pay <strong>₹50,000</strong>.");
eq("bold placeholder", inl("For **{{company}}**"), "For <strong>{{company}}</strong>");
eq("strikethrough", inl("~~old~~ new"), "<del>old</del> new");
eq("multiline bold (letters keep newlines)", inl("**line1\nline2**"), "<strong>line1\nline2</strong>");

// --- inline: things that must stay literal
eq("snake_case intraword", inl("my_file_name"), "my_file_name");
eq("signature blank", inl("Signature: ________________________"), "Signature: ________________________");
eq("lone asterisk", inl("Price* applies"), "Price* applies");
eq("spaced asterisks", inl("2 * 3 * 4"), "2 * 3 * 4");
eq("unclosed bold", inl("**not closed"), "**not closed");
eq("escaped", inl("\\*\\*literal\\*\\*"), "**literal**");
eq("email with underscore", inl("first_last@lynvo.studio"), "first_last@lynvo.studio");
eq("single tilde", inl("~50 people"), "~50 people");

// --- inline: code and links
eq("code is literal", inl("`**not bold**`"), '<code class="rounded bg-canvas-warm px-1 py-0.5 font-mono text-[0.9em]">**not bold**</code>');
has("link with bold text", inl("[**Site**](https://lynvo.studio)"), '<a href="https://lynvo.studio"', "<strong>Site</strong></a>", 'rel="noopener noreferrer"');
eq("mailto link", inl("[mail](mailto:a@b.c)"), '<a href="mailto:a@b.c" class="text-brand-700 underline underline-offset-2">mail</a>');
eq("relative link", inl("[x](/docs)"), '<a href="/docs" class="text-brand-700 underline underline-offset-2">x</a>');

// --- XSS
eq("html is escaped", inl("<script>alert(1)</script> **b**"), "&lt;script&gt;alert(1)&lt;/script&gt; <strong>b</strong>");
eq("img onerror escaped", inl('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
eq("javascript: link dropped", inl("[click](javascript:alert(1))"), "click)");
eq("data: link dropped", inl("[c](data:text/html,<b>x</b>)"), "c");
eq("protocol-relative dropped", inl("[c](//evil.com)"), "c");
eq("backslash host dropped", inl("[c](/\\evil.com)"), "c");
eq("javascript image dropped", inl("![alt](javascript:alert(1))"), "alt)");
eq("quote breakout in url", inl('[x](https://a.com/"onmouseover="alert(1))'), '<a href="https://a.com/&quot;onmouseover=&quot;alert(1" class="text-brand-700 underline underline-offset-2" target="_blank" rel="noopener noreferrer">x</a>)');
lacks("bold+xss", inl("**<b onclick=x>hi</b>**"), "<b ", "onclick=x>");

// --- blocks via the blog renderer
const blog = renderToStaticMarkup(
  <Markdown
    source={`# H1 **bold**\n## H2\n### H3\n#### H4\n\nPara with **bold** and *it*.\n\n- one **b**\n- two\n  - nested *i*\n  - nested 2\n- three\n\n1. first\n2. second\n\n3. third continues\n\n| Col **A** | Right |\n| :-- | --: |\n| __x__ | 1 \\| 2 |\n\n> quote **b**\n\n\`\`\`\n**raw**\n\`\`\``}
  />
);
has("blog h1 bold", blog, "<strong>bold</strong></h2>");
has("blog h4", blog, "<h4", ">H4</h4>");
has("blog para", blog, "<p>Para with <strong>bold</strong> and <em>it</em>.</p>");
has("blog nested list", blog, "<li>two<ul", "<li>nested <em>i</em></li>", "<li>three</li>");
has("blog ordered list continues after blank", blog, "<li>third continues</li></ol>");
lacks("blog no restarted list", blog, 'start="3"');
has("blog table", blog, "Col <strong>A</strong>", "text-right", "<strong>x</strong>", "1 | 2");
has("blog quote", blog, "quote <strong>b</strong></blockquote>");
has("blog code raw", blog, "<code>**raw**</code>");

// --- letters (editor preview + print/PDF render the same component)
const letter = renderToStaticMarkup(
  <LetterMarkdown
    source={`Dear Sir,\nThis is **important** and _noted_.\n\n# Subject **line**\n\n- **Point** one\n- Point two\n\n| Item | Details |\n| --- | --- |\n| **Fee** | ₹1,000 |\n\n[[page]]\n\nYours faithfully,\nFor **LYNVO LLP**\n\n______________________\n**Ivo Pereira**`}
  />
);
has("letter para newline kept", letter, "Dear Sir,\nThis is <strong>important</strong> and <em>noted</em>.");
has("letter heading", letter, "Subject <strong>line</strong></h2>");
has("letter list", letter, "<strong>Point</strong> one");
has("letter table", letter, "<strong>Fee</strong>");
has("letter page break", letter, "data-pagebreak");
has("letter sign-off", letter, "For <strong>LYNVO LLP</strong>", "______________________\n<strong>Ivo Pereira</strong>");
lacks("letter blank line not hr", letter, "<hr");

// --- documents (offer letters, agreements)
const docBody = `Dear **Asha**,\n\nWe offer you the role of **Designer**.\n\n# 1. Role\n## Details\n### Deep heading\n- **Start:** 1 Jan\n+ plus bullet\n1. one *it*\n\n| Component | Amount |\n| --- | --- |\n| Basic | 10 |\n| **Total** | **10** |\n\n---\n\nSignature: ________________________`;
const blocks = parseDocumentBody(docBody);
const doc = renderToStaticMarkup(<DocumentBody blocks={blocks} />);
has("doc para bold", doc, "Dear <strong>Asha</strong>,", "role of <strong>Designer</strong>.");
has("doc heading", doc, ">1. Role</h2>", ">Details</h3>", ">Deep heading</h3>");
lacks("doc no raw ###", doc, "###", "**");
has("doc list", doc, "<strong>Start:</strong> 1 Jan", "plus bullet", "one <em>it</em>");
has("doc total row still bold", doc, 'border-b border-ink-900/10 font-semibold"><td class="px-2 py-1.5 text-left"><strong>Total</strong>');
has("doc page break + signature blank", doc, "break-after-page", "Signature: ________________________");

eq("inlineText", inlineText("**Total** _due_"), "Total due");

// --- every built-in legal / HR template renders with no stray formatting (they use no markers)
for (const template of LEGAL_TEMPLATES) {
  const html = renderToStaticMarkup(<DocumentBody blocks={parseDocumentBody(template.body)} />);
  lacks(`template ${template.key} has no stray formatting`, html, "<em>", "<strong>", "<del>", "<code", "<a ");
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
