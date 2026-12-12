"use client";

import { useEffect, useRef, useState } from "react";

/** Email HTML is shown in a sandbox (no scripts, no forms); links open in a new tab. */
function htmlDocument(html: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; form-action 'none'"><base target="_blank"><style>html,body{overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1c2e3a;margin:0;padding:4px 0;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${html}</body></html>`;
}

/**
 * Sized to its content like Gmail, instead of a fixed scroll box. The frame
 * may share our origin only so we can measure it: allow-scripts is never
 * granted, so nothing inside it can run.
 */
export default function MailBody({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);

  const observer = useRef<ResizeObserver>();

  function measure() {
    const doc = ref.current?.contentDocument;
    if (!doc?.body) return;
    // The body, not the document: the document is never shorter than the frame itself.
    const next = Math.ceil(doc.body.getBoundingClientRect().height);
    if (next > 0) setHeight(Math.min(next + 8, 6000));
  }

  // The frame can finish loading before React hydrates (missing onLoad), so attach on mount too.
  function attach() {
    const doc = ref.current?.contentDocument;
    if (!doc?.body || doc.readyState !== "complete") return;
    measure();
    observer.current?.disconnect();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(doc.body);
  }

  useEffect(() => {
    attach();
    return () => observer.current?.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <iframe
      ref={ref}
      title={title}
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={htmlDocument(html)}
      onLoad={attach}
      style={{ height }}
      className="w-full bg-white"
    />
  );
}
