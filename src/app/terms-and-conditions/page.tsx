import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/layout/site-footer";

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description: "Terms and conditions governing use of Dellivery NDR Rescue.",
};

export default function TermsAndConditionsPage() {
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
            <h1 className="text-2xl font-semibold text-[#172B4D]">Terms and Conditions</h1>
            <p className="text-xs text-[#475569]">
              Last updated: December 26, 2026. These draft terms must be reviewed and finalized by
              qualified legal counsel before commercial launch.
            </p>
          </div>

          <section className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
            <p className="font-semibold">Legal details pending review</p>
            <p>
              Replace bracketed items before launch: [TO BE COMPLETED: Legal Entity Name], [TO BE
              COMPLETED: Registration Number / CIN if applicable], [TO BE COMPLETED: Registered
              Address], [TO BE COMPLETED: Governing Law and Courts], and [TO BE COMPLETED: Legal
              Contact Email].
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">1. Acceptance of Terms</h2>
            <p>
              By accessing or using Dellivery NDR Rescue, you agree to be bound by these Terms and
              Conditions. If you do not agree, do not use the platform.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">2. Description of the Service</h2>
            <p>
              Dellivery NDR Rescue provides automated and operator-assisted failed delivery
              communication workflows, operations dashboards, shipment timelines, and Transport
              Management System (TMS) synchronization for logistics and D2C brand operations teams.
              The platform does not perform physical delivery or payment settlement.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">3. Permitted Usage</h2>
            <p>
              You may use the service solely for authorized NDR communication, delivery recovery,
              testing, and operational monitoring. You must not misuse automated messaging, send
              messages to opted-out recipients, attempt unauthorized access, or exceed configured
              API rate limits.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">4. User and Access Responsibilities</h2>
            <p>
              Operators and integrators are responsible for safeguarding access passcodes, API keys,
              webhook secrets, and database credentials, and for ensuring that actions taken during
              human takeover comply with brand policy and customer consent requirements.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">5. Service Availability</h2>
            <p>
              The service is provided on a best-effort basis without guaranteed uptime SLA during
              pilot operation. Maintenance windows, network interruptions, or upstream outages may
              temporarily delay automated messaging or synchronization.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">6. Third-Party Integrations</h2>
            <p>
              The platform integrates with external TMS APIs, database hosting, application hosting,
              and optional AI inference providers. [TO BE COMPLETED: Legal Entity Name] is not
              responsible for downtime, errors, or policy changes originating from third-party
              services.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">7. Automated Response Limitations</h2>
            <p>
              Automated conversation handling may occasionally misinterpret ambiguous, informal, or
              multilingual text. The platform applies schema validation, confirmation steps, and
              policy guardrails prohibiting unauthorized discount, refund, or free-delivery
              promises, but operators remain responsible for reviewing escalated cases and manual
              resolutions.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">8. Data and Privacy</h2>
            <p>
              Collection and processing of shipment and conversation data are described in the{" "}
              <Link href="/privacy-policy" className="text-[#2563EB] hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">9. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted under applicable law, [TO BE COMPLETED: Legal Entity
              Name] disclaims implied warranties and shall not be liable for indirect, incidental,
              or consequential damages arising from use of the pilot software, upstream TMS errors,
              or delivery outcomes. [TO BE COMPLETED: Specific liability cap clause reviewed by
              counsel.]
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">10. Suspension, Termination, and Changes</h2>
            <p>
              Access may be suspended or terminated for violation of these terms, security risk, or
              discontinuation of the pilot. Terms may be updated periodically by revising the date
              above; continued use constitutes acceptance of updated terms.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[#475569] leading-relaxed">
            <h2 className="text-base font-semibold text-[#172B4D]">11. Governing Law and Contact</h2>
            <p>
              Governing law and venue: [TO BE COMPLETED: Jurisdiction and Courts].
              <br />
              Legal Entity: [TO BE COMPLETED: Legal Entity Name] ([TO BE COMPLETED: Registration
              Details])
              <br />
              Address: [TO BE COMPLETED: Registered Address]
              <br />
              Contact Email: [TO BE COMPLETED: legal@example.com]
            </p>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
