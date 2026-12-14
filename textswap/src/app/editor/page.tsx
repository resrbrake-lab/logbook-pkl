import type { Metadata } from "next";
import { Editor } from "@/components/editor/Editor";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Editor",
  robots: { index: false, follow: false },
};

export default function EditorPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-6xl px-5 pb-16 pt-4">
        <h1 className="sr-only">Editor</h1>
        <Editor />
      </main>
      <SiteFooter />
    </>
  );
}
