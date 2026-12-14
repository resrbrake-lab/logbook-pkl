import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <LegalPage title="Terms">
      <h2>Your content</h2>
      <p>Only upload images you own or have permission to edit.</p>
      <h2>Prohibited use</h2>
      <ul>
        <li>Forging or altering official documents: certificates, diplomas, transcripts, IDs, passports, licenses, receipts, invoices, bank statements, contracts.</li>
        <li>Creating false evidence or misleading records.</li>
        <li>Impersonating a person or organization.</li>
      </ul>
      <p>We may refuse an edit, suspend an account and keep an audit log of edits (account, time, image hash).</p>
      <h2>AI labeling</h2>
      <p>Edited images are marked as edited with AI. Do not remove that marking to mislead others.</p>
    </LegalPage>
  );
}
