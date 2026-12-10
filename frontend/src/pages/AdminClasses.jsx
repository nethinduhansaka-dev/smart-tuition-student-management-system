import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  ActionFields,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  InfoRows,
  PageTitle,
  Stats,
} from "../components/ui";
import { Feedback } from "../components/Records";
import { PageLoader } from "../components/Loading";
import { options, nameOf } from "../lib/records";
import { mutate, useData } from "../data/store";
import { useRecordLoading } from "../data/recordLoading";
import useAction from "../hooks/useAction";
import { classPayload } from "../lib/records";
import { AttendanceManagement } from "./Teacher";

export function ManageClasses() {
  const d = useData();
  const loading = useRecordLoading();
  return (
    <>
      <PageTitle
        title="Subjects & Classes"
        subtitle="Manage subjects, class groups, teachers and enrollment"
      />
      <div className="form-actions mb-5">
        <Button to="/admin/create-class" icon="plus">
          Create Class
        </Button>
        <Button to="/admin/manage-class-schedule" icon="calendar">
          Manage Schedule
        </Button>
        <Button to="/admin/subjects" variant="outline">
          Manage Subjects
        </Button>
        <Button to="/admin/configure-examination" variant="outline">
          Configure Examination
        </Button>
      </div>
      <div className="stack">
        {loading && <PageLoader label="Loading classes…" />}
        {!loading && !d.classes.length && (
          <Card>
            No classes found. Create a subject and teacher account before adding
            a class.
          </Card>
        )}
        {d.classes.map((c) => (
          <Card key={c.id}>
            <div className="flex justify-between gap-4 items-center flex-wrap">
              <div>
                <h2>{c.name}</h2>
                <small>{c.code}</small>
                <p className="text-xs text-muted mt-2">
                  {c.day} {c.startTime}–{c.endTime} · {c.room}
                </p>
              </div>
              <div>
                <strong>{nameOf(d.teachers, c.teacher)}</strong>
                <p className="text-xs text-muted mt-2">
                  {c.students.length} / {c.capacity} students
                </p>
              </div>
              <div className="flex gap-3">
                <Button variant="outline" to={`/admin/edit-class/${c.id}`}>
                  Edit
                </Button>
                <Button
                  variant="outline"
                  to={`/admin/student-enrollment?class=${c.id}`}
                >
                  Enroll
                </Button>
                <Button
                  variant="outline"
                  to={`/admin/documents?type=class-information&class=${c.id}`}
                >
                  Class PDF
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
export function Subjects() {
  const d = useData();
  const a = useAction();
  const [edit, setEdit] = useState(null);
  return (
    <>
      <PageTitle title="Subjects" />
      <Feedback action={a} />
      <div className="stack">
        <Card title={edit ? "Edit Subject" : "Add a subject"}>
          <form
            key={edit?.id || "new"}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const body = Object.fromEntries(new FormData(form));
              a.run(async () => {
                await mutate(
                  edit ? `/subjects/${edit.id}` : "/subjects",
                  edit ? "PUT" : "POST",
                  body,
                );
                setEdit(null);
                form.reset();
              });
            }}
          >
            <ActionFields disabled={a.busy}>
              <div className="form-grid">
                <Field
                  name="code"
                  label="Subject code"
                  defaultValue={edit?.code}
                  required
                />
                <Field
                  name="name"
                  label="Subject name"
                  defaultValue={edit?.name}
                  required
                />
              </div>
              <div className="form-actions">
                <Button type="submit" loading={a.busy}>
                  Save Subject
                </Button>
                <Button variant="outline" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
              </div>
            </ActionFields>
          </form>
        </Card>
        <Card title="Existing subjects">
          <InfoRows
            rows={d.subjects.map((s) => [
              `${s.code} · ${s.name}`,
              <Button variant="outline" onClick={() => setEdit(s)}>
                Edit
              </Button>,
            ])}
          />
        </Card>
      </div>
    </>
  );
}
export function ClassWizard({ schedule = false, exam = false, edit = false }) {
  const { id } = useParams();
  const d = useData();
  const loading = useRecordLoading();
  const [selected, setSelected] = useState(id || "");
  return (
    <>
      <Button to="/admin/manage-classes" variant="ghost" icon="back">
        Back to classes
      </Button>
      <PageTitle
        title={
          exam
            ? "Configure Examination"
            : schedule
              ? "Manage Class Schedule"
              : edit
                ? "Edit Class"
                : "Create Class"
        }
      />
      {schedule && !loading && (
        <Card className="mb-4">
          <Field
            label="Class"
            options={options(d.classes)}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          />
        </Card>
      )}
      {loading ? (
        <PageLoader
          label={
            exam
              ? "Loading classes for examinations…"
              : "Loading class schedules…"
          }
        />
      ) : exam ? (
        <ExamForm />
      ) : schedule && !selected ? (
        <Card>Select a class to edit its schedule.</Card>
      ) : (
        <ClassForm
          key={selected || "new"}
          original={d.classes.find((c) => c.id === selected)}
          edit={edit || schedule}
        />
      )}
    </>
  );
}
function ClassForm({ original, edit }) {
  const d = useData();
  const a = useAction();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(original || {});
  const [teacher, setTeacher] = useState(original?.teacher || "");
  const [selected, setSelected] = useState(original?.students || []);
  if (edit && !original) return <Card>Class not found.</Card>;
  function details(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    setDraft({ ...v, capacity: Number(v.capacity) });
    setStep(1);
  }
  return (
    <>
      <Feedback action={a} />
      <p className="receipt-note">
        1 Class details · 2 Teacher · 3 Students & Save
      </p>
      {step === 0 ? (
        <Card title="Class details">
          <form onSubmit={details}>
            <div className="form-grid">
              <Field
                label="Subject"
                name="subject"
                options={options(d.subjects)}
                defaultValue={draft.subject}
                required
              />
              <Field
                label="Grade / Level"
                name="grade"
                defaultValue={draft.grade}
              />
              <Field
                label="Class name"
                name="name"
                defaultValue={draft.name}
                required
              />
              <Field
                label="Class code"
                name="code"
                defaultValue={draft.code}
                required
                pattern="[A-Za-z0-9-]{1,60}"
              />
              <Field
                label="Maximum students"
                name="capacity"
                type="number"
                min="1"
                max="1000"
                defaultValue={draft.capacity}
                required
              />
              <Field
                label="Room"
                name="room"
                defaultValue={draft.room}
                required
              />
              <Field
                label="Day"
                name="day"
                options={[
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                  "Sunday",
                ]}
                defaultValue={draft.day}
                required
              />
              <Field
                label="Start time"
                name="startTime"
                type="time"
                defaultValue={draft.startTime}
                required
              />
              <Field
                label="End time"
                name="endTime"
                type="time"
                defaultValue={draft.endTime}
                required
              />
            </div>
            <div className="form-actions">
              <Button type="submit">Continue to teacher</Button>
            </div>
          </form>
        </Card>
      ) : step === 1 ? (
        <Card title="Choose an assigned teacher">
          <Field
            label="Teacher"
            options={options(d.teachers.filter((t) => t.status === "Active"))}
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
          />
          <div className="form-actions">
            <Button disabled={!teacher} onClick={() => setStep(2)}>
              Continue to students
            </Button>
            <Button variant="outline" onClick={() => setStep(0)}>
              Back to details
            </Button>
          </div>
        </Card>
      ) : (
        <Card title="Select students to enroll">
          <ActionFields disabled={a.busy}>
            <div className="stack">
              {d.students
                .filter((s) => s.status === "Active" || selected.includes(s.id))
                .map((s) => (
                  <label className="flex gap-3 items-center text-sm" key={s.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(s.id)}
                      disabled={original?.students.includes(s.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, s.id]
                            : selected.filter((id) => id !== s.id),
                        )
                      }
                    />
                    {s.profile.name}
                  </label>
                ))}
            </div>
            <p className="receipt-note">
              {selected.length} selected. Existing enrollments are retained.
            </p>
            <div className="form-actions">
              <Button
                loading={a.busy}
                onClick={() =>
                  a.run(async () => {
                    const saved = await mutate(
                      original ? `/classes/${original.id}` : "/classes",
                      original ? "PUT" : "POST",
                      classPayload({ ...draft, teacher, students: selected }),
                    );
                    if (saved) setStep(0);
                  }, "Class saved.")
                }
              >
                Save Class
              </Button>
              <Button variant="outline" onClick={() => setStep(1)}>
                Back to teacher
              </Button>
            </div>
          </ActionFields>
        </Card>
      )}
    </>
  );
}
function ExamForm() {
  const d = useData();
  const a = useAction();
  return (
    <Card title="Examination details">
      <Feedback action={a} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const v = Object.fromEntries(new FormData(form));
          a.run(async () => {
            await mutate("/examinations", "POST", {
              ...v,
              maxMarks: Number(v.maxMarks),
            });
            form.reset();
          }, "Examination configured.");
        }}
      >
        <ActionFields disabled={a.busy}>
          <div className="form-grid">
            <Field
              label="Class"
              name="class"
              options={options(d.classes)}
              required
            />
            <Field label="Examination name" name="name" required />
            <Field label="Assessment date" name="date" type="date" required />
            <Field
              label="Maximum marks"
              name="maxMarks"
              type="number"
              min="1"
              max="10000"
              required
            />
          </div>
          <Button className="mt-4" type="submit" loading={a.busy}>
            Save Examination
          </Button>
        </ActionFields>
      </form>
    </Card>
  );
}
export function Enrollment() {
  const d = useData();
  const [params] = useSearchParams();
  const a = useAction();
  const count = d.classes.reduce((n, c) => n + c.students.length, 0);
  return (
    <>
      <PageTitle title="Student Enrollment" />
      <Feedback action={a} />
      <Stats
        items={[
          { label: "Students", value: d.students.length },
          { label: "Enrollments", value: count },
          { label: "Classes", value: d.classes.length },
        ]}
      />
      <Card title="Enroll Student">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = Object.fromEntries(new FormData(e.currentTarget));
            a.run(
              () =>
                mutate(`/classes/${v.class}/enrollments`, "POST", {
                  student: v.student,
                }),
              "Enrollment saved.",
            );
          }}
        >
          <ActionFields disabled={a.busy}>
            <div className="form-grid">
              <Field
                label="Student"
                name="student"
                options={options(
                  d.students.filter((s) => s.status === "Active"),
                )}
                required
              />
              <Field
                label="Class"
                name="class"
                options={options(d.classes)}
                defaultValue={params.get("class") || ""}
                required
              />
            </div>
            <Button className="mt-4" type="submit" loading={a.busy}>
              Enroll
            </Button>
          </ActionFields>
        </form>
      </Card>
      <Card title="Enrollments" className="mt-5">
        <DataTable
          headers={["Student", "Class", "Subject", "Status"]}
          rows={d.classes.flatMap((c) =>
            c.students.map((id) => [
              nameOf(d.students, id),
              c.code,
              nameOf(d.subjects, c.subject),
              <Badge>{c.status}</Badge>,
            ]),
          )}
        />
      </Card>
    </>
  );
}
export function AdminAttendance() {
  return <AttendanceManagement admin />;
}
