import { Router } from "express";
import { z } from "zod";
import { authenticate, roles } from "../middleware/auth.js";
import { User } from "../models/index.js";
import { fail } from "../utils/errors.js";
import * as v from "../validators/index.js";
import * as c from "./controllers.js";
import { documentRoutes } from "./documents/routes.js";
import { paymentSlipRoutes } from "./payments/slip-routes.js";
import {
  readStudentIdCard,
  readStudentRecord,
  readStudentRecordPhoto,
  recordPhotoUrl,
} from "./people/student-record.js";
import {
  profileImageUpload,
  sendProfileImage,
} from "./profile-image/routes.js";
import { saveProfileImage } from "./profile-image/service.js";
import {
  createImageStorage,
  imageKeyPattern,
} from "./profile-image/storage.js";
export function resourceRoutes(config) {
  const r = Router();
  const imageStorage =
    config.imageStorage || createImageStorage(config.profileImageDirectory);
  r.use(authenticate);
  r.use("/payment-slips", paymentSlipRoutes());
  r.use("/documents", documentRoutes(config));
  r.param("id", (req, res, next, value) => {
    v.id.parse(value);
    next();
  });
  const admin = roles("admin"),
    academic = roles("admin", "teacher");
  r.get("/users/:id/profile-image/:key", admin, async (req, res) => {
    const { id, key } = req.params;
    if (
      !imageKeyPattern.test(key) ||
      !(await User.exists({ _id: id, profileImage: key }))
    )
      fail(404, "IMAGE_NOT_FOUND", "Profile photo is unavailable.");
    await sendProfileImage(imageStorage, key, res);
  });
  r.get(
    "/students/:id/id-card",
    roles("admin", "student"),
    async (req, res) => {
      res.json({
        data: await readStudentIdCard(req.user, req.params.id, config),
      });
    },
  );
  r.get("/students/:id/record", academic, async (req, res) => {
    res.json({ data: await readStudentRecord(req.user, req.params.id) });
  });
  r.get("/students/:id/record/photo", academic, async (req, res) => {
    const photo = await readStudentRecordPhoto(
      req.user,
      req.params.id,
      imageStorage,
    );
    res.type("image/webp").send(photo);
  });
  r.post(
    "/students/:id/record/photo",
    admin,
    profileImageUpload,
    async (req, res) => {
      const { data, meta } = await saveProfileImage(
        { _id: req.params.id, role: "student" },
        imageStorage,
        req.body,
        req.get("content-type").toLowerCase(),
      );
      res.json({
        data: { photoUrl: recordPhotoUrl(data.id, data.updatedAt) },
        meta,
      });
    },
  );
  for (const resource of [
    "users",
    "students",
    "teachers",
    "subjects",
    "classes",
    "attendance",
    "fees",
    "payments",
    "examinations",
    "announcements",
  ]) {
    r.get(`/${resource}`, v.validate(v.listQuery, "query"), c.list(resource));
    r.get(`/${resource}/:id`, c.read(resource));
  }
  r.post("/users", admin, v.validate(v.createUser), c.accountCreate);
  r.patch("/users/:id", admin, v.validate(v.updateUser), c.accountUpdate);
  r.post("/subjects", admin, v.validate(v.subject), c.subjectCreate);
  r.put("/subjects/:id", admin, v.validate(v.subject), c.subjectUpdate);
  r.post("/classes", admin, v.validate(v.classBody), c.classCreate);
  r.put("/classes/:id", admin, v.validate(v.classBody), c.classUpdate);
  r.post(
    "/classes/:id/enrollments",
    admin,
    v.validate(z.strictObject({ student: v.id })),
    c.enrollmentCreate,
  );
  r.put("/attendance", academic, v.validate(v.attendance), c.attendanceSave);
  r.post("/fees", admin, v.validate(v.fee), c.feeCreate);
  r.post("/payments", admin, v.validate(v.payment), c.paymentCreate);
  r.get("/payments/:id/receipt", roles("admin", "student"), c.receipt);
  r.post("/examinations", admin, v.validate(v.examination), c.examCreate);
  r.put(
    "/examinations/:id/results",
    roles("teacher"),
    v.validate(v.results),
    c.resultsSave,
  );
  r.post(
    "/announcements",
    academic,
    v.validate(v.announcement),
    c.noticeCreate,
  );
  r.put(
    "/announcements/:id",
    academic,
    v.validate(v.announcement),
    c.noticeUpdate,
  );
  r.delete("/announcements/:id", admin, c.noticeDelete);
  r.get("/reports/dashboard", c.summary(config.institute?.academicYear));
  r.get("/reports/:kind", v.validate(v.listQuery, "query"), c.report);
  return r;
}
