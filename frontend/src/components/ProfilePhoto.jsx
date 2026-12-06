import { useEffect, useRef, useState } from "react";
import { Avatar, Button, Notice } from "./ui";
import { initials } from "../lib/utils";
import { apiImageUrl } from "../lib/api";
import { validateProfileImage } from "../lib/profileImage";
import { saveProfilePhoto, removeProfilePhoto } from "../data/session";
import useAction from "../hooks/useAction";

export default function ProfilePhoto({ user }) {
  const picker = useRef(null);
  const version = useRef(0);
  const [selection, setSelection] = useState(null);
  const [checking, setChecking] = useState(false);
  const action = useAction();
  const busy = action.busy || checking;
  useEffect(
    () => () => {
      version.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      if (selection) URL.revokeObjectURL(selection.url);
    },
    [selection],
  );

  async function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const request = ++version.current;
    action.setMessage("");
    action.setError("");
    setSelection(null);
    const error = validateProfileImage(file);
    if (error) {
      action.setError(error);
      return;
    }
    const url = URL.createObjectURL(file);
    setChecking(true);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 16000000)
        throw new Error("Choose an image up to 16 megapixels.");
      if (request !== version.current) {
        URL.revokeObjectURL(url);
        return;
      }
      setSelection({ file, url });
    } catch (error) {
      URL.revokeObjectURL(url);
      if (request === version.current)
        action.setError(
          error.message === "Choose an image up to 16 megapixels."
            ? error.message
            : "This image could not be read. Choose another photo.",
        );
    } finally {
      if (request === version.current) setChecking(false);
    }
  }
  function cancel() {
    version.current++;
    setSelection(null);
    action.setError("");
    action.setMessage("");
  }
  async function save() {
    await action.run(async () => {
      await saveProfilePhoto(selection.file);
      setSelection(null);
    }, "Profile photo saved.");
  }
  async function remove() {
    await action.run(async () => {
      await removeProfilePhoto();
      setSelection(null);
    }, "Photo removed. Your default avatar has been restored.");
  }
  return (
    <section
      className="profile-photo"
      aria-label="Profile photo settings"
      aria-busy={busy}
    >
      <div className="profile-photo-summary">
        <Avatar
          large
          text={initials(user.profile.name)}
          name={user.profile.name}
          src={selection?.url || apiImageUrl(user.profileImageUrl)}
        />
        <div className="profile-photo-details">
          <strong>{user.profile.name}</strong>
          <span>
            {
              {
                admin: "Administrator",
                teacher: "Teacher",
                student: "Student",
              }[user.role]
            }
          </span>
          <p>
            JPEG, PNG or WebP · Up to 2 MB and 16 megapixels. Photos are cropped
            to a square.
          </p>
        </div>
      </div>
      <input
        ref={picker}
        className="profile-photo-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose profile photo"
        onChange={choose}
        disabled={busy}
      />
      <div className="form-actions">
        <Button
          type="button"
          icon="upload"
          variant="secondary"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          {user.profileImageUrl ? "Change Photo" : "Upload Photo"}
        </Button>
        {selection && (
          <>
            <Button type="button" icon="save" disabled={busy} onClick={save}>
              {action.busy ? "Saving…" : "Save Photo"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={cancel}
            >
              Cancel
            </Button>
          </>
        )}
        {user.profileImageUrl && !selection && (
          <Button
            type="button"
            variant="secondary"
            icon="trash"
            disabled={busy}
            onClick={remove}
          >
            Remove Photo
          </Button>
        )}
      </div>
      <div aria-live="polite" className="profile-photo-feedback">
        {checking && <p>Checking image…</p>}
        {action.busy && <p>Updating your photo…</p>}
        {selection && !busy && (
          <p>Preview only. Choose Save Photo to apply this image.</p>
        )}
        <Notice>{action.message}</Notice>
        <Notice kind="error">{action.error}</Notice>
      </div>
    </section>
  );
}
