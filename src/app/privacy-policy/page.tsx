import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/layout/site-footer";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Privacy practices for Dellivery NDR Rescue.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172B4D]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="max-w-4xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="h-7 w-7 rounded bg-[#172B4D] text-white flex items-center justify-center font-semibold text-xs">
              D
            </span>
            <span className="font-semibold text-sm text-[#172B4D]">Dellivery NDR Rescue</span>
          </Link>
          <Link href="/dashboard" className="text-xs font-medium text-[#2563EB] hover:underline">
            Operations Console
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-10">
        <div className="rounded-md border border-[#E2E8F0] bg-white p-6 sm:p-8 space-y-6">
          <div className="border-b border-[#E2E8F0] pb-4 space-y-1">
            <h1 className="text-2xl font-semibold text-[#172B4D]">Privacy Policy</h1>
            <p className="text-xs text-[#475569]">
              Last updated: December 26, 2026. This document is a pilot draft and must be reviewed
              by qualified legal counsel before commercial launch.
            </p>
          </div>

          <section className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
            <p className="font-semibold">Company details pending completion</p>
            <p>
              Replace all bracketed placeholders below with verified legal entity information
              before public launch: [TO BE COMPLETED: Legal Entity Name], [TO BE COMPLETED:
              Registered Address], [TO BE COMPLETED: Grievance / Privacy Contact Email], and
              [TO BE COMPLETED: Applicable Jurisdiction].
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">1. Information We Collect</h2>
            <p>
              To resolve failed Cash on Delivery (COD) shipments (Non-Delivery Reports), the
              platform processes shipment identifiers (AWB, NDR ID, derived order reference), brand
              name, delivery failure reason, courier remark, customer name, masked phone number
              (last 4 digits only in application storage), delivery address, landmark, city,
              pincode, preferred language, item names, COD amount, and customer chat messages.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">2. Why Information Is Collected</h2>
            <p>
              Information is collected solely to contact customers regarding failed delivery
              attempts, collect valid re-attempt slots or corrected addresses, facilitate
              customer-requested prepaid switches or cancellations (RTO), honor opt-out requests, record
              operational audit timelines, and enable support desk takeover when needed.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">3. How Customer Data Is Processed</h2>
            <p>
              Incoming NDR events are normalized and phone numbers are masked before database
              insertion. Application logs redact phone numbers, email addresses, tokens, and API
              credentials. Customer actions affecting a shipment require explicit confirmation in
              chat before any write-back request is sent to the Transport Management System (TMS).
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">4. Use of AI Services</h2>
            <p>
              When an external language model provider (such as Google Gemini) is configured,
              customer message text is passed through a PII masking filter that redacts phone
              numbers, email addresses, government ID patterns, and API tokens before leaving the
              server. Six-digit Indian pincodes are retained only to validate address serviceability.
              When no external AI provider is configured, messages are processed locally using
              deterministic rules. Critical shipment updates are validated against structured
              schemas and business rules rather than unvalidated AI output.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">5. Conversation Handling and Opt-Out</h2>
            <p>
              Conversations are stored to maintain shipment resolution context, enable human agent
              takeover, and produce audit timelines. Customers may reply STOP at any time to opt
              out; automated outbound messaging ceases immediately and an opt-out record is sent
              to the TMS. Internal operator notes are hidden from customer chat views.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">6. Storage, Security, and Retention</h2>
            <p>
              Operational data is stored in PostgreSQL (configured for Supabase). Per-conversation
              TMS evaluation API keys, where supplied, are encrypted at rest using AES-256-GCM and
              excluded from frontend responses and logs. No formal security certification is claimed
              for this pilot application. Data retention period: [TO BE COMPLETED: Retention Period,
              for example 90 days after shipment resolution] unless a longer period is required by
              applicable law or brand agreement.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">7. Third-Party Service Providers</h2>
            <p>
              Depending on deployment configuration, data processing may involve the following
              categories of providers: application hosting (Vercel), managed PostgreSQL database
              hosting (Supabase), Dellivery TMS API infrastructure, and optional language model
              inference (Google Gemini API). Each provider operates under its own terms and privacy
              policies.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">8. Customer Privacy Rights</h2>
            <p>
              Subject to applicable law in [TO BE COMPLETED: Applicable Jurisdiction], individuals
              may request access to, correction of, or deletion of their shipment communication
              records, or withdraw consent for automated messaging by replying STOP or contacting
              the privacy desk below.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">9. Contact for Privacy Questions</h2>
            <p>
              Data Controller: [TO BE COMPLETED: Legal Entity Name]
              <br />
              Address: [TO BE COMPLETED: Registered Office Address]
              <br />
              Privacy / Grievance Officer Email: [TO BE COMPLETED: privacy@example.com]
              <br />
              Phone: [TO BE COMPLETED: Contact Number]
            </p>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
