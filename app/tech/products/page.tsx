import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { TECH_SOLUTIONS, techHref } from "@/lib/tech-site";
import { getProducts } from "@/lib/queries";
import { VideoPlayer } from "@/components/work/work-media";
import Markdown from "@/components/ui/markdown";

export const metadata = {
  title: "Solutions for small businesses",
  description: "Billing and inventory, bookings, customer portals, staff apps, AI assistants and dashboards — tailored to your business.",
  alternates: { canonical: "/products" },
};

export default async function TechSolutionsPage() {
  const products = await getProducts();
  return (
    <div>
      <section className="bg-ink-900 text-text-inverse">
        <div className="container-page py-20">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-sage-500">SOLUTIONS</p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold sm:text-5xl">Proven building blocks, tailored to you</h1>
          <p className="mt-5 max-w-2xl text-text-inverse/75">
            We start from foundations we have already built and tested, then shape them around your workflow. You get custom software
            in weeks, not months — and at a small-business price.
          </p>
        </div>
      </section>

      {products.length > 0 && (
        <section className="container-page py-16">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-brand-500">OUR PRODUCTS</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-ink-900">Built by LYNVO, used by real businesses</h2>
          <div className="mt-10 space-y-16">
            {products.map((product, index) => (
              <article key={product.id} id={product.slug} className="grid scroll-mt-24 items-center gap-8 lg:grid-cols-2">
                <div className={index % 2 === 1 ? "lg:order-2" : ""}>
                  {product.video_url ? (
                    <VideoPlayer url={product.video_url} title={product.name} />
                  ) : product.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={product.image_url} alt={product.name} loading="lazy" className="w-full rounded-card border border-border object-cover" />
                  ) : null}
                  {(product.gallery ?? []).length > 0 && (
                    <div className="mt-3 grid grid-cols-4 gap-2">
                      {(product.gallery ?? []).slice(0, 4).map((src, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={src + i} src={src} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-card border border-border object-cover" />
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  {product.category && <p className="font-mono text-xs uppercase tracking-wide text-brand-500">{product.category}</p>}
                  <h3 className="mt-1 font-display text-2xl font-semibold text-ink-900">{product.name}</h3>
                  {product.tagline && <p className="mt-2 text-lg text-text-primary/80">{product.tagline}</p>}
                  {product.description && (
                    <div className="mt-4 text-sm leading-6 text-text-primary/80">
                      <Markdown source={product.description} />
                    </div>
                  )}
                  {product.built_for && <p className="mt-4 font-mono text-xs uppercase tracking-wide text-text-primary/60">For: {product.built_for}</p>}
                  <div className="mt-6 flex flex-wrap gap-3">
                    {product.product_url && (
                      <a href={product.product_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-card bg-ink-900 px-5 py-2.5 text-sm font-medium text-text-inverse hover:bg-brand-700">
                        Try {product.name} <ExternalLink aria-hidden className="h-4 w-4" />
                      </a>
                    )}
                    <Link href={techHref("/contact")} className="rounded-card border border-border px-5 py-2.5 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                      Get it for your business
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="container-page py-16">
        {products.length > 0 && <h2 className="mb-8 font-display text-2xl font-semibold text-ink-900">Or have one tailored to you</h2>}
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {TECH_SOLUTIONS.map((solution) => (
            <div key={solution.title} className="archive-card flex flex-col p-6">
              <h2 className="font-display text-lg font-semibold text-ink-900">{solution.title}</h2>
              <p className="mt-2 flex-1 text-sm leading-6 text-text-primary/75">{solution.text}</p>
              <p className="mt-4 font-mono text-xs uppercase tracking-wide text-brand-500">For: {solution.for}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 grid gap-6 rounded-card border border-border bg-surface p-8 md:grid-cols-3">
          <div>
            <p className="font-display text-3xl font-semibold text-ink-900">You own it</p>
            <p className="mt-2 text-sm text-text-primary/75">Source code and data are transferred to you on final payment.</p>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-ink-900">Or license it</p>
            <p className="mt-2 text-sm text-text-primary/75">Prefer a lower upfront cost? Use a ready platform on an annual licence.</p>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-ink-900">Supported</p>
            <p className="mt-2 text-sm text-text-primary/75">Care plans cover updates, backups, security patches and small changes.</p>
          </div>
        </div>

        <div className="mt-12 text-center">
          <Link href={techHref("/contact")} className="rounded-card bg-ink-900 px-6 py-3 text-sm font-medium text-text-inverse hover:bg-brand-700">
            Tell us what you need
          </Link>
        </div>
      </section>
    </div>
  );
}
