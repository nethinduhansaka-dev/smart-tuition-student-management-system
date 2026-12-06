import { useEffect } from "react";
import { loadData, useDataState } from "../data/store";
import { useSession } from "../data/session";
import { Button, Notice } from "./ui";
export default function DataGate({ children }) {
  const { user } = useSession();
  const state = useDataState();
  useEffect(() => {
    if (user && state.userId !== user.id) loadData().catch(() => {});
  }, [user, state.userId]);
  if (state.userId !== user?.id)
    return (
      <div className="page-content">
        <Notice kind={state.error ? "error" : "info"}>
          {state.error || "Loading your records…"}
        </Notice>
        {state.error && (
          <Button onClick={() => loadData().catch(() => {})}>Retry</Button>
        )}
      </div>
    );
  return (
    <>
      {state.error && (
        <Notice kind="error">
          Your last saved view could not be refreshed: {state.error}{" "}
          <Button onClick={() => loadData().catch(() => {})}>Retry</Button>
        </Notice>
      )}
      {children}
    </>
  );
}
