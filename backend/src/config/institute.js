import { z } from "zod";

const schema = z.object({
  INSTITUTE_NAME: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .default("Ziyora Educational Institute"),
  INSTITUTE_ADDRESS: z
    .string()
    .trim()
    .min(1)
    .max(220)
    .default("Akuressa, Matara"),
  INSTITUTE_PHONE: z
    .string()
    .trim()
    .regex(/^[+\d ()-]{7,30}$/)
    .optional(),
  INSTITUTE_EMAIL: z.email().max(100).optional(),
  INSTITUTE_WEBSITE: z
    .url({ protocol: /^https?$/ })
    .max(120)
    .optional(),
  INSTITUTE_ACADEMIC_YEAR: z.string().trim().min(1).max(30).optional(),
  INSTITUTE_LOGO_PATH: z.string().trim().min(1).optional(),
});

export function instituteSettings(env = {}) {
  const value = schema.parse(env);
  return {
    name: value.INSTITUTE_NAME,
    address: value.INSTITUTE_ADDRESS,
    phone: value.INSTITUTE_PHONE,
    email: value.INSTITUTE_EMAIL,
    website: value.INSTITUTE_WEBSITE,
    academicYear: value.INSTITUTE_ACADEMIC_YEAR,
    logoPath: value.INSTITUTE_LOGO_PATH,
  };
}
