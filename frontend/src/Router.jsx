import { useEffect } from "react";
import { useSession, restoreSession } from "./data/session";
import DataGate from "./components/DataGate";
import InstituteLogo from "./components/InstituteLogo";
import { PageLoader } from "./components/Loading";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import Layout from "./components/Layout";
import { Auth, Portal } from "./pages/Auth";
import About from "./pages/About";
import { StudentRecord, StudentScan } from "./pages/StudentRecord";
import { Documents } from "./pages/Documents";
import {
  AdminDashboard,
  StudentDashboard,
  TeacherDashboard,
} from "./pages/Dashboards";
import {
  AcademicPerformance,
  ClassDetails,
  ClassFees,
  Notifications,
  OnlinePayment,
  PaymentHistory,
  Receipt,
  RegisteredClasses,
  Schedule,
  StudentAttendance,
  StudentProfile,
  StudentRank,
  StudentResults,
  TeacherDirectory,
} from "./pages/Student";
import {
  Announcements,
  AssignedClasses,
  AttendanceManagement,
  MarksEntry,
  TeacherPerformance,
  TeacherProfile,
  TeacherStudents,
} from "./pages/Teacher";
import {
  AssignTeachers,
  ManagePeople,
  RegisterPerson,
} from "./pages/AdminPeople";
import {
  AdminAttendance,
  ClassWizard,
  Enrollment,
  ManageClasses,
  Subjects,
} from "./pages/AdminClasses";
import {
  OverdueFees,
  PaymentReview,
  RecordPayment,
} from "./pages/AdminPayments";
import { ReviewSlips, UploadSlip } from "./pages/PaymentSlips";
import {
  ExaminationResults,
  FinancialInformation,
  Reports,
  SystemAnalytics,
} from "./pages/Admin";
import { navigation, roleInfo } from "./data/navigation";
import { EmptyState, Button } from "./components/ui";

const screens = {
  student: {
    documents: <Documents />,
    dashboard: <StudentDashboard />,
    "my-profile": <StudentProfile />,
    "registered-classes": <RegisteredClasses />,
    "class-schedule": <Schedule />,
    "teacher-information": <TeacherDirectory />,
    "class-fees": <ClassFees />,
    "online-payment": <OnlinePayment />,
    "upload-payment-slip": <UploadSlip />,
    "payment-history": <PaymentHistory />,
    attendance: <StudentAttendance />,
    "marks-results": <StudentResults />,
    rank: <StudentRank />,
    "academic-performance": <AcademicPerformance />,
    notifications: <Notifications />,
  },
  teacher: {
    documents: <Documents />,
    dashboard: <TeacherDashboard />,
    "my-profile": <TeacherProfile />,
    "assigned-classes": <AssignedClasses />,
    students: <TeacherStudents />,
    "filter-students": <TeacherStudents filter />,
    "attendance-management": <AttendanceManagement />,
    "enter-marks": <MarksEntry />,
    "update-results": <MarksEntry update />,
    "student-performance": <TeacherPerformance />,
    "class-statistics": <TeacherPerformance statistics />,
    announcements: <Announcements />,
  },
  admin: {
    documents: <Documents />,
    dashboard: <AdminDashboard />,
    "my-profile": <RegisterPerson profile kind="admin" />,
    "register-student": <RegisterPerson />,
    "register-teacher": <RegisterPerson kind="teacher" />,
    "register-administrator": <RegisterPerson kind="admin" />,
    "manage-users": <ManagePeople kind="users" />,
    "manage-students": <ManagePeople />,
    "manage-teachers": <ManagePeople kind="teachers" />,
    "manage-classes": <ManageClasses />,
    "assign-teachers": <AssignTeachers />,
    "student-enrollment": <Enrollment />,
    "manage-attendance": <AdminAttendance />,
    "manage-payments": <PaymentReview />,
    "verify-payment-slips": <ReviewSlips />,
    "approve-reject-payments": <ReviewSlips approval />,
    "manage-examination-results": <ExaminationResults />,
    "manage-announcements": <Announcements admin />,
    "financial-information": <FinancialInformation />,
    reports: <Reports />,
    "system-analytics": <SystemAnalytics />,
    "create-class": <ClassWizard />,
    "manage-class-schedule": <ClassWizard schedule />,
    subjects: <Subjects />,
    "configure-examination": <ClassWizard exam />,
    "record-payment": <RecordPayment />,
    "overdue-fees": <OverdueFees />,
  },
};
const inlineLoadingScreens = new Set([
  "manage-users",
  "manage-students",
  "manage-teachers",
  "manage-classes",
  "student-enrollment",
  "manage-attendance",
  "manage-payments",
  "verify-payment-slips",
  "approve-reject-payments",
  "manage-class-schedule",
  "manage-examination-results",
  "configure-examination",
  "class-schedule",
  "payment-history",
  "attendance",
  "marks-results",
  "rank",
  "academic-performance",
  "attendance-management",
  "enter-marks",
  "update-results",
  "students",
  "filter-students",
  "manage-announcements",
  "announcements",
  "notifications",
  "overdue-fees",
]);

function Screen() {
  const { role, screen } = useParams();
  const page = screens[role]?.[screen];
  if (!page)
    return (
      <EmptyState title="Page not found">
        <Button to={`/${role}/dashboard`}>Back to dashboard</Button>
      </EmptyState>
    );
  if (screen === "my-profile") return page;
  const title = navigation[role].find(([slug]) => slug === screen)?.[1];
  return (
    <DataGate
      title={title}
      showPending={inlineLoadingScreens.has(screen) || screen === "dashboard"}
    >
      {page}
    </DataGate>
  );
}
function Shell() {
  const { role } = useParams();
  const { user, loading, error } = useSession();
  useEffect(() => {
    if (loading && roleInfo[role]) restoreSession();
  }, [loading, role]);
  if (!roleInfo[role]) return <Navigate to="/" replace />;
  if (loading)
    return (
      <main id="main-content" className="page-content">
        <InstituteLogo compact className="session-loading-logo" />
        <PageLoader label="Checking your session…" />
      </main>
    );
  if (error)
    return (
      <EmptyState title={error}>
        <Button onClick={restoreSession}>Retry</Button>
      </EmptyState>
    );
  if (!user) return <Navigate to={`/${role}/login`} replace />;
  if (user.role !== role) return <Navigate to="/access-denied" replace />;
  return <Layout />;
}
function RolePage({ roles, children }) {
  const { role } = useParams();
  return roles.includes(role) ? (
    children
  ) : (
    <Navigate to="/access-denied" replace />
  );
}
function AppRoutes() {
  const location = useLocation();
  return (
    <Routes location={location}>
      <Route path="/" element={<Portal />} />
      <Route path="/about" element={<About />} />
      <Route path="/scan/:id" element={<StudentScan />} />
      <Route path="/:role/login" element={<Auth key={location.pathname} />} />
      <Route
        path="/:role/forgot-password"
        element={<Auth key={location.pathname} recovery />}
      />
      <Route path="/session-expired" element={<Auth status="expired" />} />
      <Route path="/access-denied" element={<Auth status="denied" />} />
      <Route path="/:role" element={<Shell />}>
        <Route
          path="student-record/:id"
          element={
            <RolePage roles={["admin", "teacher"]}>
              <StudentRecord />
            </RolePage>
          }
        />
        <Route path=":screen" element={<Screen key={location.pathname} />} />
        <Route
          path="class-details/:id"
          element={
            <RolePage roles={["student"]}>
              <DataGate title="Class Details">
                <ClassDetails />
              </DataGate>
            </RolePage>
          }
        />
        <Route
          path="receipt/:id"
          element={
            <RolePage roles={["student", "admin"]}>
              <Receipt />
            </RolePage>
          }
        />
        <Route
          path="edit-student/:id"
          element={
            <RolePage roles={["admin"]}>
              <DataGate title="Edit Student">
                <RegisterPerson edit />
              </DataGate>
            </RolePage>
          }
        />
        <Route
          path="edit-teacher/:id"
          element={
            <RolePage roles={["admin"]}>
              <DataGate title="Edit Teacher">
                <RegisterPerson edit kind="teacher" />
              </DataGate>
            </RolePage>
          }
        />
        <Route
          path="edit-class/:id"
          element={
            <RolePage roles={["admin"]}>
              <DataGate title="Edit Class">
                <ClassWizard edit />
              </DataGate>
            </RolePage>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <AppRoutes />
    </BrowserRouter>
  );
}
