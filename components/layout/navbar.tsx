import Image from "next/image";
import Link from "next/link";
import PublicMobileMenu from "@/components/layout/public-mobile-menu";
import logo from "@/assets/logo/Horizontal Logo/Light/Horizontal Logo Light Mode.png";

const links = [
  { href: "/about", label: "About" },
  { href: "/services", label: "Services" },
  { href: "/archive", label: "Work" },
  { href: "/blog", label: "Blog" },
  { href: "/team", label: "Team" },
  { href: "/reviews", label: "Reviews" },
  { href: "/contact", label: "Contact" },
];

export default function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas-warm/90 backdrop-blur">
      <nav className="container-page flex h-20 items-center justify-between gap-3 sm:gap-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src={logo} alt="LYNVO" width={168} height={48} className="h-9 w-auto sm:h-10" priority />
        </Link>
        <ul className="hidden items-center gap-6 lg:flex">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="text-sm font-medium text-text-primary transition-colors hover:text-brand-700"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Link
            href="/contact"
            className="hidden rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse transition-colors hover:bg-ink-900 sm:inline-flex"
          >
            Start a project
          </Link>
          <PublicMobileMenu links={links} />
        </div>
      </nav>
    </header>
  );
}
