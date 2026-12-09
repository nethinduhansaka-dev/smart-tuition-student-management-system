import { classPayload } from "../lib/records";
import { useState } from "react";
import { useParams } from "react-router-dom";
import {
  ActionFields,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  InfoRows,
  Modal,
  PageTitle,
  PersonName,
  SearchBox,
  Tabs,
} from "../components/ui";
import { Feedback, Profile } from "../components/Records";
import { options, nameOf } from "../lib/records";
import { mutate, useData } from "../data/store";
import useAction from "../hooks/useAction";
import { useRecordLoading } from "../data/recordLoading";
import { exportCSV, match } from "../lib/utils";

const studentFields = [
  ["School", "school"],
  ["Date of Birth", "dob", "date"],
  ["Gender", "gender"],
  ["Grade", "grade"],
  ["Medium", "medium"],
  ["Home Address", "address"],
  ["Guardian Name", "guardian"],
  ["Guardian Phone", "guardianPhone", "tel"],
  ["Relationship", "relationship"],
];
const teacherFields = [
  ["NIC Number", "nic"],
  ["Date of Birth", "dob", "date"],
  ["Gender", "gender"],
  ["Nationality", "nationality"],
  ["Medium", "medium"],
  ["Specialisation", "specialisation"],
  ["Qualification", "qualification"],
  ["Years of Experience", "experience", "number"],
];
const genderOptions = ["Female", "Male", "Other", "Prefer not to say"];
export function RegisterPerson({
  kind = "student",
  edit = false,
  profile = false,
}) {
  return profile ? (
    <Profile />
  ) : (
    <PersonForm key={`${kind}-${edit}`} kind={kind} edit={edit} />
  );
}
function PersonForm({ kind, edit }) {
  const data = useData();
  const { id } = useParams();
  const a = useAction();
  const record = data.users.find((u) => u.id === id);
  const label =
    kind === "admin"
      ? "Administrator"
      : kind === "teacher"
        ? "Teacher"
        : "Student";
  if (edit && !record) return <Card>Record not found.</Card>;
  const fields = [
    ["Full Name", "name"],
    ["Email Address", "email", "email"],
    ["Phone Number", "phone", "tel"],
    ...(kind === "student"
      ? studentFields
      : kind === "teacher"
        ? teacherFields
        : [["Gender", "gender"]]),
  ];
  const staffGenderOptions = [
    ...new Set([
      ...genderOptions,
      ...(record?.profile.gender ? [record.profile.gender] : []),
    ]),
  ];
  function save(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const v = Object.fromEntries(new FormData(form));
    const profile = Object.fromEntries(
      fields
        .filter(([, name]) => v[name] !== "")
        .map(([, name]) => [
          name,
          name === "experience" ? Number(v[name]) : v[name],
        ]),
    );
    a.run(
      async () => {
        await mutate(
          edit ? `/users/${id}` : "/users",
          edit ? "PATCH" : "POST",
          edit
            ? { profile }
            : {
                username: v.username,
                password: v.password,
                role: kind,
                profile,
              },
        );
        if (!edit) form.reset();
      },
      `${label} ${edit ? "updated" : "registered"}.`,
    );
  }
  return (
    <>
      <PageTitle
        title={`${edit ? "Edit" : "Register"} ${label}`}
        subtitle="Maintain registered personal and contact details"
      />
      <Feedback action={a} />
      <form onSubmit={save}>
        <ActionFields disabled={a.busy}>
          <div className="stack">
            <Card title="Personal and Contact Information">
              <div className="form-grid">
                {fields.map(([label, name, type = "text"]) => (
                  <Field
                    key={name}
                    label={label}
                    name={name}
                    type={type}
                    defaultValue={record?.profile[name] ?? ""}
                    required={
                      ["name", "email", "phone"].includes(name) ||
                      (kind !== "student" && name === "gender")
                    }
                    options={
                      kind !== "student" && name === "gender"
                        ? staffGenderOptions
                        : undefined
                    }
                    min={type === "number" ? 0 : undefined}
                  />
                ))}
              </div>
            </Card>
            {!edit && (
              <Card title="Account Access">
                <div className="form-grid">
                  <Field
                    label="Username"
                    name="username"
                    required
                    pattern="[a-zA-Z0-9._-]{3,80}"
                    autoComplete="off"
                  />
                  <Field
                    label="Initial Password"
                    name="password"
                    required
                    type="password"
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </div>
                <p className="receipt-note">
                  Provide these credentials securely to the account holder.
                  Students are enrolled separately after registration.
                </p>
              </Card>
            )}
          </div>
          <div className="form-actions">
            <Button type="submit" loading={a.busy} icon="save">
              {a.busy ? "Saving…" : edit ? "Save Changes" : `Register ${label}`}
            </Button>
            <Button type="reset" variant="outline">
              Reset
            </Button>
          </div>
        </ActionFields>
      </form>
    </>
  );
}
export function ManagePeople({ kind = "students" }) {
  const data = useData();
  const loading = useRecordLoading();
  const a = useAction();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("All Users");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState(null);
  const records = (kind === "users" ? data.users : data[kind]).filter(
    (u) =>
      match(u, query) &&
      (!status || u.status === status) &&
      (tab === "All Users" ||
        u.role ===
          { Students: "student", Teachers: "teacher", Admins: "admin" }[tab]),
  );
  return (
    <>
      <PageTitle title={`Manage ${kind[0].toUpperCase() + kind.slice(1)}`} />
      {!selected && <Feedback action={a} />}
      {kind === "users" && (
        <Tabs
          items={["All Users", "Students", "Teachers", "Admins"]}
          value={tab}
          onChange={setTab}
        />
      )}
      <div className="toolbar">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="Search by name, username or email..."
        />
        <Field
          label="Status"
          options={["All", "Active", "Inactive"]}
          value={status || "All"}
          onChange={(e) =>
            setStatus(e.target.value === "All" ? "" : e.target.value)
          }
        />
        <Button
          variant="outline"
          disabled={loading}
          onClick={() =>
            exportCSV(
              "Accounts",
              records.map((u) => ({
                username: u.username,
                name: u.profile.name,
                email: u.profile.email,
                role: u.role,
                status: u.status,
              })),
            )
          }
        >
          Export
        </Button>
      </div>
      <Card>
        <DataTable
          headers={["Username", "Name", "Role", "Email", "Status", "Actions"]}
          rows={records.map((u) => [
            u.username,
            <PersonName person={u} />,
            u.role,
            u.profile.email,
            <Badge>{u.status}</Badge>,
            <div className="table-actions">
              {u.role === "student" && (
                <Button variant="outline" to={`/admin/student-record/${u.id}`}>
                  View Record
                </Button>
              )}
              {u.role !== "admin" && (
                <Button variant="outline" to={`/admin/edit-${u.role}/${u.id}`}>
                  Edit
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelected(u)}>
                Manage
              </Button>
            </div>,
          ])}
          cardOnMobile
        />
      </Card>
      {selected && (
        <Modal
          title={`Manage ${selected.profile.name}`}
          busy={a.busy}
          onClose={() => setSelected(null)}
        >
          <InfoRows
            rows={[
              ["Username", selected.username],
              ["Status", selected.status],
            ]}
          />
          <p className="receipt-note">
            Deactivation revokes access and preserves historical records.
          </p>
          <div className="form-actions">
            {selected.role === "student" && (
              <Button
                variant="outline"
                to={`/admin/student-record/${selected.id}?tab=id-card`}
              >
                Student ID Card
              </Button>
            )}
            <Button
              loading={a.busy}
              onClick={() =>
                a.run(async () => {
                  await mutate(`/users/${selected.id}`, "PATCH", {
                    status:
                      selected.status === "Active" ? "Inactive" : "Active",
                  });
                  setSelected(null);
                })
              }
            >
              {selected.status === "Active" ? "Deactivate" : "Activate"}
            </Button>
            <Button
              variant="outline"
              disabled={a.busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
          </div>
          <Feedback action={a} />
        </Modal>
      )}
    </>
  );
}
export function AssignTeachers() {
  const data = useData();
  const a = useAction();
  function save(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    const c = data.classes.find((c) => c.id === v.class);
    if (!c) return;
    a.run(
      () =>
        mutate(
          `/classes/${c.id}`,
          "PUT",
          classPayload(c, { teacher: v.teacher }),
        ),
      "Teacher assignment saved.",
    );
  }
  return (
    <>
      <PageTitle title="Assign Teachers to Classes" />
      <Feedback action={a} />
      <div className="stack">
        <Card title="Teacher Assignment">
          <form onSubmit={save}>
            <ActionFields disabled={a.busy}>
              <div className="form-grid">
                <Field
                  label="Select Teacher"
                  name="teacher"
                  options={options(
                    data.teachers.filter((t) => t.status === "Active"),
                  )}
                  required
                />
                <Field
                  label="Select Class"
                  name="class"
                  options={options(data.classes)}
                  required
                />
              </div>
              <div className="form-actions">
                <Button type="submit" loading={a.busy}>
                  Assign Teacher
                </Button>
              </div>
            </ActionFields>
          </form>
        </Card>
        <Card title="Current Teacher Assignments">
          <DataTable
            headers={["Teacher", "Class", "Subject", "Room", "Schedule"]}
            rows={data.classes.map((c) => [
              nameOf(data.teachers, c.teacher),
              c.code,
              nameOf(data.subjects, c.subject),
              c.room,
              `${c.day} ${c.startTime}–${c.endTime}`,
            ])}
          />
        </Card>
      </div>
    </>
  );
}
