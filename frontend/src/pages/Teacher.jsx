import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ActionFields,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  InfoRows,
  PageTitle,
  PersonName,
  SearchBox,
  EmptyState,
} from "../components/ui";
import { Feedback, Profile } from "../components/Records";
import { options, nameOf, className, today } from "../lib/records";
import { mutate, useData } from "../data/store";
import useAction from "../hooks/useAction";
import { PageLoader } from "../components/Loading";
import { useRecordLoading } from "../data/recordLoading";
import { match } from "../lib/utils";
import { useSession } from "../data/session";

export function TeacherProfile() {
  return <Profile />;
}
export function AssignedClasses() {
  const d = useData();
  return (
    <>
      <PageTitle title="Assigned Classes" />
      <div className="grid-three">
        {d.classes.map((c) => (
          <Card key={c.id} title={c.code} action={<Badge>{c.status}</Badge>}>
            <InfoRows
              rows={[
                ["Subject", nameOf(d.subjects, c.subject)],
                ["Students", c.students.length],
                ["Schedule", `${c.day} ${c.startTime}–${c.endTime}`],
                ["Room", c.room],
              ]}
            />
            <div className="form-actions">
              <Button variant="outline" to={`/teacher/students?class=${c.id}`}>
                Students
              </Button>
              <Button
                variant="outline"
                to={`/teacher/attendance-management?class=${c.id}`}
              >
                Attendance
              </Button>
              <Button
                variant="outline"
                to={`/teacher/enter-marks?class=${c.id}`}
              >
                Marks
              </Button>
            </div>
          </Card>
        ))}
      </div>
      {!d.classes.length && <EmptyState title="No assigned classes" />}
    </>
  );
}
export function TeacherStudents({ filter = false }) {
  const d = useData();
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(params.get("class") || "");
  const [query, setQuery] = useState("");
  const roster = d.classes.find((c) => c.id === selected)?.students;
  return (
    <>
      <PageTitle title={filter ? "Filter Students" : "Students"} />
      <div className="toolbar">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="Search students..."
        />
        <Field
          label="Class"
          options={[
            { value: "", label: "All assigned classes" },
            ...options(d.classes),
          ]}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        />
      </div>
      <Card>
        <DataTable
          cardOnMobile
          headers={["Student ID", "Name", "Grade", "Classes"]}
          rows={d.students
            .filter(
              (s) => (!roster || roster.includes(s.id)) && match(s, query),
            )
            .map((s) => [
              s.id,
              <PersonName person={s} />,
              s.profile.grade || "—",
              d.classes
                .filter((c) => c.students.includes(s.id))
                .map((c) => c.code)
                .join(", "),
            ])}
        />
      </Card>
    </>
  );
}
export function AttendanceManagement({ admin = false }) {
  const d = useData();
  const a = useAction();
  const loading = useRecordLoading();
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(params.get("class") || "");
  const [date, setDate] = useState(today());
  const c = d.classes.find((c) => c.id === selected);
  const saved = d.attendance.find(
    (a) => a.class === selected && a.date === date,
  );
  return (
    <>
      <PageTitle
        title={admin ? "Manage Attendance" : "Attendance Management"}
        subtitle="Record attendance for an enrolled class roster"
      />
      <Feedback action={a} />
      <Card title="Class session" className="mb-5">
        <ActionFields disabled={a.busy}>
          <div className="form-grid">
            <Field
              label="Class"
              options={options(d.classes)}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            />
            <Field
              label="Session date"
              type="date"
              max={today()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </ActionFields>
      </Card>
      {loading ? null : c ? (
        <AttendanceForm
          key={`${c.id}-${date}-${saved?.revision ?? "new"}`}
          c={c}
          date={date}
          saved={saved}
          action={a}
        />
      ) : (
        <EmptyState title="Select a class to load its students" />
      )}
      <Card title="Saved Sessions" className="mt-5">
        <DataTable
          headers={["Date", "Class", "Present", "Absent", "Late", "Action"]}
          rows={d.attendance
            .filter((r) => !selected || r.class === selected)
            .map((r) => [
              r.date,
              className(d, r.class),
              ...["Present", "Absent", "Late"].map(
                (status) => r.entries.filter((e) => e.status === status).length,
              ),
              <Button
                variant="outline"
                disabled={a.busy}
                onClick={() => {
                  setSelected(r.class);
                  setDate(r.date);
                }}
              >
                View / Edit
              </Button>,
            ])}
        />
      </Card>
    </>
  );
}
function AttendanceForm({ c, date, saved, action: a }) {
  const d = useData();
  const students = d.students.filter((s) => c.students.includes(s.id));
  const [entries, setEntries] = useState(
    Object.fromEntries(
      (saved?.entries || []).map((e) => [e.student, e.status]),
    ),
  );
  return (
    <Card title="Student Attendance">
      <ActionFields disabled={a.busy}>
        <DataTable
          pageSize={1000}
          headers={["Student", "Status"]}
          rows={students.map((s) => [
            s.profile.name,
            <Field
              label={`Attendance for ${s.profile.name}`}
              options={["Present", "Absent", "Late"]}
              value={entries[s.id] || ""}
              onChange={(e) =>
                setEntries({ ...entries, [s.id]: e.target.value })
              }
            />,
          ])}
        />
        <p className="receipt-note">
          Select a status for every student. Late entries are reported
          separately; no attendance threshold is assumed.
        </p>
        <div className="form-actions">
          <Button
            disabled={!students.length}
            loading={a.busy}
            onClick={() =>
              a.run(async () => {
                if (students.some((s) => !entries[s.id]))
                  throw new Error("Select attendance for every student.");
                await mutate("/attendance", "PUT", {
                  class: c.id,
                  date,
                  ...(saved ? { revision: saved.revision } : {}),
                  entries: students.map((s) => ({
                    student: s.id,
                    status: entries[s.id],
                  })),
                });
              })
            }
          >
            Save Attendance
          </Button>
        </div>
      </ActionFields>
    </Card>
  );
}
export function MarksEntry({ update = false, admin = false }) {
  const d = useData();
  const a = useAction();
  const loading = useRecordLoading();
  const [params] = useSearchParams();
  const [selected, setSelected] = useState("");
  const exams = d.examinations.filter(
    (e) => !params.get("class") || e.class === params.get("class"),
  );
  const exam = exams.find((e) => e.id === selected);
  return (
    <>
      <PageTitle
        title={
          admin
            ? "Examination Results"
            : update
              ? "Update Results"
              : "Enter Marks"
        }
        subtitle="Only assigned teachers can save and publish marks. Maximum marks are configured per examination."
      />
      <Feedback action={a} />
      <Card title="Select Assessment" className="mb-5">
        {loading ? (
          <PageLoader compact label="Loading examinations…" />
        ) : (
          <>
            <Field
              label="Examination"
              disabled={a.busy}
              options={exams.map((e) => ({
                value: e.id,
                label: `${className(d, e.class)} · ${e.name} · ${e.date}`,
              }))}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            />
            {!exams.length && <p>No examinations configured.</p>}
          </>
        )}
      </Card>
      {exam ? (
        <MarksForm
          key={`${exam.id}-${exam.revision}`}
          exam={exam}
          readOnly={admin}
          action={a}
        />
      ) : (
        !loading && <EmptyState title="Select an examination" />
      )}
    </>
  );
}
function MarksForm({ exam, readOnly, action: a }) {
  const d = useData();
  const c = d.classes.find((c) => c.id === exam.class);
  const students = d.students.filter((s) => c?.students.includes(s.id));
  const ranks = new Map(exam.results.map((r) => [r.student, r.rank]));
  if (readOnly && exam.published)
    students.sort(
      (left, right) =>
        (ranks.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (ranks.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    );
  const [marks, setMarks] = useState(
    Object.fromEntries(exam.results.map((r) => [r.student, r.mark])),
  );
  function save(published) {
    a.run(
      async () => {
        const results = Object.entries(marks)
          .filter(([, mark]) => mark !== "")
          .map(([student, mark]) => ({ student, mark: Number(mark) }));
        if (!results.length) throw new Error("Enter at least one mark.");
        await mutate(`/examinations/${exam.id}/results`, "PUT", {
          revision: exam.revision,
          published,
          results,
        });
      },
      published
        ? "Results published."
        : "Draft saved. Students cannot view this draft.",
      published ? "publish" : "draft",
    );
  }
  return (
    <Card
      title={`${exam.name} — maximum ${exam.maxMarks}`}
      action={<Badge>{exam.published ? "Published" : "Draft"}</Badge>}
    >
      <ActionFields disabled={a.busy}>
        <DataTable
          pageSize={1000}
          headers={[
            "Student",
            "Mark",
            ...(exam.published ? [readOnly ? "Rank" : "Published Rank"] : []),
          ]}
          rows={students.map((s) => [
            s.profile.name,
            readOnly ? (
              (marks[s.id] ?? "—")
            ) : (
              <input
                className="marks-input"
                aria-label={`Marks for ${s.profile.name}`}
                type="number"
                min="0"
                max={exam.maxMarks}
                step="0.01"
                value={marks[s.id] ?? ""}
                onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })}
              />
            ),
            ...(exam.published ? [ranks.get(s.id) ?? "—"] : []),
          ])}
        />
        {!readOnly && (
          <div className="form-actions">
            <Button loading={a.pending === "draft"} onClick={() => save(false)}>
              Save Draft
            </Button>
            <Button
              variant="outline"
              loading={a.pending === "publish"}
              onClick={() => save(true)}
            >
              Publish Results
            </Button>
          </div>
        )}
        <p className="receipt-note">
          Blank marks are omitted. Saving a draft withdraws that examination's
          published results until you publish again.
        </p>
      </ActionFields>
    </Card>
  );
}
export function TeacherPerformance({ statistics = false }) {
  const d = useData();
  return (
    <>
      <PageTitle
        title={statistics ? "Class Statistics" : "Student Performance"}
      />
      <Card title="Examination Results">
        <DataTable
          headers={[
            "Class",
            "Assessment",
            "Student",
            "Mark",
            "Maximum",
            "Rank",
            "Status",
          ]}
          rows={d.examinations.flatMap((e) =>
            e.results.map((r) => [
              className(d, e.class),
              e.name,
              nameOf(d.students, r.student),
              r.mark,
              e.maxMarks,
              r.rank ?? "—",
              <Badge>{e.published ? "Published" : "Draft"}</Badge>,
            ]),
          )}
        />
      </Card>
      <Card title="Attendance Counts" className="mt-5">
        <InfoRows
          rows={Object.entries(d.summary.attendance).map(([key, value]) => [
            key,
            value,
          ])}
        />
      </Card>
    </>
  );
}
export function Announcements({ admin = false }) {
  const d = useData();
  const { user } = useSession();
  const a = useAction();
  const [editing, setEditing] = useState(null);
  const [audience, setAudience] = useState(admin ? "All" : "Class");
  function choose(item) {
    setEditing(item);
    setAudience(item?.audience || (admin ? "All" : "Class"));
  }
  function save(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const v = Object.fromEntries(new FormData(form));
    if (!v.expiry) delete v.expiry;
    if (audience !== "Class") delete v.class;
    a.run(async () => {
      await mutate(
        editing ? `/announcements/${editing.id}` : "/announcements",
        editing ? "PUT" : "POST",
        { ...v, audience },
      );
      choose(null);
      form.reset();
    }, "Announcement saved.");
  }
  return (
    <>
      <PageTitle title={admin ? "Manage Announcements" : "Announcements"} />
      <Feedback action={a} />
      <div className={admin ? "stack" : "grid-two"}>
        <Card title={editing ? "Edit Announcement" : "New Announcement"}>
          <form key={editing?.id || "new"} onSubmit={save}>
            <ActionFields disabled={a.busy}>
              <div className="form-grid">
                {admin && (
                  <Field
                    label="Audience"
                    options={["All", "Students", "Teachers", "Class"]}
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                  />
                )}
                <Field
                  label="Title"
                  name="title"
                  defaultValue={editing?.title}
                  required
                />
                {audience === "Class" && (
                  <Field
                    label="Class"
                    name="class"
                    options={options(d.classes)}
                    defaultValue={editing?.class}
                    required
                  />
                )}
                <Field
                  label="Content"
                  name="content"
                  as="textarea"
                  defaultValue={editing?.content}
                  required
                  maxLength={5000}
                />
                <Field
                  label="Publish date"
                  name="date"
                  type="date"
                  defaultValue={editing?.date || today()}
                  required
                />
                <Field
                  label="Expiry date (optional)"
                  name="expiry"
                  type="date"
                  defaultValue={editing?.expiry}
                />
              </div>
              <div className="form-actions">
                <Button type="submit" loading={a.pending === true}>
                  Publish Announcement
                </Button>
                <Button variant="outline" onClick={() => choose(null)}>
                  Cancel
                </Button>
              </div>
            </ActionFields>
          </form>
        </Card>
        <Card title="Announcements">
          <DataTable
            headers={["Title", "Audience", "Published", "Expires", "Actions"]}
            rows={d.announcements.map((n) => [
              <div>
                <strong>{n.title}</strong>
                <p className="text-xs mt-2">{n.content}</p>
              </div>,
              n.audience === "Class" ? className(d, n.class) : n.audience,
              n.date,
              n.expiry || "—",
              <div className="table-actions">
                {(admin || n.author === user.id) && (
                  <Button
                    variant="outline"
                    disabled={a.busy}
                    onClick={() => choose(n)}
                  >
                    Edit
                  </Button>
                )}
                {admin && (
                  <Button
                    variant="danger"
                    disabled={a.busy}
                    loading={a.pending === n.id}
                    onClick={() => {
                      if (window.confirm(`Delete “${n.title}”?`))
                        a.run(
                          () => mutate(`/announcements/${n.id}`, "DELETE"),
                          "Announcement deleted.",
                          n.id,
                        );
                    }}
                  >
                    Delete
                  </Button>
                )}
              </div>,
            ])}
          />
        </Card>
      </div>
    </>
  );
}
