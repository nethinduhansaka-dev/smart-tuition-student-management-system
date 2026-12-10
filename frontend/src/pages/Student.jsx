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
  Avatar,
  SearchBox,
  Stats,
  EmptyState,
} from "../components/ui";
import { Profile } from "../components/Records";
import { PageLoader } from "../components/Loading";
import { nameOf, className, moneyMinor } from "../lib/records";
import { loadData, useData, useDataState } from "../data/store";
import { useRecordLoading } from "../data/recordLoading";
import { api } from "../lib/api";
import { match } from "../lib/utils";
import { DocumentActions } from "../components/DocumentPreview";

const receiptBrandAssets =
  (import.meta.env?.BASE_URL ?? "/") + "images/branding/";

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
      <PageTitle title="Class Details" subtitle={c.name}>
        <Button
          variant="outline"
          icon="file"
          to={`/student/documents?type=class-information&class=${c.id}`}
        >
          Class PDF
        </Button>
      </PageTitle>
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
          <Card key={t.id} title={t.profile.name} action={<Avatar user={{ ...t, role: "teacher" }} alt="" loading="lazy" />}>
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
      >
        <Button icon="upload" to="/student/upload-payment-slip">
          Upload Payment Slip
        </Button>
      </PageTitle>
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
            "Invoice",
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
            <Button
              variant="outline"
              to={`/student/documents?type=fee-invoice&fee=${f.id}`}
            >
              Invoice PDF
            </Button>,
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
          value: d.summary?.attendance[status],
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
      label="Published examination results"
      cardOnMobile
      emptyMessage="No published results yet."
      headers={["Assessment", "Class", "Date", "Mark", "Maximum", "Rank"]}
      rows={d.examinations.flatMap((e) =>
        e.results.map((r) => [
          e.name,
          className(d, e.class),
          e.date,
          r.mark,
          e.maxMarks,
          r.rank == null ? "—" : `${r.rank} of ${e.rankedCount}`,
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
  const { loading } = useDataState();
  function refresh() {
    loadData().catch(() => {});
  }
  useEffect(refresh, []);
  return (
    <>
      <PageTitle
        title="Rank"
        subtitle="Your position among students with a mark in each published exam"
      >
        <Button variant="outline" loading={loading} onClick={refresh}>
          Refresh Results
        </Button>
      </PageTitle>
      <Card>
        <ResultTable />
        <p className="receipt-note">
          Equal marks share a rank. If two students tie for first, the next
          student ranks third.
        </p>
      </Card>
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
  const loading = useRecordLoading();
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
        {loading ? (
          <PageLoader compact label="Loading notices…" />
        ) : (
          !d.announcements.length && <p>No notices.</p>
        )}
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
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Let Strict Mode discard the rehearsal effect before starting a request.
    queueMicrotask(async () => {
      if (signal.aborted) return;
      let data = null;
      let error = "";
      try {
        ({ data } = await api(`/payments/${id}/receipt`, { signal }));
      } catch (failure) {
        error = failure.message;
      } finally {
        if (!signal.aborted) setResult({ id, request, data, error });
      }
    });
    return () => controller.abort();
  }, [id, request]);
  const state = result?.id === id && result.request === request ? result : null;
  const p = state?.data;
  return (
    <>
      <PageTitle title="Payment Receipt" />
      {!state ? (
        <PageLoader label="Loading receipt…" />
      ) : state.error || !p ? (
        <Card>
          <Notice kind="error">
            {state.error || "The receipt was not found."}
          </Notice>
          <Button variant="outline" onClick={() => setRequest(request + 1)}>
            Retry
          </Button>
        </Card>
      ) : (
        <Card title="Payment details">
          <picture className="institute-logo payment-receipt-logo">
            <source
              srcSet={receiptBrandAssets + "ziyora-logo.webp"}
              type="image/webp"
            />
            <img
              src={receiptBrandAssets + "ziyora-logo.png"}
              width="620"
              height="620"
              alt="Ziyora Educational Institute"
            />
          </picture>
          <InfoRows
            rows={[
              ["Receipt number", p.number],
              ["Student", p.student.name],
              ["Registration ID", p.student.registration || p.student.id],
              ["Parent / guardian", p.student.guardian],
              ["Class", p.class?.name],
              ["Subject", p.class?.subject],
              ["Teacher", p.class?.teacher],
              ["Fee description", p.feeDescription],
              [
                "Total fee",
                p.totalMinor === undefined
                  ? undefined
                  : moneyMinor(p.totalMinor),
              ],
              ["This payment", moneyMinor(p.amountMinor)],
              [
                "Balance after payment",
                p.balanceMinor === undefined
                  ? undefined
                  : moneyMinor(p.balanceMinor),
              ],
              ["Fee status after payment", p.status],
              ["Payment date", p.date],
              ["Method", p.method],
              ["Reference", p.reference || "—"],
            ].filter(([, value]) => value)}
          />
          <div className="form-actions">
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
          <DocumentActions
            key={p.number}
            type="payment-receipt"
            filters={{ payment: p.number }}
            title="Payment Receipt"
          />
        </Card>
      )}
    </>
  );
}
