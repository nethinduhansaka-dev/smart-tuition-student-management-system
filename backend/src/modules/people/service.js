import mongoose from "mongoose";
import { User, Session } from "../../models/index.js";
import { hashPassword } from "../auth/passwords.js";
import { publicUser } from "../auth/service.js";
import { fail } from "../../utils/errors.js";
export async function createAccount(values) {
  const { password, ...record } = values;
  return publicUser(
    await User.create({
      ...record,
      passwordHash: await hashPassword(password),
    }),
  );
}
export async function updateAccount(actor, id, values) {
  if (id === actor.id && values.status === "Inactive")
    fail(409, "SELF_DEACTIVATION", "You cannot deactivate your own account.");
  return mongoose.connection.transaction(async (session) => {
    const user = await User.findById(id).session(session);
    if (!user) fail(404, "NOT_FOUND", "Account not found.");
    Object.assign(user, values);
    await user.save({ session });
    if (values.status === "Inactive")
      await Session.deleteMany({ user: id }).session(session);
    return publicUser(user);
  });
}
