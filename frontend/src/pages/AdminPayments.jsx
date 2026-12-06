import { useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  Notice,
  PageTitle,
  SearchBox,
  Stats,
} from "../components/ui";
import { Feedback } from "../components/Records";
import { options, nameOf, className, moneyMinor, today } from "../lib/records";
import { mutate, useData } from "../data/store";
import { minorUnits } from "../lib/api";
import useAction from "../hooks/useAction";
import { match } from "../lib/utils";

export function PaymentReview({ mode = "manage" }) {
  const d = useData();
  const [q, setQ] = useState("");
  return (
    <>
      <PageTitle
        title={
          mode === "verify"
            ? "Verify Payment Slips"
            : mode === "approval"
              ? "Approve / Reject Payments"
              : "Manage Payments"
        }
      />
      {mode !== "manage" && (
        <Notice kind="warning">
          Slip verification and payment approval workflows are not enabled. The
          ledger below contains payments recorded by an administrator.
        </Notice>
      )}
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Search payments..." />
        <Button to="/admin/record-payment">Record Payment</Button>
        <Button variant="outline" to="/admin/overdue-fees">
          Fee Obligations
        </Button>
      </div>
      <Card title="Recorded Payments">
        <DataTable
          headers={[
            "Receipt",
            "Student",
            "Class",
            "Amount",
            "Date",
            "Method",
            "Action",
          ]}
          rows={d.payments
            .filter((p) =>
              match({ ...p, name: nameOf(d.students, p.student) }, q),
            )
            .map((p) => [
              p.id,
              nameOf(d.students, p.student),
              className(d, p.class),
              moneyMinor(p.amountMinor),
              p.date,
              p.method,
              <Button variant="outline" to={`/admin/receipt/${p.id}`}>
                Receipt
              </Button>,
            ])}
        />
      </Card>
    </>
  );
}
export function RecordPayment() {
  const d = useData();
  const a = useAction();
  const key = useRef(crypto.randomUUID());
  const [student, setStudent] = useState("");
  const [saved, setSaved] = useState(null);
  const fees = d.fees.filter(
    (f) => f.student === student && f.paidMinor < f.amountMinor,
  );
  function submit(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    a.run(async () => {
      const p = await mutate("/payments", "POST", {
        fee: v.fee,
        amountMinor: minorUnits(v.amount),
        date: v.date,
        method: v.method,
        reference: v.reference,
        idempotencyKey: key.current,
      });
      setSaved(p);
      key.current = crypto.randomUUID();
    }, "Payment recorded. Receipt is available.");
  }
  return (
    <>
      <PageTitle
        title="Record Payment"
        subtitle="Record an authorized payment against an explicit fee obligation"
      />
      <Feedback action={a} />
      {saved ? (
        <Card title="Payment recorded">
          <p>
            {moneyMinor(saved.amountMinor)} · {saved.date}
          </p>
          <div className="form-actions">
            <Button to={`/admin/receipt/${saved.id}`}>View Receipt</Button>
            <Button variant="outline" onClick={() => setSaved(null)}>
              Record another payment
            </Button>
          </div>
        </Card>
      ) : (
        <Card title="Payment Details">
          <form onSubmit={submit}>
            <div className="form-grid">
              <Field
                label="Student"
                options={options(d.students)}
                value={student}
                onChange={(e) => setStudent(e.target.value)}
                required
              />
              <Field
                label="Fee obligation"
                name="fee"
                options={fees.map((f) => ({
                  value: f.id,
                  label: `${f.description} — ${moneyMinor(f.amountMinor - f.paidMinor)} remaining`,
                }))}
                required
              />
              <Field
                label="Amount (LKR)"
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
              />
              <Field
                label="Payment date"
                name="date"
                type="date"
                max={today()}
                defaultValue={today()}
                required
              />
              <Field
                label="Method"
                name="method"
                options={["Cash", "Bank Transfer"]}
                required
              />
              <Field
                label="Bank reference (required for transfer)"
                name="reference"
              />
            </div>
            {student && !fees.length && (
              <p className="receipt-note">
                No outstanding fee obligations. Create one under Fee Obligations
                if applicable.
              </p>
            )}
            <div className="form-actions">
              <Button type="submit" disabled={a.busy}>
                {a.busy ? "Saving…" : "Record Payment"}
              </Button>
              <Button to="/admin/overdue-fees" variant="outline">
                Fee Obligations
              </Button>
            </div>
          </form>
          <p className="receipt-note">
            If a request fails, retry this submission to reuse its payment key.
            Payments cannot be edited or deleted; correction policy is pending
            confirmation.
          </p>
        </Card>
      )}
    </>
  );
}
export function OverdueFees() {
  const d = useData();
  const a = useAction();
  const [student, setStudent] = useState("");
  const enrolled = d.classes.filter((c) => c.students.includes(student));
  const outstanding = d.fees.filter((f) => f.paidMinor < f.amountMinor);
  const overdue = outstanding.filter((f) => f.dueDate && f.dueDate < today());
  return (
    <>
      <PageTitle
        title="Fee Obligations"
        subtitle="Record an explicit amount and optional due date; no automatic tuition schedule is applied"
      />
      <Feedback action={a} />
      <Stats
        items={[
          {
            label: "Outstanding",
            value: moneyMinor(
              outstanding.reduce((n, f) => n + f.amountMinor - f.paidMinor, 0),
            ),
          },
          { label: "Past explicit due date", value: overdue.length },
        ]}
      />
      <Card title="Create Fee Obligation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const v = Object.fromEntries(new FormData(form));
            a.run(async () => {
              await mutate("/fees", "POST", {
                student,
                class: v.class,
                description: v.description,
                amountMinor: minorUnits(v.amount),
                ...(v.dueDate ? { dueDate: v.dueDate } : {}),
              });
              form.reset();
            }, "Fee obligation created.");
          }}
        >
          <div className="form-grid">
            <Field
              label="Student"
              options={options(d.students)}
              value={student}
              onChange={(e) => setStudent(e.target.value)}
              required
            />
            <Field
              label="Enrolled class"
              name="class"
              options={options(enrolled)}
              required
            />
            <Field label="Description" name="description" required />
            <Field
              label="Amount (LKR)"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
            <Field label="Due date (optional)" name="dueDate" type="date" />
          </div>
          <Button className="mt-4" type="submit" disabled={a.busy}>
            Create Fee Obligation
          </Button>
        </form>
      </Card>
      <Card title="Fee Ledger" className="mt-5">
        <DataTable
          headers={[
            "Student",
            "Description",
            "Class",
            "Amount",
            "Paid",
            "Due",
            "Status",
          ]}
          rows={d.fees.map((f) => [
            nameOf(d.students, f.student),
            f.description,
            className(d, f.class),
            moneyMinor(f.amountMinor),
            moneyMinor(f.paidMinor),
            f.dueDate || "Not specified",
            <Badge>
              {f.paidMinor === f.amountMinor
                ? "Paid"
                : f.dueDate && f.dueDate < today()
                  ? "Past due"
                  : "Outstanding"}
            </Badge>,
          ])}
        />
      </Card>
    </>
  );
}

