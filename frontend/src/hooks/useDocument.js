import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import useAction from "./useAction";

export default function useDocument() {
  const [preview, setPreview] = useState(null);
  const action = useAction();
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  function open(type, filters, title, key = true) {
    return action.run(
      async () => {
        const request = new AbortController();
        current.current = request;
        setPreview(null);
        try {
          const query = new URLSearchParams(filters);
          const { pdf, filename } = await api(`/documents/${type}?${query}`, {
            signal: request.signal,
            responseType: "document",
          });
          request.signal.throwIfAborted();
          setPreview({
            title,
            url: URL.createObjectURL(pdf),
            filename: filename || `Ziyora_${type.replaceAll("-", "_")}.pdf`,
            printSize:
              type === "student-id-card"
                ? "ID-1 (85.60 × 53.98 mm)"
                : type === "payment-receipt"
                  ? "A5"
                  : "A4",
          });
        } finally {
          if (current.current === request) current.current = null;
        }
      },
      "",
      key,
    );
  }
  return { action, open, preview, clear: () => setPreview(null) };
}
