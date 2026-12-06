import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Badge,
  Button,
  Card,
  DataTable,
  InfoRows,
  Notice,
  PageTitle,
  SearchBox,
  Stats,
  EmptyState,
} from "../components/ui";
import { Profile } from "../components/Records";
import { nameOf, className, moneyMinor } from "../lib/records";
import { useData } from "../data/store";
import { useSession } from "../data/session";
import { api } from "../lib/api";
import { exportPDF, match } from "../lib/utils";

export function StudentDashboard() {
  const d = useData();
  const { user } = useSession();
  const s = d.summary;
  return (
    <>
      <PageTitle
        title={`Welcome, ${user.profile.name}`}
        subtitle="Your classes, academic records and payments"
      />
      <Stats
        items={[
          { label: "Registered Classes", value: s.classes, icon: "book" },
          {
            label: "Recorded Attendance",
            value: s.attendance.recorded,
            icon: "check",
          },
          { label: "Published Results", value: s.results, icon: "file" },
          {
            label: "Outstanding Fees",
            value: moneyMinor(s.finance.outstandingMinor),
            icon: "money",
            danger: s.finance.outstandingMinor > 0,
          },
        ]}
      />
      <div className="stack">
        <div className="grid-two">
          <Card title="Class Schedule">
            <InfoRows
              rows={d.classes.map((c) => [
                c.name,
                `${c.day} ${c.startTime}–${c.endTime}`,
              ])}
            />
            <Button variant="ghost" to="/student/class-schedule">
              View Schedule
            </Button>
          </Card>
          <Card title="Recent Notices">
            {d.announcements.slice(0, 4).map((n) => (
              <div className="notification-list" key={n.id}>
                <strong>{n.title}</strong>
                <p>{n.content}</p>
                <small>{n.date}</small>
              </div>
            ))}
            {!d.announcements.length && <p>No notices.</p>}
          </Card>
        </div>
        <Card title="Published Results">
          <ResultTable />
        </Card>
      </div>
    </>
  );
}
export function StudentProfile() {
  return <Profile />;
}
export function RegisteredClasses() {
  const d = useData();
  const [query, setQuery] = useState("");
  return (
    <>
      <PageTitle title="Registered Classes" />
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder="Search classes..."
      />
      <div className="grid-two mt-5">
        {d.classes
          .filter((c) => match(c, query))
          .map((c) => (
            <Card key={c.id} title={c.name} action={<Badge>{c.status}</Badge>}>
              <InfoRows
                rows={[
                  ["Code", c.code],
                  ["Subject", nameOf(d.subjects, c.subject)],
                  ["Teacher", nameOf(d.teachers, c.teacher)],
                  ["Schedule", `${c.day} ${c.startTime}–${c.endTime}`],
                ]}
              />
              <Button
                className="mt-4"
                variant="outline"
                to={`/student/class-details/${c.id}`}
              >
                View Details
              </Button>
            </Card>
          ))}
      </div>
      {!d.classes.length && <EmptyState title="No enrolled classes" />}
    </>
  );
}
export function ClassDetails() {
  const { id } = useParams();
  const d = useData();
  const c = d.classes.find((c) => c.id === id);
  return c ? (
    <>
      <PageTitle title="Class Details" subtitle={c.name} />
      <Card>
        <InfoRows
          rows={[
            ["Code", c.code],
            ["Subject", nameOf(d.subjects, c.subject)],
            ["Teacher", nameOf(d.teachers, c.teacher)],
            ["Schedule", `${c.day} ${c.startTime}–${c.endTime}`],
            ["Room", c.room],
            ["Students", c.enrolledCount],
            ["Status", c.status],
          ]}
        />
      </Card>
    </>
  ) : (
    <EmptyState title="Class not found" />
  );
}
export function Schedule() {
  const d = useData();
  return (
    <>
      <PageTitle title="Class Schedule" />
      <Card>
        <DataTable
          headers={["Day", "Time", "Class", "Subject", "Teacher", "Room"]}
          rows={d.classes.map((c) => [
            c.day,
            `${c.startTime}–${c.endTime}`,
            c.code,
            nameOf(d.subjects, c.subject),
            nameOf(d.teachers, c.teacher),
            c.room,
          ])}
        />
      </Card>
    </>
  );
}
export function TeacherDirectory() {
  const d = useData();
  return (
    <>
      <PageTitle
        title="Teacher Information"
        subtitle="Teachers assigned to your enrolled classes"
      />
      <div className="grid-two">
        {d.teachers.map((t) => (
          <Card key={t.id} title={t.profile.name}>
            <InfoRows
              rows={[
                ["Specialisation", t.profile.specialisation || "—"],
                ["Email", t.profile.email],
                ["Phone", t.profile.phone],
              ]}
            />
          </Card>
        ))}
      </div>
    </>
  );
}
export function ClassFees() {
  const d = useData();
  const f = d.summary.finance;
  return (
    <>
      <PageTitle
        title="Class Fees"
        subtitle="Fees explicitly recorded by your institute"
      />
      <Stats
        items={[
          { label: "Total Fees", value: moneyMinor(f.assessedMinor) },
          { label: "Paid", value: moneyMinor(f.collectedMinor) },
          {
            label: "Outstanding",
            value: moneyMinor(f.outstandingMinor),
            danger: f.outstandingMinor > 0,
          },
        ]}
      />
      <Card title="Fee Breakdown">
        <DataTable
          headers={[
            "Fee Item",
            "Class",
            "Amount",
            "Paid",
            "Due Date",
            "Status",
          ]}
          rows={d.fees.map((f) => [
            f.description,
            className(d, f.class),
            moneyMinor(f.amountMinor),
            moneyMinor(f.paidMinor),
            f.dueDate || "Not specified",
            <Badge>
              {f.paidMinor === f.amountMinor ? "Paid" : "Outstanding"}
            </Badge>,
          ])}
        />
      </Card>
    </>
  );
}
export function StudentAttendance() {
  const d = useData();
  return (
    <>
      <PageTitle title="Attendance" />
      <Stats
        items={["present", "absent", "late"].map((status) => ({
          label: status[0].toUpperCase() + status.slice(1),
          value: d.summary.attendance[status],
        }))}
      />
      <Card title="Attendance Records">
        <DataTable
          headers={["Date", "Class", "Status"]}
          rows={d.attendance.flatMap((a) =>
            a.entries.map((e) => [
              a.date,
              className(d, a.class),
              <Badge>{e.status}</Badge>,
            ]),
          )}
        />
      </Card>
    </>
  );
}
function ResultTable() {
  const d = useData();
  return (
    <DataTable
      headers={["Assessment", "Class", "Date", "Mark", "Maximum"]}
      rows={d.examinations.flatMap((e) =>
        e.results.map((r) => [
          e.name,
          className(d, e.class),
          e.date,
          r.mark,
          e.maxMarks,
        ]),
      )}
    />
  );
}
export function StudentResults() {
  return (
    <>
      <PageTitle
        title="Marks & Results"
        subtitle="Your published examination results"
      />
      <Card>
        <ResultTable />
      </Card>
    </>
  );
}
export function StudentRank() {
  return (
    <>
      <PageTitle title="Rank" />
      <Notice kind="warning">
        Class ranking is not available until the institute confirms its ranking
        and privacy rules.
      </Notice>
    </>
  );
}
export function AcademicPerformance() {
  return (
    <>
      <PageTitle title="Academic Performance" />
      <Card title="Published Assessment History">
        <ResultTable />
      </Card>
      <p className="receipt-note">
        Results are shown with their configured maximum marks. No grading scale
        or cross-examination weighting has been assumed.
      </p>
    </>
  );
}
export function Notifications() {
  const d = useData();
  return (
    <>
      <PageTitle title="Notifications" />
      <Card title="Institute Notices">
        <div className="notification-list">
          {d.announcements.map((n) => (
            <div key={n.id}>
              <strong>{n.title}</strong>
              <p>{n.content}</p>
              <small>{n.date}</small>
            </div>
          ))}
        </div>
        {!d.announcements.length && <EmptyState title="No notices" />}
      </Card>
    </>
  );
}
export function PaymentHistory() {
  const d = useData();
  const [query, setQuery] = useState("");
  return (
    <>
      <PageTitle title="Payment History" />
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder="Search reference or date..."
      />
      <Card className="mt-4">
        <DataTable
          cardOnMobile
          headers={[
            "Receipt",
            "Amount",
            "Date",
            "Method",
            "Reference",
            "Action",
          ]}
          rows={d.payments
            .filter((p) => match(p, query))
            .map((p) => [
              p.id,
              moneyMinor(p.amountMinor),
              p.date,
              p.method,
              p.reference || "—",
              <Button variant="outline" to={`/student/receipt/${p.id}`}>
                Receipt
              </Button>,
            ])}
        />
      </Card>
    </>
  );
}
export function UploadSlip() {
  return (
    <>
      <PageTitle title="Upload Payment Slip" />
      <Notice kind="warning">
        Payment-slip submission is not enabled. Contact the institute to have
        your payment recorded and receive a receipt.
      </Notice>
    </>
  );
}
export function OnlinePayment() {
  return (
    <>
      <PageTitle title="Online Payment" />
      <Notice kind="warning">
        Online payments are not enabled. No payment gateway is connected.
      </Notice>
      <ClassFees />
    </>
  );
}
export function Receipt() {
  const { id, role } = useParams();
  const [state, setState] = useState({ data: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    api(`/payments/${id}/receipt`, { signal: controller.signal })
      .then((r) => setState({ data: r.data, error: "" }))
      .catch((e) => {
        if (e.name !== "AbortError") setState({ data: null, error: e.message });
      });
    return () => controller.abort();
  }, [id]);
  const p = state.data;
  return (
    <>
      <PageTitle title="Payment Receipt" />
      {state.error ? (
        <Notice kind="error">{state.error}</Notice>
      ) : !p ? (
        <p role="status">Loading receipt…</p>
      ) : (
        <Card title="Ziyora Institute — Payment Receipt">
          <InfoRows
            rows={[
              ["Receipt number", p.number],
              ["Student", p.student.name],
              ["Student ID", p.student.id],
              ["Amount", moneyMinor(p.amountMinor)],
              ["Payment date", p.date],
              ["Method", p.method],
              ["Reference", p.reference || "—"],
            ]}
          />
          <div className="form-actions">
            <Button
              onClick={() =>
                exportPDF(`Receipt ${p.number}`, [
                  `Student: ${p.student.name}`,
                  `Receipt: ${p.number}`,
                  `Amount: ${moneyMinor(p.amountMinor)}`,
                  `Date: ${p.date}`,
                  `Method: ${p.method}`,
                  `Reference: ${p.reference || "—"}`,
                ])
              }
            >
              Download PDF
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              Print
            </Button>
            <Button
              variant="ghost"
              to={
                role === "admin"
                  ? "/admin/manage-payments"
                  : "/student/payment-history"
              }
            >
              Back to Payments
            </Button>
          </div>
        </Card>
      )}
    </>
  );
  
}
