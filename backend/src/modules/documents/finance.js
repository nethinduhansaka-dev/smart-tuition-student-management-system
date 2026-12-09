import { Payment } from "../../models/index.js";
import { readResource } from "../queries.js";
import { fail } from "../../utils/errors.js";
import {
  balance,
  classDetails,
  className,
  classTable,
  details,
  feeTable,
  groupBy,
  money,
  outstanding,
  paymentStatus,
  person,
  studentDetails,
  table,
  total,
} from "./context.js";

export async function paymentReceipt(actor, id) {
  const payment = await readResource("payments", actor, id);
  const [student, fee, group] = await Promise.all([
    readResource("students", actor, String(payment.student)),
    readResource("fees", actor, String(payment.fee)),
    readResource("classes", actor, String(payment.class)),
  ]);
  if (String(fee.student) !== student.id || String(fee.class) !== group.id)
    fail(
      409,
      "RECEIPT_MISMATCH",
      "The payment and fee records need to be reconciled.",
    );
  const [subject, teacher, entries] = await Promise.all([
    readResource("subjects", actor, String(group.subject)),
    readResource("teachers", actor, String(group.teacher)),
    Payment.find({
      fee: fee.id,
      student: student.id,
      class: group.id,
      $or: [
        { createdAt: { $lt: payment.createdAt } },
        { createdAt: payment.createdAt, _id: { $lte: payment.id } },
      ],
    })
      .select("amountMinor")
      .lean(),
  ]);
  const paidMinor = total(entries, "amountMinor");
  if (paidMinor < payment.amountMinor || paidMinor > fee.amountMinor)
    fail(
      409,
      "RECEIPT_MISMATCH",
      "The payments for this fee need to be reconciled.",
    );
  const snapshot = { ...fee, paidMinor };
  return {
    number: payment.id,
    student: {
      id: student.id,
      name: person(student),
      registration: student.username,
      guardian: student.profile.guardian,
    },
    date: payment.date,
    amountMinor: payment.amountMinor,
    method: payment.method,
    reference: payment.reference,
    currency: "LKR",
    fee: fee.id,
    feeDescription: fee.description,
    dueDate: fee.dueDate,
    totalMinor: fee.amountMinor,
    paidMinor,
    balanceMinor: balance(snapshot),
    status: paymentStatus(snapshot),
    class: {
      id: group.id,
      name: group.name,
      code: group.code,
      subject: subject.name,
      teacher: person(teacher),
      grade: group.grade,
    },
    group,
    subject,
    teacher,
  };
}

function feeMetrics(fees) {
  return [
    ["Total assessed", money(total(fees, "amountMinor"))],
    ["Paid against fees", money(total(fees, "paidMinor"))],
    ["Outstanding balance", money(outstanding(fees))],
  ];
}

const paymentTable = (payments, refs, wide) =>
  table(
    "Recorded payments",
    [
      ["Payment date", 63],
      ...(wide
        ? [
            ["Student", "*"],
            ["Class code", 93],
            ["Receipt no.", 125],
            ["Bank reference", 100],
          ]
        : [
            ["Student / tuition class", "*"],
            ["Receipt / reference", 102],
          ]),
      ["Method", 80],
      ["Amount paid", 82],
      ["Status", 61],
    ],
    payments.map((payment) => {
      const account = refs.students.get(String(payment.student));
      const student = [person(account), account?.username]
        .filter(Boolean)
        .join("\n");
      const group = refs.classes.get(String(payment.class));
      return [
        payment.date,
        ...(wide
          ? [student, group?.code, payment.id, payment.reference]
          : [
              [student, className(group)].filter(Boolean).join("\n"),
              [payment.id, payment.reference].filter(Boolean).join("\n"),
            ]),
        payment.method,
        money(payment.amountMinor),
        "Recorded",
      ];
    }),
  );

export async function financeDocument(key, ctx) {
  if (key === "payment-receipt") {
    const receipt = await paymentReceipt(ctx.actor, ctx.filters.payment);
    return {
      reference: receipt.number,
      highlight: "Amount received",
      signature: "Authorized signature",
      metrics: [
        ["Total fee", money(receipt.totalMinor)],
        ["Amount received", money(receipt.amountMinor)],
        ["Balance after payment", money(receipt.balanceMinor)],
      ],
      sections: [
        details("Student and class", [
          ["Name", receipt.student.name],
          ["Registration ID", receipt.student.registration],
          ["Parent / guardian", receipt.student.guardian],
          ["Class", className(receipt.group)],
          ["Subject", receipt.class.subject],
          ["Grade", receipt.class.grade],
        ]),
        details("Payment details", [
          ["Paid on", receipt.date],
          ["Fee / period", receipt.feeDescription],
          ["Due date", receipt.dueDate],
          ["Method", receipt.method],
          ["Transaction", "Recorded"],
          ["Reference", receipt.reference],
          ["Cumulative paid", money(receipt.paidMinor)],
          ["Fee status", receipt.status],
        ]),
      ],
    };
  }
  const refs = await ctx.references();
  if (key === "fee-invoice") {
    const fee = await ctx.read("fees", ctx.filters.fee);
    const student = refs.students.get(String(fee.student));
    const group = await ctx.read("classes", String(fee.class));
    return {
      reference: fee.id,
      highlight: "Amount due",
      metrics: [
        ["Total fee", money(fee.amountMinor)],
        ["Amount paid", money(fee.paidMinor)],
        ["Amount due", money(balance(fee))],
      ],
      sections: [
        studentDetails(student),
        classDetails(group, refs),
        details("Fee obligation", [
          ["Description / period", fee.description],
          ["Due date", fee.dueDate],
          ["Amount due", money(balance(fee))],
          ["Payment status", paymentStatus(fee)],
        ]),
      ],
    };
  }

  if (
    ["class-fees", "outstanding-payments", "financial-summary"].includes(key)
  ) {
    const fees = (await ctx.records("fees")).filter(
      (fee) =>
        (key !== "outstanding-payments" || balance(fee) > 0) &&
        (!ctx.filters.paymentStatus ||
          paymentStatus(fee) === ctx.filters.paymentStatus),
    );
    const classIds = new Set(fees.map((fee) => String(fee.class)));
    const sections = [
      ...(ctx.selectedClass ? [classDetails(ctx.selectedClass, refs)] : []),
      feeTable(fees, refs, { wide: true }),
      ...(!ctx.selectedClass && classIds.size
        ? [
            classTable(
              (await ctx.groups()).filter((group) => classIds.has(group.id)),
              refs,
            ),
          ]
        : []),
    ];
    if (key === "financial-summary") {
      const feeIds = new Set(fees.map((fee) => fee.id));
      const payments = (await ctx.records("payments")).filter(
        (p) => !ctx.filters.paymentStatus || feeIds.has(String(p.fee)),
      );
      sections.unshift(
        details("Collection and obligation totals", [
          [
            "Payments dated in the selected period",
            money(total(payments, "amountMinor")),
          ],
          [
            "Fee selection",
            "Obligations due in the selected period. Paid and outstanding amounts are current balances.",
          ],
        ]),
      );
    }
    return {
      metrics: feeMetrics(fees),
      sections,
      highlight: "Outstanding balance",
    };
  }
  const payments = await ctx.records("payments");
  const metrics = [
    ["Payments", payments.length],
    ["Total collected", money(total(payments, "amountMinor"))],
  ];
  const fees = key === "student-payments" ? await ctx.records("fees") : null;
  if (fees)
    metrics.push(["Outstanding on selected fees", money(outstanding(fees))]);
  const classes = new Set(payments.map((payment) => String(payment.class)));
  const grouping =
    key === "monthly-income"
      ? (row) => row.date.slice(0, 7)
      : key === "daily-collections"
        ? (row) => row.date
        : null;
  const collectionRows = grouping
    ? [...groupBy(payments, grouping)].sort(([a], [b]) => a.localeCompare(b))
    : [];
  const recent = collectionRows
    .slice(-6)
    .map(([period, rows]) => [period, total(rows, "amountMinor")]);
  const maximum = Math.max(0, ...recent.map(([, amount]) => amount));
  const sections = [
    ...(ctx.student ? [studentDetails(ctx.student)] : []),
    ...(ctx.selectedClass ? [classDetails(ctx.selectedClass, refs)] : []),
    ...(fees
      ? [
          details("Reporting basis", [
            ["Payments", "Selected by recorded payment date."],
            [
              "Outstanding",
              "Current balances of fees due within the selected dates.",
            ],
          ]),
        ]
      : []),
    ...(maximum > 0
      ? [
          {
            title:
              collectionRows.length > 6
                ? "Collections | latest 6 recorded periods"
                : "Collections by period",
            bars: recent.map(([period, amount]) => [
              period,
              amount / maximum,
              money(amount),
            ]),
          },
        ]
      : []),
    ...(grouping
      ? [
          table(
            key === "monthly-income"
              ? "Monthly collections"
              : "Daily collections",
            [
              [key === "monthly-income" ? "Month" : "Date", "*"],
              ["Payments", 72],
              ["Cash", 82],
              ["Bank transfer", 82],
              ["Total", 92],
            ],
            collectionRows.map(([period, rows]) => [
              period,
              rows.length,
              money(
                total(
                  rows.filter((row) => row.method === "Cash"),
                  "amountMinor",
                ),
              ),
              money(
                total(
                  rows.filter((row) => row.method === "Bank Transfer"),
                  "amountMinor",
                ),
              ),
              money(total(rows, "amountMinor")),
            ]),
          ),
        ]
      : [paymentTable(payments, refs, key === "payment-history")]),
    ...(!ctx.selectedClass && classes.size
      ? [
          classTable(
            (await ctx.groups()).filter((group) => classes.has(group.id)),
            refs,
          ),
        ]
      : []),
  ];
  return { metrics, sections, highlight: "Total collected" };
}
