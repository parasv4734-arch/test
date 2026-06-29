"use client";

import React from "react";
import Link from "next/link";
import MarketingNavbar from "@/components/MarketingNavbar";
import MarketingFooter from "@/components/MarketingFooter";

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#F7FAFC] text-[#1b1b1e] font-sans flex flex-col pt-20">
      <MarketingNavbar />

      <main className="max-w-[1600px] mx-auto px-8 md:px-12 py-16 w-full text-left">
        {/* Header Section */}
        <header className="text-center mb-16 space-y-4">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-[#031635] leading-tight">
            Professional Growth,<br />Predictable Pricing.
          </h1>
          <p className="text-lg text-[#545f72] max-w-2xl mx-auto leading-relaxed">
            Scalable infrastructure for modern law firms. Elite performance at every stage of your practice.
          </p>
        </header>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16 items-stretch">
          {/* Associate */}
          <div className="bg-white border border-[#c5c6cf] p-8 rounded-lg flex flex-col justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-300">
            <div className="space-y-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#545f72]">Individual</span>
                <h2 className="text-2xl font-bold mt-1 text-[#031635]">Associate</h2>
                <p className="text-xs text-[#545f72] mt-2 leading-relaxed">Core practice management for the focused professional.</p>
              </div>
              <div>
                <span className="text-4xl md:text-5xl font-bold text-[#031635]">$199</span>
                <span className="text-xs text-[#545f72]"> / mo</span>
              </div>
              <ul className="space-y-3 p-0 list-none m-0 text-xs">
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Document Management</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Matter Tracking</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Secure Client Portal</span>
                </li>
                <li className="flex items-center gap-2 text-[#545f72]/40">
                  <span className="material-symbols-outlined">block</span>
                  <span>AI-Powered Drafting</span>
                </li>
              </ul>
            </div>
            <div className="pt-8">
              <Link
                href="/free-trial"
                className="w-full block py-3 text-center text-xs font-semibold border border-[#031635] text-[#031635] rounded hover:bg-[#f5f3f6] transition-colors text-decoration-none"
              >
                Select Plan
              </Link>
            </div>
          </div>

          {/* Partner */}
          <div className="bg-white border-2 border-[#031635] p-8 rounded-lg flex flex-col justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-300 relative overflow-hidden">
            <div className="absolute top-0 right-0 bg-[#031635] text-white px-3 py-1 text-[9px] font-bold rounded-bl uppercase tracking-wider">MOST POPULAR</div>
            <div className="space-y-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#031635]">High Growth</span>
                <h2 className="text-2xl font-bold mt-1 text-[#031635]">Partner</h2>
                <p className="text-xs text-[#545f72] mt-2 leading-relaxed">AI Hub + Automated Billing for high-velocity firms.</p>
              </div>
              <div>
                <span className="text-4xl md:text-5xl font-bold text-[#031635]">$499</span>
                <span className="text-xs text-[#545f72]"> / mo</span>
              </div>
              <ul className="space-y-3 p-0 list-none m-0 text-xs">
                <li className="flex items-center gap-2 font-semibold text-[#031635]">
                  <span className="material-symbols-outlined text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                  <span>Everything in Associate</span>
                </li>
                <li className="flex items-center gap-2 font-semibold text-[#031635]">
                  <span className="material-symbols-outlined text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                  <span>LexAI Drafting Assistant</span>
                </li>
                <li className="flex items-center gap-2 font-semibold text-[#031635]">
                  <span className="material-symbols-outlined text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                  <span>Automated Smart Billing</span>
                </li>
                <li className="flex items-center gap-2 font-semibold text-[#031635]">
                  <span className="material-symbols-outlined text-[#031635]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                  <span>External Integrations</span>
                </li>
              </ul>
            </div>
            <div className="pt-8">
              <Link
                href="/free-trial"
                className="w-full block py-3 text-center text-xs font-semibold bg-[#031635] text-white rounded hover:opacity-90 transition-opacity text-decoration-none shadow"
              >
                Start Partner Trial
              </Link>
            </div>
          </div>

          {/* Global Enterprise */}
          <div className="bg-[#efedf0] border border-[#c5c6cf] p-8 rounded-lg flex flex-col justify-between hover:-translate-y-1 hover:shadow-md transition-all duration-300">
            <div className="space-y-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#545f72]">Institution</span>
                <h2 className="text-2xl font-bold mt-1 text-[#031635]">Global Enterprise</h2>
                <p className="text-xs text-[#545f72] mt-2 leading-relaxed">Full ecosystem with custom API and Ethics Guard.</p>
              </div>
              <div>
                <span className="text-4xl md:text-5xl font-bold text-[#031635]">Custom</span>
                <p className="text-[10px] text-[#545f72] mt-1 font-semibold">Annual Billing</p>
              </div>
              <ul className="space-y-3 p-0 list-none m-0 text-xs">
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Full Ecosystem Access</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Ethics Guard Compliance</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Custom API &amp; SDK Access</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#031635]">check_circle</span>
                  <span>Dedicated Solutions Architect</span>
                </li>
              </ul>
            </div>
            <div className="pt-8">
              <Link
                href="mailto:sales@lexdocx.com"
                className="w-full block py-3 text-center text-xs font-semibold border border-[#031635] text-[#031635] rounded hover:bg-[#efedf0] transition-colors text-decoration-none"
              >
                Contact Sales
              </Link>
            </div>
          </div>
        </div>

        {/* Trust Bar */}
        <section className="bg-white border border-[#c5c6cf] rounded-lg p-6 mb-16 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="text-center md:text-left">
            <h3 className="text-lg font-bold text-[#031635]">Enterprise Grade Security</h3>
            <p className="text-xs text-[#545f72] mt-1">LexDocx is committed to the highest standards of data integrity.</p>
          </div>
          <div className="flex flex-wrap justify-center items-center gap-8 opacity-70 hover:opacity-100 transition-opacity duration-300">
            <img
              alt="SOC2"
              className="h-10 w-auto"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuCDVXQFCcTcIGabKPo5GbF-gH4Zeq5wVpSmkAg_ZOVcge-OIlcCZL2n9k7TA4kT7mtxZLjk6zdCUGDRVK1x0V5UPqghEIPfrpI5AqnI0skHMYv9iN_soEIMBS64xDKXrGD9-5Hjb7vlhnvzwmLm2jfY-FwF1uumsNFHlqPOta-c1oZn4PFTDg-N9G0yOCjqrUZ6c18YC9UqHcufyUJ4UBAHbFIT_MBvWsSBXe3LRgcEm-CSF2HtFpvrrnC6-kM0sok54n-yVRDiv_8l"
            />
            <img
              alt="GDPR"
              className="h-10 w-auto"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuDFw91SsVURnsMWbLN5xf3_f3W6j8Wy8rmjLuBvepoGNyRPz5Vo-MXaMYrQZDdtFAhGvzs2SBugMDN0Eh0Fzyo4ArTDChoouif9rSYghE1fHVWbum3GwCbj1OuIIGeIfBrAo3CkVZkGZp3oGdsM0OPv0GdX14Y7ANxd0q8_mP-IOGduQU37Gq8WEWBGs7i9agweWY5LhepNWQbFpSm_eBty_rCv6hT_WNQ1MPB4qkFjpLRgLCc1X7OZU393cXDLMuw0zRN-6xfXdeq-"
            />
            <img
              alt="ISO27001"
              className="h-10 w-auto"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuCCSAp7BBgrj51iisetwQf_LX1_BfDv9_cEieSgLduVsa8N2nPKgtgrwCUNK-WeeNTocB8uH2nqLVrHzI-96sdYObDZf-ks2ZQ6zOPdzDDAF9e-hKVJrETj0gDMIE5yPYQHeCYlXR3_g1aX4LR2lX9WujI2UYka4_n4yhhrM0-ZIGMpZbHBzFmIxGxdF2BcSYeFglKWEUVnQtYaOlmG9UaQUVzI3SVBD9HL2GE1k66CQjx-rOYNJXXL5cDZ5PIQKyaaHHyBcajbbwBq"
            />
          </div>
          <Link href="#" className="text-xs font-semibold text-[#031635] flex items-center gap-1 hover:underline text-decoration-none">
            View Trust Ledger
            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
          </Link>
        </section>

        {/* Comparison Table */}
        <section className="mb-16 overflow-x-auto w-full">
          <h2 className="text-2xl font-bold mb-6 text-center text-[#031635]">Compare Features</h2>
          <table className="w-full text-left border-collapse bg-white rounded-lg overflow-hidden border border-[#c5c6cf]">
            <thead>
              <tr className="bg-[#efedf0]">
                <th className="p-4 text-xs font-bold text-[#031635] border-b border-[#c5c6cf]">Feature Set</th>
                <th className="p-4 text-xs font-bold text-[#031635] border-b border-[#c5c6cf]">Associate</th>
                <th className="p-4 text-xs font-bold text-[#031635] border-b border-[#c5c6cf]">Partner</th>
                <th className="p-4 text-xs font-bold text-[#031635] border-b border-[#c5c6cf]">Global Enterprise</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              <tr>
                <td className="p-4 border-b border-[#c5c6cf] font-bold text-[#031635]">Document Management</td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
              </tr>
              <tr className="bg-[#f5f3f6]">
                <td className="p-4 border-b border-[#c5c6cf] font-bold text-[#031635]">Automated Billing</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
              </tr>
              <tr>
                <td className="p-4 border-b border-[#c5c6cf] font-bold text-[#031635]">LexAI Drafting Hub</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf] text-[#44474e]">Limited</td>
                <td className="p-4 border-b border-[#c5c6cf] text-[#031635] font-semibold">Unlimited</td>
              </tr>
              <tr className="bg-[#f5f3f6]">
                <td className="p-4 border-b border-[#c5c6cf] font-bold text-[#031635]">Ethics Guard Compliance</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
              </tr>
              <tr>
                <td className="p-4 border-b border-[#c5c6cf] font-bold text-[#031635]">Custom API Access</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf]">—</td>
                <td className="p-4 border-b border-[#c5c6cf]"><span className="material-symbols-outlined text-[#031635]">check</span></td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* FAQ Section */}
        <section className="max-w-3xl mx-auto mb-16 w-full">
          <h2 className="text-2xl font-bold mb-8 text-center text-[#031635]">Frequently Asked Questions</h2>
          <div className="space-y-4">
            <details className="group bg-white border border-[#c5c6cf] rounded-lg">
              <summary className="p-4 flex justify-between items-center cursor-pointer font-bold text-[#031635] text-sm select-none">
                Can I migrate data from my current system?
                <span className="material-symbols-outlined group-open:rotate-180 transition-transform duration-200">expand_more</span>
              </summary>
              <div className="px-4 pb-4 text-xs text-[#545f72] leading-relaxed border-t border-[#efedf0] pt-2">
                Yes. LexDocx provides concierge migration services for all Enterprise customers. Associate and Partner tiers have access to our standardized ingestion tools for CSV, PDF, and CLM exports.
              </div>
            </details>
            <details className="group bg-white border border-[#c5c6cf] rounded-lg">
              <summary className="p-4 flex justify-between items-center cursor-pointer font-bold text-[#031635] text-sm select-none">
                How does the 14-day trial work?
                <span className="material-symbols-outlined group-open:rotate-180 transition-transform duration-200">expand_more</span>
              </summary>
              <div className="px-4 pb-4 text-xs text-[#545f72] leading-relaxed border-t border-[#efedf0] pt-2">
                Our free trial gives you full access to the Partner tier features. No credit card is required to start. At the end of the 14 days, you can choose the plan that best fits your practice.
              </div>
            </details>
            <details className="group bg-white border border-[#c5c6cf] rounded-lg">
              <summary className="p-4 flex justify-between items-center cursor-pointer font-bold text-[#031635] text-sm select-none">
                Is my data secure and confidential?
                <span className="material-symbols-outlined group-open:rotate-180 transition-transform duration-200">expand_more</span>
              </summary>
              <div className="px-4 pb-4 text-xs text-[#545f72] leading-relaxed border-t border-[#efedf0] pt-2">
                Security is our bedrock. All data is encrypted at rest (AES-256) and in transit (TLS 1.3). We are SOC2 Type II certified and offer air-gapped instances for specific Global Enterprise clients.
              </div>
            </details>
          </div>
        </section>

        {/* CTA Section */}
        <section className="bg-[#031635] text-white rounded-xl p-12 text-center relative overflow-hidden w-full">
          <div className="relative z-10 space-y-6">
            <h2 className="text-3xl font-bold">Ready to Elevate Your Practice?</h2>
            <p className="text-base text-[#8293b8] max-w-xl mx-auto leading-relaxed">
              Join 2,500+ elite firms using LexDocx to redefine legal efficiency.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
              <Link
                href="/free-trial"
                className="px-8 py-3 bg-white text-[#031635] rounded-lg font-bold shadow hover:bg-[#efedf0] transition-colors text-decoration-none"
              >
                Start Your 14-Day Free Trial
              </Link>
              <Link
                href="/free-trial"
                className="px-8 py-3 border border-white text-white rounded-lg font-bold hover:bg-white/10 transition-colors text-decoration-none"
              >
                Schedule Demo
              </Link>
            </div>
          </div>
          <div className="absolute -top-1/2 -right-1/4 w-[600px] h-[600px] bg-[#1a2b4b] rounded-full opacity-20 blur-3xl"></div>
          <div className="absolute -bottom-1/2 -left-1/4 w-[600px] h-[600px] bg-[#1a2b4b] rounded-full opacity-20 blur-3xl"></div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
