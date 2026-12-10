import { useRef, useState } from "react";
export default function useAction() {
  const lock = useRef(false);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function run(task, success = "Changes saved.", key = true) {
    if (lock.current) return;
    lock.current = true;
    setPending(key);
    setError("");
    setMessage("");
    try {
      const result = await task();
      setMessage(success);
      return result;
    } catch (e) {
      setError(e.message);
      return undefined;
    } finally {
      lock.current = false;
      setPending(null);
    }
  }
  return {
    run,
    busy: pending !== null,
    pending,
    error,
    message,
    setError,
    setMessage,
  };
}
