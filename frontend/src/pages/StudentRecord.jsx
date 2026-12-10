import { useEffect, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import {
  Avatar,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  InfoRows,
  Notice,
  PageTitle,
  Stats,
  Tabs,
} from "../components/ui";
import { PageLoader } from "../components/Loading";
import StudentIdCardPanel from "../components/StudentIdCard";
import { restoreSession, useSession } from "../data/session";
import { api } from "../lib/api";
import { moneyMinor, today } from "../lib/records";
import { Auth } from "./Auth";

const validId = (id) => /^[a-f\d]{24}$/i.test(id);

export function StudentScan() {
  const { id } = useParams();
  const { user, error, loading } = useSession();
  const valid = validId(id);
  useEffect(() => {
    if (valid && loading) restoreSession();
  }, [valid, loading]);
  if (!valid)
    return (
      <EmptyState title="Invalid student card link">
        <Button to="/">Back to portal</Button>
      </EmptyState>
    );
  if (loading)
    return (
      <main id="main-content" className="page-content">
        <PageLoader label="Checking staff sign-in…" />
      </main>
    );
  if (error)
    return (
      <EmptyState title={error}>
        <Button onClick={restoreSession}>Retry</Button>
      </EmptyState>
    );
  if (!user) return <Auth key={id} staffScan />;
  if (user.role === "student")
    return (
      <EmptyState
        title="Staff access required"
        text="Teachers and administrators can use this link after signing in."
      >
        <Button to="/student/dashboard">Back to dashboard</Button>
      </EmptyState>
    );
  return <Navigate to={`/${user.role}/student-record/${id}`} replace />;
}

export function StudentRecord() {
  const { id } = useParams();
  return <RecordLookup key={id} id={id} />;
}

function RecordLookup({ id }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const valid = validId(id);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const { data } = await api(`/students/${id}/record`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ data, attempt });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ error: error.message, status: error.status, attempt });
      }
    });
    return () => controller.abort();
  }, [id, valid, attempt]);
  const current = result?.attempt === attempt ? result : null;
  if (!valid) return <Notice kind="error">Invalid student card link.</Notice>;
  if (!current) return <PageLoader label="Loading student record…" />;
  if (current.error)
    return (
      <Card title="Student record unavailable">
        <Notice kind="error">{current.error}</Notice>
        {current.status !== 404 && (
          <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        )}
      </Card>
    );
  return <RecordView record={current.data} />;
}

const dateDisplay = (value) => (value ? today(new Date(value)) : "—");
const filled = (value) => value ?? "—";
const titleCase = (key) =>
  key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
const profileLabels = {
  dob: "Date of birth",
  nic: "NIC",
  guardian: "Parent or guardian",
};

function RecordView({ record }) {
  const { student, classes, attendance, results, finance } = record;
  const { user } = useSession();
  const admin = user.role === "admin";
  const [params, setParams] = useSearchParams();
  const cardTab = "ID Card";
  const [selected, setSelected] = useState("Profile");
  const [savedPhoto, setSavedPhoto] = useState(null);
  const tab = admin && params.get("tab") === "id-card" ? cardTab : selected;
  function setTab(next) {
    if (next === cardTab) {
      setParams({ tab: "id-card" }, { replace: true });
    } else {
      if (params.has("tab")) setParams({}, { replace: true });
      setSelected(next);
    }
  }
  const classNames = new Map(classes.map((group) => [group.id, group.name]));
  const className = (id) => classNames.get(id) || "Class unavailable";
  const name = student.profile.name || student.username;
  return (
    <>
      <PageTitle title={name} subtitle={`Student ID ${student.username}`}>
        <Avatar
          user={{
            ...student,
            role: "student",
            profile: { ...student.profile, name },
            profileImageUrl: savedPhoto ?? student.photoUrl,
          }}
          alt=""
        />
      </PageTitle>
      <Tabs
        items={[
          "Profile",
          "Classes",
          "Attendance",
          "Results",
          ...(finance ? ["Payments"] : []),
          ...(admin ? [cardTab] : []),
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="stack mt-5">
        {tab === cardTab && (
          <StudentIdCardPanel
            id={student.id}
            admin
            onPhotoSaved={setSavedPhoto}
          />
        )}
        {tab === "Profile" && (
          <Card title="Student profile">
            <InfoRows
              rows={[
                ["Registration ID", student.username],
                ["Account status", <Badge>{student.status}</Badge>],
                ["Registered", dateDisplay(student.createdAt)],
                ["Last updated", dateDisplay(student.updatedAt)],
                ...Object.entries(student.profile)
                  .filter(([, value]) => value !== "" && value != null)
                  .map(([key, value]) => [
                    profileLabels[key] || titleCase(key),
                    String(value),
                  ]),
              ]}
            />
          </Card>
        )}
        {tab === "Classes" && (
          <Card title="Enrolled classes">
            <DataTable
              pageSize={10}
              cardOnMobile
              headers={[
                "Class",
                "Code",
                "Subject",
                "Teacher",
                "Grade",
                "Schedule",
                "Location",
                "Status",
              ]}
              rows={classes.map((group) => ({
                id: group.id,
                cells: [
                  group.name,
                  group.code,
                  filled(group.subject),
                  filled(group.teacher),
                  filled(group.grade),
                  [
                    group.day,
                    group.startTime && group.endTime
                      ? `${group.startTime}–${group.endTime}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" "),
                  filled(group.room),
                  <Badge>{group.status}</Badge>,
                ],
              }))}
              emptyMessage="No enrolled classes are available."
            />
          </Card>
        )}
        {tab === "Attendance" && (
          <Card title="Attendance history">
            <DataTable
              pageSize={10}
              cardOnMobile
              headers={["Session date", "Class", "Status"]}
              rows={attendance.map((row) => ({
                id: row.id,
                cells: [
                  row.date,
                  className(row.class),
                  <Badge>{row.status}</Badge>,
                ],
              }))}
              emptyMessage="No attendance entries are available."
            />
          </Card>
        )}
        {tab === "Results" && (
          <Card title="Assessment results">
            <DataTable
              pageSize={10}
              cardOnMobile
              headers={["Date", "Assessment", "Class", "Mark", "Publication"]}
              rows={results.map((row) => ({
                id: row.id,
                cells: [
                  row.date,
                  row.name,
                  className(row.class),
                  `${row.mark} / ${row.maxMarks}`,
                  row.published ? "Published" : "Draft",
                ],
              }))}
              emptyMessage="No assessment results are available."
            />
          </Card>
        )}
        {tab === "Payments" && finance && (
          <Finance finance={finance} className={className} />
        )}
      </div>
    </>
  );
}

function Finance({ finance, className }) {
  const { fees, payments, slips } = finance;
  return (
    <>
      <Stats
        items={[
          {
            label: "Total fees",
            icon: "money",
            value: moneyMinor(
              fees.reduce((sum, fee) => sum + fee.amountMinor, 0),
            ),
          },
          {
            label: "Recorded payments",
            icon: "money",
            value: moneyMinor(
              payments.reduce((sum, row) => sum + row.amountMinor, 0),
            ),
          },
          {
            label: "Outstanding balance",
            icon: "money",
            value: moneyMinor(
              fees.reduce(
                (sum, fee) => sum + fee.amountMinor - fee.paidMinor,
                0,
              ),
            ),
          },
        ]}
      />
      <Card title="Fee obligations">
        <DataTable
          pageSize={10}
          cardOnMobile
          headers={["Fee", "Class", "Due date", "Total", "Paid", "Outstanding"]}
          rows={fees.map((fee) => ({
            id: fee.id,
            cells: [
              fee.description,
              className(fee.class),
              filled(fee.dueDate),
              moneyMinor(fee.amountMinor),
              moneyMinor(fee.paidMinor),
              moneyMinor(fee.amountMinor - fee.paidMinor),
            ],
          }))}
          emptyMessage="No fee obligations are recorded."
        />
      </Card>
      <Card title="Payment history">
        <DataTable
          pageSize={10}
          cardOnMobile
          headers={[
            "Date",
            "Class",
            "Amount",
            "Method",
            "Reference",
            "Receipt",
          ]}
          rows={payments.map((row) => ({
            id: row.id,
            cells: [
              row.date,
              className(row.class),
              moneyMinor(row.amountMinor),
              row.method,
              filled(row.reference),
              <Button variant="outline" to={`/admin/receipt/${row.id}`}>
                View receipt
              </Button>,
            ],
          }))}
          emptyMessage="No payments are recorded."
        />
      </Card>
      <Card title="Payment slip submissions">
        <DataTable
          pageSize={10}
          cardOnMobile
          headers={[
            "Transfer date",
            "Class",
            "Amount",
            "Reference",
            "Decision",
            "Reason",
          ]}
          rows={slips.map((row) => ({
            id: row.id,
            cells: [
              row.date,
              className(row.class),
              moneyMinor(row.amountMinor),
              row.reference,
              <Badge>{row.status}</Badge>,
              filled(row.reason),
            ],
          }))}
          emptyMessage="No payment slips are recorded."
        />
      </Card>
    </>
  );
}
