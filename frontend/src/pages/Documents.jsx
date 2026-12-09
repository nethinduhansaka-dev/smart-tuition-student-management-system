import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ActionFields,
  Button,
  Card,
  Field,
  Notice,
  PageTitle,
} from "../components/ui";
import { DocumentPreview } from "../components/DocumentPreview";
import { Feedback } from "../components/Records";
import { PageLoader } from "../components/Loading";
import { useData } from "../data/store";
import { useSession } from "../data/session";
import useDocument from "../hooks/useDocument";
import { api } from "../lib/api";
import { className, moneyMinor, nameOf, options, today } from "../lib/records";

const labels = {
  student: "Student",
  teacher: "Teacher",
  class: "Tuition class",
  subject: "Subject",
  fee: "Fee obligation",
  payment: "Payment",
  from: "From",
  to: "Through",
  month: "Month",
  attendanceStatus: "Attendance status",
  paymentStatus: "Payment status",
};

function documentField(name, data) {
  if (name === "from" || name === "to") return { type: "date" };
  if (name === "month") return { type: "month" };
  if (name === "attendanceStatus")
    return { options: ["Present", "Absent", "Late"] };
  if (name === "paymentStatus")
    return { options: ["Paid", "Partially paid", "Unpaid"] };
  if (name === "fee" || name === "payment") {
    const rows = name === "fee" ? data.fees : data.payments;
    return {
      options: rows.map((row) => ({
        value: row.id,
        label: [
          row.date || row.dueDate,
          nameOf(data.students, row.student),
          className(data, row.class),
          row.description,
          moneyMinor(row.amountMinor),
          row.id.slice(-6),
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    };
  }
  return { options: options(data[name === "class" ? "classes" : name + "s"]) };
}

function DocumentForm({ catalog, params }) {
  const d = useData();
  const { user } = useSession();
  const [type, setType] = useState(
    () =>
      catalog.find((item) => item.key === params.get("type"))?.key ||
      catalog[0].key,
  );
  const { action, open, preview, clear } = useDocument();
  const definition = catalog.find((item) => item.key === type);
  const fields = [
    ...(definition.target ? [definition.target] : []),
    ...definition.filters,
  ];
  const groups = Map.groupBy(catalog, (item) => item.group);
  function submit(event) {
    event.preventDefault();
    const filters = Object.fromEntries(
      [...new FormData(event.currentTarget)].filter(([, value]) => value),
    );
    open(type, filters, definition.title);
  }
  return (
    <div className="stack">
      <Card title="Prepare a document">
        <form onSubmit={submit}>
          <ActionFields disabled={action.busy}>
            <label className="field">
              <span>Document type</span>
              <select
                value={type}
                onChange={(event) => {
                  setType(event.target.value);
                  action.setError("");
                  clear();
                }}
              >
                {[...groups].map(([group, items]) => (
                  <optgroup key={group} label={group}>
                    {items.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <div className="form-grid mt-4" key={type}>
              {fields.map((name) => (
                <Field
                  key={name}
                  name={name}
                  label={labels[name]}
                  required={definition.target === name}
                  defaultValue={
                    (params.get("type") === type ? params.get(name) : "") ||
                    (definition.target === name && name === user.role
                      ? user.id
                      : name === "month"
                        ? today().slice(0, 7)
                        : "")
                  }
                  {...documentField(name, d)}
                />
              ))}
            </div>
            <div className="form-actions">
              <Button type="submit" icon="file" loading={action.busy}>
                Preview PDF
              </Button>
            </div>
          </ActionFields>
        </form>
        <Feedback action={action} />
      </Card>
      <DocumentPreview preview={preview} onClose={clear} />
    </div>
  );
}

export function Documents() {
  const [params] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const request = new AbortController();
    queueMicrotask(async () => {
      if (request.signal.aborted) return;
      try {
        const { data } = await api("/documents", { signal: request.signal });
        if (!request.signal.aborted) setResult({ data, attempt });
      } catch (error) {
        if (!request.signal.aborted)
          setResult({ error: error.message, attempt });
      }
    });
    return () => request.abort();
  }, [attempt]);
  const current = result?.attempt === attempt ? result : null;
  return (
    <>
      <PageTitle
        title="Documents"
        subtitle="Generate reports, receipts and class records from STSMS."
      />
      {!current ? (
        <PageLoader label="Loading document types…" />
      ) : current.error ? (
        <Card>
          <Notice kind="error">{current.error}</Notice>
          <Button onClick={() => setAttempt(attempt + 1)}>Retry</Button>
        </Card>
      ) : current.data.length ? (
        <DocumentForm
          catalog={current.data}
          params={params}
          key={params.toString()}
        />
      ) : (
        <Card>No documents are available for this account.</Card>
      )}
    </>
  );
}
