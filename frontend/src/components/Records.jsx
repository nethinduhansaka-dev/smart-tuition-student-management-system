import { useState } from "react";
import {
  ActionFields,
  Notice,
  InfoRows,
  Card,
  PageTitle,
  Button,
  Field,
  Modal,
} from "./ui";
import { useSession, logout } from "../data/session";
import useAction from "../hooks/useAction";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import ProfilePhoto from "./ProfilePhoto";
import StudentIdCardPanel from "./StudentIdCard";
export function Feedback({ action }) {
  return (
    <>
      <Notice>{action.message}</Notice>
      <Notice kind="error">{action.error}</Notice>
    </>
  );
}
export function Profile() {
  const { user } = useSession();
  const [showCard, setShowCard] = useState(false);
  const a = useAction();
  const navigate = useNavigate();
  return (
    <>
      <PageTitle
        title="My Profile"
        subtitle="Your registered personal and contact details"
      >
        {user.role === "student" && (
          <Button
            variant="outline"
            icon="file"
            onClick={() => setShowCard(true)}
          >
            View ID Card
          </Button>
        )}
        {user.role !== "admin" && (
          <Button
            variant="outline"
            icon="file"
            to={`/${user.role}/documents?type=${user.role}-profile&${user.role}=${user.id}`}
          >
            Profile PDF
          </Button>
        )}
      </PageTitle>
      {showCard && (
        <Modal title="Student ID Card" wide onClose={() => setShowCard(false)}>
          <StudentIdCardPanel id={user.id} preview />
          <div className="form-actions">
            <Button variant="secondary" onClick={() => setShowCard(false)}>
              Close Preview
            </Button>
          </div>
        </Modal>
      )}
      <Card title="Personal Information">
        <ProfilePhoto key={user.id} user={user} />
        <InfoRows
          rows={Object.entries(user.profile).map(([key, value]) => [
            key.replace(/([A-Z])/g, " $1"),
            String(value),
          ])}
        />
        <p className="receipt-note">
          Contact an administrator to correct your registered details.
        </p>
      </Card>
      <Card title="Change Password" className="mt-5">
        <Feedback action={a} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            a.run(async () => {
              await api("/auth/password", { method: "POST", body });
              await logout();
              navigate(`/${user.role}/login`, {
                replace: true,
                state: { passwordChanged: true },
              });
            }, "");
          }}
        >
          <ActionFields disabled={a.busy}>
            <div className="form-grid">
              <Field
                label="Current password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
              <Field
                label="New password"
                name="password"
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                required
              />
            </div>
            <Button type="submit" className="mt-4" loading={a.busy}>
              Change Password
            </Button>
          </ActionFields>
        </form>
      </Card>
    </>
  );
}
