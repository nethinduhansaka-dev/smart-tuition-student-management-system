import { Notice, InfoRows, Card, PageTitle, Button, Field } from "./ui";
import { useSession, logout } from "../data/session";
import useAction from "../hooks/useAction";
import { api } from "../lib/api";
import ProfilePhoto from "./ProfilePhoto";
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
  const a = useAction();
  return (
    <>
      <PageTitle
        title="My Profile"
        subtitle="Your registered personal and contact details"
      />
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
            }, "Password changed. Please sign in again.");
          }}
        >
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
          <Button type="submit" className="mt-4" disabled={a.busy}>
            Change Password
          </Button>
        </form>
      </Card>
    </>
  );
}
