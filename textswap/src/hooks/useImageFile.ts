"use client";

import { useCallback, useEffect, useState } from "react";
import { validateUpload, type Plan } from "@/lib/upload";

export type PickedImage = { file: File; name: string; url: string };

export const SAMPLE_URL = "/samples/sample-menu.png";

/** Validated image picker: owns the object URL and frees it on change/unmount. */
export function useImageFile(plan: Plan = "free") {
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (picked) URL.revokeObjectURL(picked.url);
    };
  }, [picked]);

  const accept = useCallback(
    async (files: FileList | File[] | null | undefined): Promise<boolean> => {
      const list = files ? Array.from(files) : [];
      const file = list[0];
      if (!file) return false;
      if (list.length > 1) {
        setError("Upload one image at a time.");
        return false;
      }
      setBusy(true);
      try {
        const result = await validateUpload(file, plan);
        if (!result.ok) {
          setError(result.message);
          return false;
        }
        setError(null);
        setPicked({ file, name: file.name, url: URL.createObjectURL(file) });
        return true;
      } catch {
        setError("Could not read that file. Try another image.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [plan],
  );

  const loadSample = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error("sample unavailable");
      const blob = await res.blob();
      return await accept([new File([blob], "sample-menu.png", { type: "image/png" })]);
    } catch {
      setError("Could not load the sample image. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }, [accept]);

  return { picked, error, busy, accept, loadSample, setError };
}
