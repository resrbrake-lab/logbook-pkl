import { ChromeBanner } from "@/components/ChromeBanner";
import { DemoSection } from "@/components/DemoSection";
import { Faq } from "@/components/Faq";
import { Hero } from "@/components/Hero";
import { HowItWorks } from "@/components/HowItWorks";
import { Pricing } from "@/components/Pricing";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { FAQ, SITE } from "@/lib/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: SITE.name,
      applicationCategory: "DesignApplication",
      operatingSystem: "Web",
      description: SITE.description,
      url: SITE.url,
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <DemoSection />
        <HowItWorks />
        <Pricing />
        <Faq />
        <ChromeBanner />
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        // Static, server-built data: safe to inline. "<" is escaped to prevent tag breakout.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </>
  );
}
