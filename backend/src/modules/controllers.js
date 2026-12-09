import { createAccount, updateAccount } from "./people/service.js";
import { createSubject, updateSubject } from "./catalogue/service.js";
import { saveClass, enroll } from "./classes/service.js";
import {
  recordAttendance,
  createExam,
  recordResults,
} from "./academic/service.js";
import { createFee, recordPayment } from "./payments/service.js";
import {
  saveAnnouncement,
  deleteAnnouncement,
} from "./announcements/service.js";
import {
  queryResource,
  readResource,
  serialize,
  dashboard,
} from "./queries.js";
import { fail } from "../utils/errors.js";
import { paymentReceipt } from "./documents/finance.js";
const send = (res, data, status = 200) =>
  res.status(status).json({ data: data?._id ? serialize(data) : data });
export const list = (resource) => async (req, res) =>
  res.json(await queryResource(resource, req.user, req.validated.query));
export const read = (resource) => async (req, res) =>
  send(res, await readResource(resource, req.user, req.params.id));
export const accountCreate = async (req, res) =>
  send(res, await createAccount(req.validated.body), 201);
export const accountUpdate = async (req, res) =>
  send(res, await updateAccount(req.user, req.params.id, req.validated.body));
export const subjectCreate = async (req, res) =>
  send(res, await createSubject(req.validated.body), 201);
export const subjectUpdate = async (req, res) =>
  send(res, await updateSubject(req.params.id, req.validated.body));
export const classCreate = async (req, res) =>
  send(res, await saveClass(req.user, req.validated.body), 201);
export const classUpdate = async (req, res) =>
  send(res, await saveClass(req.user, req.validated.body, req.params.id));
export const enrollmentCreate = async (req, res) =>
  send(
    res,
    await enroll(req.user, req.params.id, req.validated.body.student),
    201,
  );
export const attendanceSave = async (req, res) =>
  send(res, await recordAttendance(req.user, req.validated.body));
export const feeCreate = async (req, res) =>
  send(res, await createFee(req.user, req.validated.body), 201);
export const paymentCreate = async (req, res) =>
  send(res, await recordPayment(req.user, req.validated.body), 201);
export const examCreate = async (req, res) =>
  send(res, await createExam(req.user, req.validated.body), 201);
export const resultsSave = async (req, res) =>
  send(res, await recordResults(req.user, req.params.id, req.validated.body));
export const noticeCreate = async (req, res) =>
  send(res, await saveAnnouncement(req.user, req.validated.body), 201);
export const noticeUpdate = async (req, res) =>
  send(
    res,
    await saveAnnouncement(req.user, req.validated.body, req.params.id),
  );
export const noticeDelete = async (req, res) =>
  send(res, await deleteAnnouncement(req.params.id));
export const summary = (academicYear) => async (req, res) =>
  send(res, { ...(await dashboard(req.user)), academicYear });
export async function receipt(req, res) {
  const { group, subject, teacher, ...data } = await paymentReceipt(
    req.user,
    req.params.id,
  );
  send(res, data);
}
export async function report(req, res) {
  if (
    !["students", "attendance", "payments", "examinations"].includes(
      req.params.kind,
    )
  )
    fail(404, "NOT_FOUND", "Report not found.");
  res.json(await queryResource(req.params.kind, req.user, req.validated.query));
}
