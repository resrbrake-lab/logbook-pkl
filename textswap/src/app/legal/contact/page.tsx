import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Contact" };

export default function Page() {
  return (
    <LegalPage title="Contact">
      <p>
        Questions, refunds or abuse reports:{" "}
        <a className="text-brand underline" href={`mailto:${SITE.contactEmail}`}>
          {SITE.contactEmail}
        </a>
      </p>
    </LegalPage>
  );
}
