import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { avatarSources } from "../lib/avatarUtils";
import { studentCardFilename } from "../lib/studentIdCardLayout";
import { download } from "../lib/utils";
import { useSession } from "../data/session";
import { loadData } from "../data/store";
import useAction from "../hooks/useAction";
import { PageLoader } from "./Loading";
import ProfilePhoto from "./ProfilePhoto";
import StudentIdArtwork from "./StudentIdArtwork";
import { Button, Card, Notice } from "./ui";
import "./student-id-card.css";

export default function StudentIdCardPanel({
  id,
  admin = false,
  preview = false,
  onPhotoSaved,
}) {
  const { user } = useSession();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [assets, setAssets] = useState(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const svgRef = useRef(null);
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const { data } = await api(`/students/${id}/id-card`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ id, attempt, card: data });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ id, attempt, error: error.message });
      }
    });
    return () => controller.abort();
  }, [id, attempt]);

  const current =
    result?.id === id && result.attempt === attempt ? result : null;
  const card = current?.card;
  const person = card && {
    role: "student",
    defaultAvatar: card.defaultAvatar,
    profile: {
      name: card.student,
      gender: user?.id === id ? user.profile.gender : undefined,
    },
    profileImageUrl:
      !admin && user?.id === id ? user.profileImageUrl : card.photoUrl,
  };
  const key = JSON.stringify([id, attempt, avatarSources(person)]);
  const status = assets?.key === key ? assets : {};
  const canPrint =
    status.frame === "ready" &&
    status.logo === "ready" &&
    ["ready", "unavailable"].includes(status.photo) &&
    !savingPhoto;
  const loadFailed =
    status.frame === "error" ||
    status.logo === "error" ||
    status.photo === "unavailable";
  const retry = () => setAttempt((value) => value + 1);

  async function savePhoto(image) {
    setSavingPhoto(true);
    try {
      const { data } = await api(`/students/${id}/record/photo`, {
        method: "POST",
        image,
      });
      setResult({ ...current, card: { ...card, photoUrl: data.photoUrl } });
      onPhotoSaved?.(data.photoUrl);
      void loadData({ afterWrite: true }).catch(() => {});
    } finally {
      setSavingPhoto(false);
    }
  }

  function exportCard(format) {
    return action.run(
      async () => {
        const file =
          format === "png"
            ? await import("../lib/studentIdCardExport").then(
                ({ studentCardPng }) => studentCardPng(svgRef.current),
              )
            : await api(
                `/documents/student-id-card?${new URLSearchParams({ student: id })}`,
                { responseType: "pdf" },
              );
        download(
          `${studentCardFilename(card.registration)}.${format}`,
          file,
          file.type,
        );
      },
      "",
      format,
    );
  }

  return (
    <Card title={preview ? undefined : "Student ID Card"}>
      {!current && <PageLoader label="Loading student ID card…" />}
      {current?.error && (
        <div className="stack">
          <Notice kind="error">{current.error}</Notice>
          <Button variant="outline" onClick={retry}>
            Retry
          </Button>
        </div>
      )}
      {card && (
        <div className={admin ? "student-id-admin" : undefined}>
          <div>
            <div className={canPrint ? "student-id-print" : undefined}>
              <StudentIdArtwork
                key={key}
                card={card}
                person={person}
                svgRef={svgRef}
                onImageStatus={(asset, value) =>
                  setAssets((previous) => ({
                    ...(previous?.key === key ? previous : { key }),
                    [asset]: value,
                  }))
                }
              />
            </div>
            <div
              className="form-actions student-id-actions"
              aria-label="Student ID card actions"
            >
              <Button
                icon="download"
                variant="outline"
                loading={action.pending === "png"}
                disabled={action.busy || !canPrint}
                onClick={() => exportCard("png")}
              >
                Download PNG
              </Button>
              <Button
                icon="file"
                variant="outline"
                loading={action.pending === "pdf"}
                disabled={action.busy || savingPhoto}
                onClick={() => exportCard("pdf")}
              >
                Download PDF
              </Button>
              <Button
                icon="print"
                variant="outline"
                disabled={!canPrint || action.busy}
                onClick={() => window.print()}
              >
                Print ID Card
              </Button>
            </div>
            <Notice kind="error">{action.error}</Notice>
            {loadFailed && (
              <div className="stack mt-4">
                <Notice kind="error">
                  Some card images could not be loaded.
                </Notice>
                <Button
                  variant="outline"
                  disabled={savingPhoto || action.busy}
                  onClick={retry}
                >
                  Retry Images
                </Button>
              </div>
            )}
          </div>
          {admin && (
            <ProfilePhoto user={person} onSave={savePhoto} onRemove={null} />
          )}
        </div>
      )}
    </Card>
  );
}
