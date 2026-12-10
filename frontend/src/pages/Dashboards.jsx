import { Link } from "react-router-dom";
import {
  Avatar,
  Badge,
  Button,
  Card,
  DataTable,
  Icon,
  InfoRows,
} from "../components/ui";
import { Skeleton } from "../components/Loading";
import StudentIdCardPanel from "../components/StudentIdCard";
import { useRecordLoading } from "../data/recordLoading";
import { useSession } from "../data/session";
import { useData } from "../data/store";
import useSlipList from "../hooks/useSlipList";
import {
  className,
  moneyMinor,
  nameOf,
  today,
  upcomingClasses,
} from "../lib/records";
import { dateLabel } from "../lib/utils";
import { DashboardPaymentQueue } from "./PaymentSlips";

const monthFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  timeZone: "UTC",
});
const shortMonth = (month) => monthFormat.format(new Date(`${month}-01`));
const relativeDate = (date, now = today()) => {
  const days = Math.round((Date.parse(now) - Date.parse(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return dateLabel(date);
};

function DashboardTitle({ title, subtitle, year }) {
  return (
    <div className="dashboard-title">
      <h1>{title}</h1>
      <p>
        {subtitle}
        {year && ` — Academic Year ${year}`}
      </p>
    </div>
  );
}

function DashboardMetrics({ items }) {
  const loading = useRecordLoading();
  return (
    <div
      className="dashboard-metrics"
      aria-busy={loading || items.some((item) => item.pending) || undefined}
    >
      {items.map(
        ({ label, value, caption, icon, to, pending, tone }, index) => {
          const skeleton = loading || pending;
          return (
            <section
              className={`dashboard-metric${index === 0 ? " dashboard-metric-featured" : ""}`}
              key={label}
            >
              <div className="dashboard-metric-heading">
                <h2>{label}</h2>
                {to && (
                  <Link
                    className="dashboard-metric-link"
                    to={to}
                    aria-label={`View ${label.toLowerCase()}`}
                  >
                    <Icon name="arrow" size={17} />
                  </Link>
                )}
              </div>
              <div className="dashboard-metric-body">
                <span className="dashboard-metric-icon">
                  <Icon name={icon} size={22} />
                </span>
                <div>
                  {skeleton ? (
                    <Skeleton shape="value" />
                  ) : (
                    <strong>{value ?? "—"}</strong>
                  )}
                  {skeleton ? (
                    <small>
                      <Skeleton />
                    </small>
                  ) : (
                    <small className={tone ? `dashboard-${tone}` : undefined}>
                      {caption}
                    </small>
                  )}
                </div>
              </div>
            </section>
          );
        },
      )}
    </div>
  );
}

function DashboardList({ items, empty, pending }) {
  const loading = useRecordLoading();
  if (loading || pending)
    return (
      <div className="dashboard-list" aria-busy="true">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
    );
  if (!items.length) return <p className="empty-table">{empty}</p>;
  return (
    <ul className="dashboard-list">
      {items.map(({ id, title, detail, tone = "success", to }) => (
        <li key={id}>
          <span
            className={`dashboard-dot dashboard-dot-${tone}`}
            aria-hidden="true"
          />
          <div>
            {to ? <Link to={to}>{title}</Link> : <span>{title}</span>}
            {detail && <small>{detail}</small>}
          </div>
        </li>
      ))}
    </ul>
  );
}

const noticeItems = (rows) =>
  rows.slice(0, 4).map((notice) => ({
    id: notice.id,
    title: notice.title,
    detail: relativeDate(notice.date),
  }));

function attendanceRate(attendance) {
  if (!attendance?.recorded) return null;
  return Math.round(
    (100 * (attendance.present + attendance.late)) / attendance.recorded,
  );
}

function DashboardPerson({ person, color = 0 }) {
  return (
    <span className={`dashboard-person dashboard-color-${color % 4}`}>
      <Avatar user={person} alt="" loading="lazy" />
      <span>{person.profile.name}</span>
    </span>
  );
}

function ResultsChart({ results, data }) {
  const pending = useRecordLoading();
  const byClass = Object.groupBy(results, (exam) => exam.class);
  const groups = Object.entries(byClass)
    .slice(0, 4)
    .map(([id, exams]) => {
      const group = data.classes.find((item) => item.id === id);
      return {
        id,
        label:
          nameOf(data.subjects, group?.subject) === "—"
            ? group?.name || "Class"
            : nameOf(data.subjects, group.subject),
        exams: exams.slice(0, 3).reverse(),
      };
    });
  return (
    <Card
      title="Latest Results"
      className="dashboard-results"
      action={groups.length ? <Badge tone="green">Published</Badge> : undefined}
    >
      {pending ? (
        <div className="dashboard-chart-placeholder" aria-busy="true">
          <Skeleton />
        </div>
      ) : !groups.length ? (
        <p className="empty-table">No published marks yet.</p>
      ) : (
        <figure className="dashboard-results-chart">
          <figcaption>
            {["Earlier", "Previous", "Latest"].map((label, i) => (
              <span key={label}>
                <i className={`dashboard-series-${i}`} />
                {label}
              </span>
            ))}
          </figcaption>
          <ul className="dashboard-results-groups">
            {groups.map(({ id, label, exams }) => (
              <li key={id}>
                <div className="dashboard-result-bars">
                  {exams.map((exam, i) => {
                    const mark = exam.results[0].mark;
                    const percent = Math.round((100 * mark) / exam.maxMarks);
                    return (
                      <span
                        key={exam.id}
                        role="img"
                        className={`dashboard-series-${3 - exams.length + i}`}
                        aria-label={`${exam.name}: ${mark} out of ${exam.maxMarks}`}
                        title={`${exam.name} · ${mark}/${exam.maxMarks}`}
                        style={{ "--bar-size": `${percent}%` }}
                      />
                    );
                  })}
                </div>
                <strong>{label}</strong>
                <small>
                  {exams
                    .map(
                      (exam) =>
                        Math.round(
                          (100 * exam.results[0].mark) / exam.maxMarks,
                        ) + "%",
                    )
                    .join(" · ")}
                </small>
              </li>
            ))}
          </ul>
        </figure>
      )}
    </Card>
  );
}

function StudentPaymentStatus({ data }) {
  const pending = useRecordLoading();
  const month = today().slice(0, 7);
  const groups = Object.groupBy(data.fees, (fee) => fee.dueDate.slice(0, 7));
  const months = Object.keys(groups).sort();
  const highlighted = months.findLastIndex((key) => key <= month);
  const recentMonths =
    highlighted < 0
      ? months.slice(0, 3)
      : months.slice(Math.max(0, highlighted - 2), highlighted + 1);
  const finance = data.summary?.finance;
  return (
    <Card title="Payment Status" className="dashboard-payment-status">
      <InfoRows
        rows={
          pending
            ? Array.from({ length: 3 }, (_, index) => [
                <Skeleton key={index} />,
                <Skeleton shape="button" />,
              ])
            : recentMonths.map((key) => {
                const unpaid = groups[key].filter(
                  (fee) => fee.amountMinor > fee.paidMinor,
                );
                const status = !unpaid.length
                  ? "Paid"
                  : unpaid.some((fee) => fee.dueDate < today())
                    ? "Overdue"
                    : "Pending";
                return [`${shortMonth(key)} payment`, <Badge>{status}</Badge>];
              })
        }
      />
      {!pending && !recentMonths.length && (
        <p className="empty-table">No assessed fees yet.</p>
      )}
      <div className="dashboard-payment-total">
        <InfoRows
          rows={[
            [
              "Total fees",
              pending ? (
                <Skeleton shape="metric" />
              ) : (
                moneyMinor(finance?.assessedMinor)
              ),
            ],
            [
              "Outstanding",
              pending ? (
                <Skeleton shape="metric" />
              ) : (
                <span
                  className={
                    finance?.outstandingMinor ? "dashboard-danger" : undefined
                  }
                >
                  {moneyMinor(finance?.outstandingMinor)}
                </span>
              ),
            ],
            [
              "GPA",
              <span
                title="GPA is not configured"
                aria-label="GPA not configured"
              >
                —
              </span>,
            ],
          ]}
        />
        <Button icon="card" to="/student/upload-payment-slip">
          Pay Now
        </Button>
      </div>
    </Card>
  );
}

export function StudentDashboard() {
  const data = useData();
  const { user } = useSession();
  const rate = attendanceRate(data.summary?.attendance);
  const results = data.examinations
    .filter((exam) => exam.published && exam.results.length)
    .sort((a, b) => b.date.localeCompare(a.date));
  const ranked = results.find((exam) => exam.results[0].rank != null);
  const rank = ranked?.results[0].rank;
  const timetable = upcomingClasses(data.classes).slice(0, 4);
  const teachers = new Map(
    data.teachers.map((teacher) => [teacher.id, teacher]),
  );
  return (
    <div className="role-dashboard student-dashboard">
      <DashboardTitle
        title={
          <>
            Welcome back, <strong>{user.profile.name}!</strong>
          </>
        }
        subtitle="Track your classes, results and payments"
        year={data.summary?.academicYear}
      />
      <DashboardMetrics
        items={[
          {
            label: "Attendance",
            value: rate == null ? null : `${rate}%`,
            caption:
              rate == null ? "No attendance recorded" : "Recorded sessions",
            icon: "circlecheck",
            to: "/student/attendance",
          },
          {
            label: "Classes",
            value: data.summary?.classes,
            caption: "Enrolled",
            icon: "book",
            to: "/student/registered-classes",
          },
          {
            label: "Assignments",
            caption: "Not tracked",
            icon: "file",
            tone: "warning",
          },
          {
            label: "Rank",
            value: rank == null ? null : `#${rank}`,
            caption: ranked
              ? `${className(data, ranked.class)} · Latest ranked exam`
              : "No published rank",
            icon: "trophy",
            to: "/student/rank",
          },
        ]}
      />
      <div className="dashboard-grid">
        <ResultsChart results={results} data={data} />
        <StudentPaymentStatus data={data} />
        <Card
          title="Upcoming Class Schedule"
          action={
            <Button variant="outline" icon="arrow" to="/student/class-schedule">
              View All
            </Button>
          }
        >
          <DataTable
            cardOnMobile
            label="Upcoming class schedule"
            headers={["Day", "Time", "Subject", "Teacher", "Room"]}
            emptyMessage="No upcoming classes."
            rows={timetable.map(({ group }, index) => {
              const teacher = teachers.get(group.teacher);
              return {
                id: group.id,
                cells: [
                  group.day,
                  `${group.startTime} – ${group.endTime}`,
                  <span
                    className={`dashboard-tag dashboard-color-${index % 4}`}
                  >
                    {nameOf(data.subjects, group.subject)}
                  </span>,
                  teacher ? (
                    <DashboardPerson person={teacher} color={index} />
                  ) : (
                    "—"
                  ),
                  group.room || "—",
                ],
              };
            })}
          />
        </Card>
        <Card title="Notifications">
          <DashboardList
            items={noticeItems(data.announcements)}
            empty="No notifications."
          />
        </Card>
        <div className="dashboard-id-slot">
          <StudentIdCardPanel id={user.id} />
        </div>
      </div>
    </div>
  );
}

function milestones(data) {
  const attendance = data.attendance.flatMap((session) =>
    session.entries.map((entry) => ({
      id: `${session.id}-${entry.student}`,
      student: entry.student,
      class: session.class,
      date: session.date,
      activity: `Attendance recorded as ${entry.status.toLowerCase()}`,
      status:
        entry.status === "Absent"
          ? "Alert"
          : entry.status === "Late"
            ? "Warning"
            : "Recorded",
    })),
  );
  const results = data.examinations
    .filter((exam) => exam.published)
    .flatMap((exam) =>
      exam.results.map((result) => ({
        id: `${exam.id}-${result.student}`,
        student: result.student,
        class: exam.class,
        date: exam.date,
        activity: `${exam.name} result published`,
        status: "Published",
      })),
    );
  return [...attendance, ...results]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
}

export function TeacherDashboard() {
  const data = useData();
  const pending = useRecordLoading();
  const { user } = useSession();
  const { profile } = user;
  const rate = attendanceRate(data.summary?.attendance);
  const weekday = new Date(today()).getUTCDay();
  const day = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][weekday];
  const todaysClasses = data.classes
    .filter((group) => group.status === "Active" && group.day === day)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const subjects = [
    ...new Set(
      data.classes
        .map((group) => nameOf(data.subjects, group.subject))
        .filter((name) => name !== "—"),
    ),
  ];
  return (
    <div className="role-dashboard teacher-dashboard">
      <DashboardTitle
        title={<strong>Teacher Dashboard</strong>}
        subtitle={`Welcome back, ${profile.name}`}
        year={data.summary?.academicYear}
      />
      <DashboardMetrics
        items={[
          {
            label: "Assigned Classes",
            value: data.summary?.classes,
            caption: "Assigned to you",
            icon: "book",
            to: "/teacher/assigned-classes",
          },
          {
            label: "Total Students",
            value: data.summary?.students,
            caption: "Across your classes",
            icon: "users",
            to: "/teacher/students",
          },
          {
            label: "Pending Marks",
            value: data.examinations.filter((exam) => !exam.published).length,
            caption: "Exams to publish",
            icon: "file",
            to: "/teacher/enter-marks",
            tone: "warning",
          },
          {
            label: "Avg Attendance",
            value: rate == null ? null : `${rate}%`,
            caption: "Across your classes",
            icon: "circlecheck",
            to: "/teacher/attendance-management",
          },
        ]}
      />
      <Card className="dashboard-teacher-profile">
        <Avatar large user={user} alt="" />
        <div>
          <h2>{profile.name}</h2>
          <p>ID: {user.username}</p>
        </div>
        <div className="dashboard-teacher-details">
          <p>
            Subject:{" "}
            {pending ? (
              <Skeleton />
            ) : (
              subjects.join(", ") || profile.specialisation || "—"
            )}
            {profile.department && ` | Department: ${profile.department}`}
          </p>
          <p>
            Classes:{" "}
            {pending ? (
              <Skeleton />
            ) : (
              data.classes.map((group) => group.code).join(", ") || "—"
            )}
            {profile.experience != null &&
              ` | Experience: ${profile.experience} years`}
          </p>
          <p>
            Email: {profile.email || "—"} | Phone: {profile.phone || "—"}
          </p>
        </div>
      </Card>
      <div className="dashboard-grid">
        <Card title="Assigned Classes">
          <DataTable
            cardOnMobile
            pageSize={3}
            headers={[
              "Class",
              "Subject",
              "Students",
              "Schedule",
              "Room",
              "Status",
            ]}
            emptyMessage="No assigned classes."
            rows={data.classes.map((group) => ({
              id: group.id,
              cells: [
                group.code,
                nameOf(data.subjects, group.subject),
                group.students.length,
                `${group.day?.slice(0, 3) || "—"} ${group.startTime}–${group.endTime}`,
                group.room || "—",
                <Badge>{group.status}</Badge>,
              ],
            }))}
          />
        </Card>
        <Card title="Today's Classes">
          {pending ? (
            <div className="dashboard-list" aria-busy="true">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : todaysClasses.length ? (
            <ul className="dashboard-today">
              {todaysClasses.map((group) => (
                <li key={group.id}>
                  <small>
                    {group.startTime} – {group.endTime}
                  </small>
                  <strong>
                    {group.code}
                    {group.room && ` / ${group.room}`}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-table">No classes scheduled today.</p>
          )}
        </Card>
        <Card title="Recent Student Activity">
          <DataTable
            cardOnMobile
            headers={["Student", "Class", "Activity", "Date", "Status"]}
            emptyMessage="No attendance or published result activity."
            rows={milestones(data).map((item) => ({
              id: item.id,
              cells: [
                nameOf(data.students, item.student),
                className(data, item.class),
                item.activity,
                relativeDate(item.date),
                <Badge
                  tone={
                    item.status === "Alert"
                      ? "red"
                      : item.status === "Warning"
                        ? "amber"
                        : "green"
                  }
                >
                  {item.status}
                </Badge>,
              ],
            }))}
          />
        </Card>
        <Card title="Announcements">
          <DashboardList
            items={noticeItems(data.announcements)}
            empty="No announcements."
          />
        </Card>
      </div>
    </div>
  );
}

function RegistrationTrend({ students }) {
  const loading = useRecordLoading();
  const date = today();
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const counts = Object.groupBy(
    students.filter((student) => student.createdAt),
    (student) => today(new Date(student.createdAt)).slice(0, 7),
  );
  const months = Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(year, month - 6 + index, 1)).toISOString().slice(0, 7),
  );
  const largest = Math.max(1, ...months.map((key) => counts[key]?.length || 0));
  return (
    <Card title="System Analytics">
      {loading ? (
        <div className="dashboard-chart-placeholder" aria-busy="true">
          <Skeleton />
        </div>
      ) : (
        <figure className="dashboard-trend">
          <ul>
            {months.map((key, i) => {
              const count = counts[key]?.length || 0;
              return (
                <li
                  key={key}
                  title={`${shortMonth(key)}: ${count} student registrations`}
                  aria-label={`${shortMonth(key)}: ${count} student registrations`}
                >
                  <span
                    className={`dashboard-series-${Math.floor(i / 2)}`}
                    style={{ "--bar-size": `${(100 * count) / largest}%` }}
                  />
                  <small>{shortMonth(key)}</small>
                </li>
              );
            })}
          </ul>
          <figcaption>Student registration trend</figcaption>
        </figure>
      )}
    </Card>
  );
}

export function AdminDashboard() {
  const data = useData();
  const pending = useRecordLoading();
  const list = useSlipList();
  const date = today();
  const month = date.slice(0, 7);
  const { summary } = data;
  const finance = summary?.finance;
  const slipsPending = list.records.filter(
    (slip) => slip.status === "Pending",
  ).length;
  const slipsThisMonth = list.records.filter(
    (slip) =>
      slip.reviewedAt && today(new Date(slip.reviewedAt)).startsWith(month),
  );
  const accounts = (
    data.users.length ? data.users : [...data.students, ...data.teachers]
  )
    .slice()
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const studentsThisMonth = data.students.filter(
    (student) =>
      student.createdAt && today(new Date(student.createdAt)).startsWith(month),
  ).length;
  const active = new Set(
    data.students
      .filter((student) => student.status === "Active")
      .map((student) => student.id),
  );
  const activeEnrollments = data.classes
    .filter((group) => group.status === "Active")
    .flatMap((group) => group.students.filter((id) => active.has(id)));
  const enrollmentRate = active.size
    ? Math.round((100 * new Set(activeEnrollments).size) / active.size)
    : null;
  const notices = data.announcements.filter(
    (notice) =>
      notice.date <= date && (!notice.expiry || notice.expiry >= date),
  );
  const attendance = Object.groupBy(
    data.attendance.flatMap((session) => session.entries),
    (entry) => entry.student,
  );
  const lowAttendance = Object.values(attendance).filter(
    (entries) =>
      entries.filter((entry) => entry.status !== "Absent").length /
        entries.length <
      0.8,
  ).length;
  const nextExam = data.examinations
    .filter((exam) => exam.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const alerts = [
    ...(slipsPending
      ? [
          {
            id: "slips",
            title: `${slipsPending} payment ${slipsPending === 1 ? "slip" : "slips"} awaiting verification`,
            detail: "Now",
            tone: "danger",
            to: "/admin/verify-payment-slips",
          },
        ]
      : []),
    ...(lowAttendance
      ? [
          {
            id: "attendance",
            title: `${lowAttendance} ${lowAttendance === 1 ? "student" : "students"} below 80% attendance`,
            detail: "Recorded attendance",
            tone: "warning",
            to: "/admin/manage-attendance",
          },
        ]
      : []),
    ...(nextExam
      ? [
          {
            id: "exam",
            title: `Upcoming exam: ${nextExam.name}`,
            detail: dateLabel(nextExam.date),
            to: "/admin/manage-examination-results",
          },
        ]
      : []),
  ];
  return (
    <div className="role-dashboard admin-dashboard">
      <DashboardTitle
        title={
          <>
            Administrator <strong>Dashboard</strong>
          </>
        }
        subtitle="System overview — STSMS"
        year={summary?.academicYear}
      />
      <DashboardMetrics
        items={[
          {
            label: "Total Students",
            value: summary?.students,
            caption: `+${studentsThisMonth} this month`,
            icon: "users",
            to: "/admin/manage-students",
          },
          {
            label: "Total Teachers",
            value: summary?.teachers,
            caption: "Registered accounts",
            icon: "user",
            to: "/admin/manage-teachers",
          },
          {
            label: "Total Classes",
            value: summary?.classes,
            caption: `${new Set(data.classes.map((group) => group.subject)).size} subjects`,
            icon: "book",
            to: "/admin/manage-classes",
          },
          {
            label: "Pending Payments",
            value: list.error ? null : slipsPending,
            caption: "Requires verification",
            icon: "history",
            pending: list.loading,
            to: "/admin/verify-payment-slips",
            tone: "warning",
          },
          {
            label: "Active Enrollments",
            value: activeEnrollments.length,
            caption:
              enrollmentRate == null
                ? "Active class enrollments"
                : `${enrollmentRate}% of active students enrolled`,
            icon: "clipboard",
            to: "/admin/student-enrollment",
            tone: "success",
          },
          {
            label: "Verified Payments",
            value: list.error
              ? null
              : slipsThisMonth.filter((slip) => slip.status === "Approved")
                  .length,
            caption: "This month",
            icon: "circlecheck",
            pending: list.loading,
            to: "/admin/approve-reject-payments",
          },
          {
            label: "Rejected Slips",
            value: list.error
              ? null
              : slipsThisMonth.filter((slip) => slip.status === "Rejected")
                  .length,
            caption: "This month",
            icon: "alert",
            pending: list.loading,
            to: "/admin/approve-reject-payments",
            tone: "danger",
          },
          {
            label: "Announcements",
            value: notices.length,
            caption: "Active posts",
            icon: "megaphone",
            to: "/admin/manage-announcements",
          },
        ]}
      />
      <div className="dashboard-grid dashboard-grid-stacks">
        <div>
          <Card title="Recent Registrations">
            <DataTable
              cardOnMobile
              headers={[
                "#",
                "Name",
                "Role",
                "Programme / Dept",
                "Registered On",
                "Status",
              ]}
              emptyMessage="No registrations yet."
              rows={accounts
                .slice(0, 5)
                .map((person, index) => ({
                  id: person.id,
                  cells: [
                    index + 1,
                    <DashboardPerson person={person} color={index} />,
                    {
                      student: "Student",
                      teacher: "Teacher",
                      admin: "Administrator",
                    }[person.role],
                    person.profile.grade
                      ? `Grade ${person.profile.grade}`
                      : person.profile.specialisation || "—",
                    person.createdAt
                      ? dateLabel(today(new Date(person.createdAt)))
                      : "—",
                    <Badge
                      tone={person.status === "Active" ? "gray" : undefined}
                    >
                      {person.status}
                    </Badge>,
                  ],
                }))}
            />
          </Card>
          <DashboardPaymentQueue list={list} />
        </div>
        <div>
          <Card title="Financial Summary">
            <InfoRows
              rows={[
                [
                  "Total Expected",
                  pending ? (
                    <Skeleton shape="metric" />
                  ) : (
                    moneyMinor(finance?.assessedMinor)
                  ),
                ],
                [
                  "Collected",
                  pending ? (
                    <Skeleton shape="metric" />
                  ) : (
                    moneyMinor(finance?.collectedMinor)
                  ),
                ],
                [
                  "Outstanding",
                  pending ? (
                    <Skeleton shape="metric" />
                  ) : (
                    <span className="dashboard-danger">
                      {moneyMinor(finance?.outstandingMinor)}
                    </span>
                  ),
                ],
                [
                  "Collection Rate",
                  pending ? (
                    <Skeleton shape="metric" />
                  ) : (
                    <span className="dashboard-success">
                      {finance?.assessedMinor
                        ? `${((100 * finance.collectedMinor) / finance.assessedMinor).toFixed(1)}%`
                        : "—"}
                    </span>
                  ),
                ],
              ]}
            />
          </Card>
          <Card title="System Alerts">
            <DashboardList
              items={alerts}
              pending={list.loading}
              empty={
                list.error
                  ? "Payment alerts are unavailable."
                  : "No current alerts."
              }
            />
          </Card>
          <RegistrationTrend students={data.students} />
        </div>
      </div>
    </div>
  );
}
