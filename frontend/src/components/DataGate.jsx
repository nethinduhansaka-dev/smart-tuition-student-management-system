import { useEffect } from "react";
import { loadData, useDataState } from "../data/store";
import { useSession } from "../data/session";
import { RecordLoading } from "../data/recordLoading";
import { DataLoader, PageLoader } from "./Loading";
import { Button, Card, Notice, PageTitle } from "./ui";

function retry() {
  loadData().catch(() => {});
}

export default function DataGate({ children, showPending = false, title }) {
  const { user } = useSession();
  const state = useDataState();
  const userId = user?.id;
  const ready = !!userId && state.userId === userId;
  const error = state.requestUserId === userId ? state.error : "";
  useEffect(() => {
    if (userId && !ready && !error) loadData().catch(() => {});
  }, [userId, ready, error]);

  if (!ready && error)
    return (
      <>
        {title && <PageTitle title={title} />}
        <Card>
          <Notice kind="error">{error}</Notice>
          <Button onClick={retry}>Retry</Button>
        </Card>
      </>
    );
  if (!ready && !showPending)
    return (
      <>
        {title && <PageTitle title={title} />}
        <PageLoader />
      </>
    );
  return (
    <RecordLoading.Provider value={!ready}>
      {!ready && (
        <span className="sr-only" role="status">
          Loading records…
        </span>
      )}
      {ready && state.loading && <DataLoader label="Refreshing records…" />}
      {ready && error && (
        <Notice kind="error">
          Your saved view could not be refreshed. {error}{" "}
          <Button onClick={retry}>Retry</Button>
        </Notice>
      )}
      {children}
    </RecordLoading.Provider>
  );
}
