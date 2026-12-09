import { useEffect, useState } from "react";
import { allRecords } from "../lib/api";

export default function useSlipList(status) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const records = await allRecords(
          "/payment-slips",
          status ? { status } : {},
          { signal },
        );
        if (!signal.aborted) setResult({ records, version, status });
      } catch (error) {
        if (!signal.aborted)
          setResult({ error: error.message, version, status });
      }
    });
    return () => controller.abort();
  }, [status, version]);
  const current =
    result?.status === status && result?.version === version ? result : null;
  return {
    records: current?.records || [],
    error: current?.error,
    loading: !current,
    reload: () => setVersion((v) => v + 1),
  };
}
