import { Subject } from "../../models/index.js";
import { fail } from "../../utils/errors.js";
export const createSubject = (values) => Subject.create(values);
export async function updateSubject(id, values) {
  const record = await Subject.findByIdAndUpdate(id, values, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!record) fail(404, "NOT_FOUND", "Subject not found.");
  return record;
}
