"use client";
import { useCallback, useState } from "react";
import type { CertificateLayout } from "@/lib/certificate-layout";

export function useCertificateHistory(initial: CertificateLayout) {
  const [state, setState] = useState({
    past: [] as CertificateLayout[],
    present: initial,
    future: [] as CertificateLayout[],
  });
  const preview = useCallback(
    (present: CertificateLayout) =>
      setState((previous) => ({ ...previous, present })),
    [],
  );
  const commit = useCallback(
    (present: CertificateLayout, before?: CertificateLayout) =>
      setState((previous) => {
        const base = before ?? previous.present;
        if (JSON.stringify(base) === JSON.stringify(present)) return previous;
        return {
          past: [...previous.past, base].slice(-100),
          present,
          future: [],
        };
      }),
    [],
  );
  const undo = useCallback(
    () =>
      setState((previous) =>
        previous.past.length
          ? {
              past: previous.past.slice(0, -1),
              present: previous.past[previous.past.length - 1],
              future: [previous.present, ...previous.future],
            }
          : previous,
      ),
    [],
  );
  const redo = useCallback(
    () =>
      setState((previous) =>
        previous.future.length
          ? {
              past: [...previous.past, previous.present],
              present: previous.future[0],
              future: previous.future.slice(1),
            }
          : previous,
      ),
    [],
  );
  return {
    layout: state.present,
    preview,
    commit,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
