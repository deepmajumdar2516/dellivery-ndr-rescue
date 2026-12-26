import Link from "next/link";

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  const year = new Date().getFullYear();
  return (
    <footer className={`border-t border-[#E2E8F0] bg-white ${compact ? "px-4 lg:px-8 py-4" : "py-6"}`}>
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#475569] ${
          compact ? "max-w-[1400px] mx-auto" : "max-w-6xl mx-auto px-6"
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-[#172B4D]">Dellivery NDR Rescue</span>
          <span>Copyright {year} [TO BE COMPLETED: Legal Entity Name]. All rights reserved.</span>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4">
          <Link href="/" className="hover:text-[#2563EB] transition-colors">
            Home
          </Link>
          <Link href="/dashboard" className="hover:text-[#2563EB] transition-colors">
            Operations Console
          </Link>
          <Link href="/privacy-policy" className="hover:text-[#2563EB] transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms-and-conditions" className="hover:text-[#2563EB] transition-colors">
            Terms and Conditions
          </Link>
        </nav>
      </div>
    </footer>
  );
}
