import { useState } from "react";
import {
  Button,
  Card,
  DataTable,
  Field,
  InfoRows,
  Notice,
  PageTitle,
  Stats,
} from "../components/ui";
import { Feedback } from "../components/Records";
import { nameOf, className, moneyMinor } from "../lib/records";
import { useData } from "../data/store";
import { allRecords } from "../lib/api";
import useAction from "../hooks/useAction";
import { exportCSV, exportPDF } from "../lib/utils";
import { MarksEntry } from "./Teacher";

export function AdminDashboard() {
  const d = useData();
  const s = d.summary;
  return (
    <>
      <PageTitle
        title="Admin Dashboard"
        subtitle="Institutional records and operational summary"
      />
      <Stats
        items={[
          { label: "Students", value: s.students, icon: "users" },
          { label: "Teachers", value: s.teachers, icon: "badge" },
          { label: "Classes", value: s.classes, icon: "book" },
          {
            label: "Collected",
            value: moneyMinor(s.finance.collectedMinor),
            icon: "money",
          },
        ]}
      />
      <div className="stack">
        <div className="grid-two">
          <Card title="Quick Actions">
            <div className="form-actions">
              <Button to="/admin/register-student">Register Student</Button>
              <Button to="/admin/create-class" variant="outline">
                Create Class
              </Button>
              <Button to="/admin/record-payment" variant="outline">
                Record Payment
              </Button>
            </div>
          </Card>
          <Card title="Attendance Summary">
            <InfoRows
              rows={Object.entries(s.attendance).map(([label, value]) => [
                label,
                value,
              ])}
            />
          </Card>
        </div>
        <Card title="Recent Payments">
          <DataTable
            headers={["Student", "Amount", "Date", "Receipt"]}
            rows={d.payments.slice(0, 5).map((p) => [
              nameOf(d.students, p.student),
              moneyMinor(p.amountMinor),
              p.date,
              <Button variant="outline" to={`/admin/receipt/${p.id}`}>
                View Receipt
              </Button>,
            ])}
          />
        </Card>
        <Card title="Classes">
          <DataTable
            headers={["Class", "Teacher", "Students", "Schedule"]}
            rows={d.classes.map((c) => [
              c.code,
              nameOf(d.teachers, c.teacher),
              c.students.length,
              `${c.day} ${c.startTime}–${c.endTime}`,
            ])}
          />
        </Card>
      </div>
    </>
  );
}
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
  const d = useData();
  const [preview, setPreview] = useState([]);
  async function generate(e, kind) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    const format = e.nativeEvent.submitter.value;
    a.run(async () => {
      const rows = await allRecords(`/reports/${kind}`, v);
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
      if (!flat.length) return;
      if (format === "csv") exportCSV(kind, flat);
      else
        exportPDF(
          kind,
          flat.map((r) =>
            Object.entries(r)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" | "),
          ),
        );
    }, "Report retrieved.");
  }
  return (
    <>
      <PageTitle title="Reports" />
      <Feedback action={a} />
      <div className="grid-two">
        {["students", "attendance", "payments", "examinations"].map((kind) => (
          <Card
            key={kind}
            title={`${kind[0].toUpperCase() + kind.slice(1)} Report`}
          >
            <form onSubmit={(e) => generate(e, kind)}>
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
                <Button type="submit" value="pdf" disabled={a.busy}>
                  Generate PDF
                </Button>
                <Button
                  variant="outline"
                  type="submit"
                  value="csv"
                  disabled={a.busy}
                >
                  Export CSV
                </Button>
              </div>
            </form>
          </Card>
        ))}
      </div>
      <Card title="Last Report Preview" className="mt-5">
        <DataTable
          headers={preview[0] ? Object.keys(preview[0]) : ["Records"]}
          rows={preview.map(Object.values)}
        />
      </Card>
    </>
  );
}
export function ExaminationResults() {
  return <MarksEntry admin update />;
}

