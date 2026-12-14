import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Refunds" };

export default function Page() {
  return (
    <LegalPage title="Refunds">
      <h2>Failed edits</h2>
      <p>Credits for a failed edit, or an edit whose text does not match your request after two retries, are refunded automatically.</p>
      <h2>Credit packs</h2>
      <p>Credit packs are a one-time payment, not a subscription. Unused packs can be refunded on request within 14 days of purchase.</p>
    </LegalPage>
  );
}
