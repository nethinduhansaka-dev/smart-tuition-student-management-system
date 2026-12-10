import { useEffect, useRef, useState } from "react";
import {
  ActionFields,
  Button,
  Card,
  DataTable,
  Field,
  Notice,
  PageTitle,
  Stats,
} from "../components/ui";
import { Feedback } from "../components/Records";
import { DataLoader } from "../components/Loading";
import { nameOf, className, moneyMinor } from "../lib/records";
import { useData } from "../data/store";
import { allRecords } from "../lib/api";
import useAction from "../hooks/useAction";
import { exportCSV } from "../lib/utils";
import { DocumentPreview } from "../components/DocumentPreview";
import useDocument from "../hooks/useDocument";
import { MarksEntry } from "./Teacher";

export function FinancialInformation() {
  const d = useData();
  const f = d.summary.finance;
  const months = Object.groupBy(d.payments, (p) => p.date.slice(0, 7));
  return (
    <>
      <PageTitle
        title="Financial Information"
        subtitle="Totals derived from stored obligations and recorded payments"
      />
      <Stats
        items={[
          { label: "Assessed Fees", value: moneyMinor(f.assessedMinor) },
          { label: "Collected", value: moneyMinor(f.collectedMinor) },
          { label: "Outstanding", value: moneyMinor(f.outstandingMinor) },
        ]}
      />
      <Card title="Monthly Collections">
        <DataTable
          headers={["Month", "Payments", "Collected"]}
          rows={Object.entries(months)
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([month, rows]) => [
              month,
              rows.length,
              moneyMinor(rows.reduce((n, p) => n + p.amountMinor, 0)),
            ])}
        />
      </Card>
    </>
  );
}
export function SystemAnalytics() {
  const d = useData();
  return (
    <>
      <PageTitle title="System Analytics" />
      <Stats
        items={[
          { label: "Registered Accounts", value: d.users.length },
          {
            label: "Active Accounts",
            value: d.users.filter((u) => u.status === "Active").length,
          },
          { label: "Classes", value: d.classes.length },
          { label: "Examinations", value: d.examinations.length },
        ]}
      />
      <Notice kind="warning">
        Infrastructure uptime, CPU and login analytics are not collected by this
        prototype.
      </Notice>
    </>
  );
}
export function Reports() {
  const a = useAction();
  const document = useDocument();
  const d = useData();
  const [preview, setPreview] = useState([]);
  const [hasPreview, setHasPreview] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function generate(e, kind) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    const format = e.nativeEvent.submitter?.value || "pdf";
    if (format === "pdf") {
      const types = {
        students: ["student-directory", "Student Directory"],
        attendance: ["daily-attendance", "Daily Attendance Report"],
        payments: ["payment-history", "Payment History Report"],
        examinations: ["examination-results", "Examination Results Report"],
      };
      const [type, title] = types[kind];
      await document.open(type, v, title, kind);
      return;
    }
    a.run(
      async () => {
        document.clear();
        document.action.setError("");
        const controller = new AbortController();
        request.current = controller;
        const rows = await allRecords(`/reports/${kind}`, v, {
          signal: controller.signal,
        });
        const flat = rows.flatMap((r) =>
          kind === "attendance"
            ? r.entries.map((x) => ({
                date: r.date,
                class: className(d, r.class),
                student: nameOf(d.students, x.student),
                status: x.status,
              }))
            : kind === "examinations"
              ? r.results.map((x) => ({
                  date: r.date,
                  examination: r.name,
                  class: className(d, r.class),
                  student: nameOf(d.students, x.student),
                  mark: x.mark,
                  maximum: r.maxMarks,
                  published: r.published,
                }))
              : kind === "payments"
                ? [
                    {
                      date: r.date,
                      receipt: r.id,
                      student: nameOf(d.students, r.student),
                      amount: moneyMinor(r.amountMinor),
                      method: r.method,
                    },
                  ]
                : [
                    {
                      username: r.username,
                      name: r.profile.name,
                      status: r.status,
                      createdAt: r.createdAt,
                    },
                  ],
        );
        setPreview(flat);
        setHasPreview(true);
        if (flat.length) exportCSV(kind, flat);
      },
      "Report retrieved.",
      `${kind}:${format}`,
    );
  }
  return (
    <>
      <PageTitle title="Reports" />
      <Feedback action={a} />
      <Feedback action={document.action} />
      <div className="grid-two">
        {["students", "attendance", "payments", "examinations"].map((kind) => (
          <Card
            key={kind}
            title={`${kind[0].toUpperCase() + kind.slice(1)} Report`}
          >
            <form onSubmit={(e) => generate(e, kind)}>
              <ActionFields disabled={a.busy || document.action.busy}>
                <div className="form-grid">
                  <Field label="From" name="from" type="date" required />
                  <Field label="To" name="to" type="date" required />
                </div>
                <p className="receipt-note">
                  {kind === "students"
                    ? "Filters registration date."
                    : "Filters the recorded event date."}
                </p>
                <div className="form-actions">
                  <Button
                    type="submit"
                    value="pdf"
                    loading={document.action.pending === kind}
                  >
                    Preview PDF
                  </Button>
                  <Button
                    variant="outline"
                    type="submit"
                    value="csv"
                    loading={a.pending === `${kind}:csv`}
                  >
                    Export CSV
                  </Button>
                </div>
              </ActionFields>
            </form>
          </Card>
        ))}
      </div>
      <DocumentPreview preview={document.preview} onClose={document.clear} />
      {!document.preview && !document.action.busy && (
        <Card title="CSV Report Preview" className="mt-5">
          {a.busy && <DataLoader label="Retrieving report…" />}
          <DataTable
            headers={preview[0] ? Object.keys(preview[0]) : ["Records"]}
            rows={preview.map(Object.values)}
            loading={a.busy}
            emptyMessage={
              hasPreview
                ? "No records match this report’s date range."
                : "Generate a report to preview the results."
            }
          />
        </Card>
      )}
    </>
  );
}
export function ExaminationResults() {
  return <MarksEntry admin update />;
}
