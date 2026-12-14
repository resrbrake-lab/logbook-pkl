import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <LegalPage title="Privacy">
      <h2>What we collect</h2>
      <p>Your account email, the images you upload, your edits, and basic usage logs (time, account, image hash).</p>
      <h2>How we use images</h2>
      <p>Images are processed only to produce your edit. Your original is deleted from storage after processing. Finished edits stay in your account until you delete them.</p>
      <h2>Third parties</h2>
      <p>Images are sent to AI providers that analyze and edit them on our behalf. We do not sell your data or use your images to train models.</p>
    </LegalPage>
  );
}
