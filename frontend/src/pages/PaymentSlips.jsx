import { useEffect, useRef, useState } from "react";
import {
  ActionFields,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  InfoRows,
  Modal,
  Notice,
  PageTitle,
} from "../components/ui";
import { PageLoader } from "../components/Loading";
import { Feedback } from "../components/Records";
import { loadData, mutate, useData } from "../data/store";
import useAction from "../hooks/useAction";
import useSlipList from "../hooks/useSlipList";
import { api, minorUnits } from "../lib/api";
import { className, moneyMinor, nameOf, today } from "../lib/records";
import { dateLabel } from "../lib/utils";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const statuses = ["Pending", "Approved", "Rejected"];
const paymentMonth = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function Evidence({ id, onReady }) {
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let url;
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const blob = await api(`/payment-slips/${id}/evidence`, {
          responseType: "image",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setState({ url, version });
      } catch (error) {
        if (!controller.signal.aborted)
          setState({ error: error.message, version });
      }
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, version]);
  if (state?.version !== version)
    return <PageLoader compact label="Loading transfer slip…" />;
  if (state.error)
    return (
      <>
        <Notice kind="error">{state.error}</Notice>
        <Button onClick={() => setVersion((v) => v + 1)}>Retry</Button>
      </>
    );
  return (
    <div className="stack">
      <img
        className="block w-full max-h-[50vh] object-contain rounded-xl bg-[var(--surface)]"
        src={state.url}
        alt="Submitted bank transfer slip"
        onLoad={() => onReady?.(true)}
      />
      <a
        className="button button-outline self-start"
        href={state.url}
        download={`payment-slip-${id}.webp`}
      >
        Download image
      </a>
    </div>
  );
}

function SlipStatus({ slip }) {
  return (
    <>
      <Badge>{slip.status}</Badge>
      {slip.reason && <p className="mt-2 text-sm">{slip.reason}</p>}
    </>
  );
}

export function UploadSlip() {
  const data = useData();
  const list = useSlipList("");
  const action = useAction();
  const requestKey = useRef(null);
  const [feeId, setFeeId] = useState("");
  const [view, setView] = useState(null);
  const pendingFees = new Set(
    list.records
      .filter((record) => record.status === "Pending")
      .map((record) => record.fee),
  );
  const eligible = data.fees.filter(
    (fee) => fee.paidMinor < fee.amountMinor && !pendingFees.has(fee.id),
  );
  const selected = eligible.find((fee) => fee.id === feeId);
  const balance = selected && selected.amountMinor - selected.paidMinor;
  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.run(async () => {
      const payload = new FormData(form);
      const image = payload.get("slip");
      if (!image?.size || !imageTypes.includes(image.type))
        throw new Error(
          "Choose a JPEG, PNG or WebP image of your bank transfer slip.",
        );
      if (image.size >= 4 * 1024 * 1024)
        throw new Error("Choose an image smaller than 4 MB.");
      const amountMinor = minorUnits(payload.get("amount"));
      if (!selected || amountMinor > balance)
        throw new Error(
          "Choose an outstanding fee and enter an amount within its balance.",
        );
      requestKey.current ??= crypto.randomUUID();
      payload.delete("amount");
      payload.set("amountMinor", String(amountMinor));
      payload.set("submissionKey", requestKey.current);
      await api("/payment-slips", { method: "POST", body: payload });
      form.reset();
      setFeeId("");
      requestKey.current = null;
      list.reload();
    }, "Slip submitted. You can track the review below.");
  }
  return (
    <>
      <PageTitle
        title="Upload Payment Slip"
        subtitle="Send proof of a bank transfer for a fee on your account."
      />
      <Card title="Transfer details">
        <Feedback action={action} />
        {eligible.length ? (
          <form
            onSubmit={submit}
            onChange={() => {
              requestKey.current = null;
            }}
          >
            <ActionFields disabled={action.busy || list.loading}>
              <div className="form-grid">
                <Field
                  name="fee"
                  label="Fee obligation"
                  required
                  value={selected?.id || ""}
                  onChange={(event) => setFeeId(event.target.value)}
                  options={eligible.map((fee) => ({
                    value: fee.id,
                    label: `${fee.description} · ${className(data, fee.class)} · ${moneyMinor(fee.amountMinor - fee.paidMinor)} remaining`,
                  }))}
                />
                <Field
                  name="amount"
                  label="Transferred amount (LKR)"
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={balance ? balance / 100 : undefined}
                  required
                />
                <Field
                  name="date"
                  label="Transfer date"
                  type="date"
                  max={today()}
                  defaultValue={today()}
                  required
                />
                <Field
                  name="reference"
                  label="Bank transfer reference"
                  maxLength={120}
                  required
                />
                <Field
                  name="slip"
                  label="Slip image"
                  type="file"
                  accept={imageTypes.join(",")}
                  required
                />
              </div>
              <p className="receipt-note">
                JPEG, PNG or WebP, under 4 MB. Use a clear image that shows the
                transfer reference and amount.
              </p>
              <div className="form-actions">
                <Button type="submit" icon="upload" loading={action.busy}>
                  Submit for Review
                </Button>
              </div>
            </ActionFields>
          </form>
        ) : (
          !list.loading && (
            <p>
              No outstanding fees are available for a new submission. Fees with
              a pending slip appear in your history.
            </p>
          )
        )}
        <p className="receipt-note">
          Your balance updates after an administrator approves the slip.
        </p>
      </Card>
      <Card
        title="My submissions"
        className="mt-5"
        action={
          <Button
            variant="outline"
            loading={list.loading}
            onClick={() => {
              list.reload();
              loadData().catch(() => {});
            }}
          >
            Refresh slips
          </Button>
        }
      >
        <Notice kind="error">{list.error}</Notice>
        <DataTable
          loading={list.loading}
          rows={list.records.map((slip) => ({
            id: slip.id,
            cells: [
              className(data, slip.class),
              slip.date,
              moneyMinor(slip.amountMinor),
              slip.reference,
              <SlipStatus slip={slip} />,
              <div className="table-actions">
                <Button variant="outline" onClick={() => setView(slip.id)}>
                  View slip
                </Button>
                {slip.payment && (
                  <Button
                    variant="outline"
                    to={`/student/receipt/${slip.payment}`}
                  >
                    Receipt
                  </Button>
                )}
              </div>,
            ],
          }))}
          headers={[
            "Class",
            "Transfer date",
            "Amount",
            "Bank reference",
            "Status",
            "Actions",
          ]}
          emptyMessage={
            list.error
              ? "Slip history is unavailable."
              : "You have not submitted any slips."
          }
          pageSize={10}
          cardOnMobile
        />
      </Card>
      {view && (
        <Modal title="Transfer slip" onClose={() => setView(null)} wide>
          <Evidence key={view} id={view} />
        </Modal>
      )}
    </>
  );
}

function ReviewDialog({ slip, close, onReviewed, initialReject = false }) {
  const data = useData();
  const action = useAction();
  const [rejecting, setRejecting] = useState(initialReject);
  const [evidenceReady, setEvidenceReady] = useState(false);
  const fee = data.fees.find((fee) => fee.id === slip.fee);
  function review(decision, reason) {
    action.run(
      async () => {
        const reviewed = await mutate(
          `/payment-slips/${slip.id}/review`,
          "PATCH",
          decision === "Rejected" ? { decision, reason } : { decision },
        );
        onReviewed(reviewed);
        setRejecting(false);
      },
      decision === "Approved"
        ? "Slip approved and payment recorded."
        : "Slip rejected. The student can see the reason.",
      decision,
    );
  }
  return (
    <Modal title="Review payment slip" onClose={close} busy={action.busy} wide>
      <Feedback action={action} />
      <InfoRows
        rows={[
          ["Student", nameOf(data.students, slip.student)],
          ["Class", className(data, slip.class)],
          ["Transfer date", slip.date],
          ["Bank reference", slip.reference],
          ["Claimed amount", moneyMinor(slip.amountMinor)],
          ...(fee
            ? [
                [
                  "Current fee balance",
                  moneyMinor(fee.amountMinor - fee.paidMinor),
                ],
              ]
            : []),
          ["Status", <SlipStatus slip={slip} />],
        ]}
      />
      <Evidence id={slip.id} onReady={setEvidenceReady} />
      {slip.status === "Pending" && (
        <div className="mt-5">
          <p className="receipt-note">
            Compare the slip with your bank records before approving. Approval
            records a bank transfer against this fee.
          </p>
          {rejecting ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                review(
                  "Rejected",
                  new FormData(event.currentTarget).get("reason"),
                );
              }}
            >
              <ActionFields disabled={action.busy}>
                <Field
                  name="reason"
                  label="Reason for rejection"
                  as="textarea"
                  maxLength={300}
                  required
                />
                <div className="form-actions">
                  <Button
                    variant="danger"
                    type="submit"
                    loading={action.pending === "Rejected"}
                  >
                    Confirm Rejection
                  </Button>
                  <Button variant="outline" onClick={() => setRejecting(false)}>
                    Back
                  </Button>
                </div>
              </ActionFields>
            </form>
          ) : (
            <div className="form-actions">
              <Button
                onClick={() => review("Approved")}
                disabled={!evidenceReady}
                loading={action.pending === "Approved"}
              >
                Approve and Record Payment
              </Button>
              <Button
                variant="outline"
                disabled={action.busy}
                onClick={() => setRejecting(true)}
              >
                Reject
              </Button>
            </div>
          )}
        </div>
      )}
      {slip.payment && (
        <div className="form-actions">
          <Button variant="outline" to={`/admin/receipt/${slip.payment}`}>
            View Receipt
          </Button>
        </div>
      )}
    </Modal>
  );
}

export function DashboardPaymentQueue({ list }) {
  const data = useData();
  const [selection, setSelection] = useState(null);
  const students = new Map(
    data.students.map((student) => [student.id, student]),
  );
  const fees = new Map(data.fees.map((fee) => [fee.id, fee]));
  const pending = list.records.filter((slip) => slip.status === "Pending");
  return (
    <Card title="Payment Verification Queue" className="dashboard-queue">
      {list.error && (
        <Notice kind="error">
          {list.error}{" "}
          <Button variant="outline" onClick={list.reload}>
            Retry
          </Button>
        </Notice>
      )}
      <DataTable
        cardOnMobile
        loading={list.loading}
        headers={[
          "Student ID",
          "Name",
          "Month",
          "Amount",
          "Submitted",
          "Action",
        ]}
        emptyMessage={
          list.error
            ? "The queue is unavailable."
            : "No payment slips are awaiting verification."
        }
        rows={pending.slice(0, 3).map((slip) => {
          const student = students.get(slip.student);
          return {
            id: slip.id,
            cells: [
              student?.username || "—",
              student?.profile.name || "—",
              paymentMonth.format(
                new Date(fees.get(slip.fee)?.dueDate || slip.date),
              ),
              moneyMinor(slip.amountMinor),
              slip.createdAt ? dateLabel(today(new Date(slip.createdAt))) : "—",
              <div className="table-actions dashboard-queue-actions">
                <Button onClick={() => setSelection({ slip })}>Approve</Button>
                <Button
                  variant="outline"
                  onClick={() => setSelection({ slip, reject: true })}
                >
                  Reject
                </Button>
              </div>,
            ],
          };
        })}
      />
      {selection && (
        <ReviewDialog
          key={selection.slip.id}
          slip={selection.slip}
          initialReject={selection.reject}
          close={() => setSelection(null)}
          onReviewed={(slip) => {
            setSelection({ slip });
            list.reload();
          }}
        />
      )}
    </Card>
  );
}

export function ReviewSlips({ approval = false }) {
  const data = useData();
  const [status, setStatus] = useState("Pending");
  const [selected, setSelected] = useState(null);
  const list = useSlipList(status === "All" ? "" : status);
  return (
    <>
      <PageTitle
        title={approval ? "Approve / Reject Payments" : "Verify Payment Slips"}
        subtitle="Review student bank transfer evidence and update the payment ledger."
      />
      <div className="toolbar">
        <Field
          label="Status"
          options={["All", ...statuses]}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        />
        <Button
          variant="outline"
          loading={list.loading}
          onClick={() => {
            list.reload();
            loadData().catch(() => {});
          }}
        >
          Refresh slips
        </Button>
        <Button variant="outline" to="/admin/manage-payments">
          Payment Ledger
        </Button>
      </div>
      <Notice kind="error">{list.error}</Notice>
      <Card title="Submitted slips">
        <DataTable
          loading={list.loading}
          headers={[
            "Student",
            "Class",
            "Transfer date",
            "Amount",
            "Bank reference",
            "Status",
            "Actions",
          ]}
          rows={list.records.map((slip) => ({
            id: slip.id,
            cells: [
              nameOf(data.students, slip.student),
              className(data, slip.class),
              slip.date,
              moneyMinor(slip.amountMinor),
              slip.reference,
              <SlipStatus slip={slip} />,
              <Button variant="outline" onClick={() => setSelected(slip)}>
                {slip.status === "Pending" ? "Review" : "View"}
              </Button>,
            ],
          }))}
          emptyMessage={
            list.error
              ? "The slip queue is unavailable."
              : "No slips match this status."
          }
          pageSize={10}
          cardOnMobile
        />
      </Card>
      {selected && (
        <ReviewDialog
          key={selected.id}
          slip={selected}
          close={() => setSelected(null)}
          onReviewed={(slip) => {
            setSelected(slip);
            list.reload();
          }}
        />
      )}
    </>
  );
}
