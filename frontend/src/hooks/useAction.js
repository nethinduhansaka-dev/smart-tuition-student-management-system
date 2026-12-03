import { useRef, useState } from "react";
export default function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function run(task, success = "Changes saved.") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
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
      setBusy(false);
    }
  }
  return { run, busy, error, message, setError, setMessage };
}
