// src/createCollections.ts
//
// Applies the full schema for every collection the app uses.
// - Creates missing collections (then sets public access rules).
// - For existing collections it REPLACES the custom fields with the schema below
//   and re-sets all API rules to public (idempotent; re-running is safe).
// - A few collections write deterministic PocketBase ids (attendance = `${personId}_${date}`,
//   holidays = date without dashes, school settings singleton id "settings"); their `id`
//   field pattern is relaxed (^[a-zA-Z0-9_-]+$, len 1-255) so those ids are accepted.
import PocketBase from "pocketbase";

const pb = new PocketBase("http://127.0.0.1:8090");

const txt = (name: string, opt: Record<string, any> = {}) => ({ name, type: "text", required: false, ...opt });
const date = (name: string) => ({ name, type: "date", required: false });
const num = (name: string, opt: Record<string, any> = {}) => ({ name, type: "number", required: false, ...opt });
const bool = (name: string) => ({ name, type: "bool", required: false });
const json = (name: string) => ({ name, type: "json", required: false, maxSize: 10000000 });
const select = (name: string, values: string[]) => ({ name, type: "select", required: false, maxSelect: 1, values });

const SCHEMAS: { name: string; relaxId?: boolean; fields: () => any[] }[] = [
  {
    name: "students",
    fields: () => [
      txt("autoId", { unique: true }),
      txt("secondaryAutoId", { unique: true }),
      txt("name"),
      txt("rollNumber"),
      txt("class"),
      txt("parentName"),
      txt("parentPhone"),
      txt("email"),
      txt("address"),
      date("dateOfBirth"),
      select("gender", ["MALE", "FEMALE", "OTHER"]),
      date("admissionDate"),
      select("status", ["ACTIVE", "INACTIVE"]),
      txt("package"),
      num("feeAmount"),
      num("packageAmount"),
      select("discountType", ["amount", "percent"]),
      num("discountValue"),
      num("discountAmount"),
      num("sortOrder"),
      date("inactiveDate"),
      txt("deactivationReason"),
      num("refundAmount"),
      txt("refundDescription"),
      date("refundDate"),
      json("submittedDocuments"),
    ],
  },
  {
    name: "fees",
    fields: () => [
      txt("autoId", { unique: true }),
      txt("studentId"),
      txt("studentName"),
      num("originalAmount"),
      bool("applyDiscount"),
      select("discountType", ["amount", "percent"]),
      num("discountValue"),
      num("discountAmount"),
      num("payableAmount"),
      num("paymentAmount"),
      num("balanceAmount"),
      num("amount"),
      txt("type"),
      date("dueDate"),
      date("paidDate"),
      select("status", ["paid", "pending", "overdue"]),
      txt("description"),
      txt("billUrl"),
      txt("secondaryAutoId"),
    ],
  },
  {
    name: "expenses",
    fields: () => [
      txt("autoId", { unique: true }),
      txt("category"),
      num("amount"),
      txt("description"),
      date("date"),
      txt("paidTo"),
      txt("employeeId"),
      txt("studentId"),
      select("status", ["paid", "pending"]),
      txt("billUrl"),
      txt("salaryMonth"),
    ],
  },
  {
    name: "employees",
    fields: () => [
      txt("autoId", { unique: true }),
      txt("name"),
      txt("role"),
      txt("phone"),
      txt("email"),
      txt("address"),
      num("salary"),
      date("joinDate"),
      select("status", ["ACTIVE", "INACTIVE"]),
      txt("department"),
      txt("bankAccount"),
      txt("panTaxId"),
      num("oldSalary"),
      json("monthSalary"),
      bool("salaryAutoRefresh"),
      num("salaryRefreshDay"),
      date("inactiveDate"),
      num("clQuota"),
      num("clAllowance"),
      num("otherDeduction"),
      json("monthDeduction"),
      bool("hidden"),
    ],
  },
  {
    name: "attendance",
    relaxId: true,
    fields: () => [
      txt("personId"),
      txt("personName"),
      select("personType", ["student", "employee"]),
      date("date"),
      select("status", ["present", "late", "absent", "holiday"]),
      txt("class"),
      txt("role"),
      select("clStatus", ["approved", "disapproved"]),
    ],
  },
  {
    name: "holidays",
    relaxId: true,
    fields: () => [
      date("date"),
      txt("name"),
      select("type", ["manual", "sunday"]),
    ],
  },
  {
    name: "subjects",
    fields: () => [txt("name"), txt("code"), txt("description")],
  },
  {
    name: "teacher_subjects",
    fields: () => [
      txt("teacherId"),
      txt("teacherName"),
      txt("class"),
      json("subjectIds"),
      json("subjectNames"),
    ],
  },
  {
    name: "subject_configs",
    fields: () => [
      txt("class"),
      txt("subjectId"),
      txt("subjectName"),
      bool("doubled"),
      bool("allowSameDay"),
      bool("noTeacher"),
      num("periodsPerWeek"),
    ],
  },
  {
    name: "timetable",
    fields: () => [
      txt("class"),
      txt("day"),
      num("period"),
      txt("subjectId"),
      txt("subjectName"),
      txt("teacherId"),
      txt("teacherName"),
      txt("startTime"),
      txt("endTime"),
    ],
  },
  {
    name: "equipments",
    fields: () => [
      txt("autoId", { unique: true }),
      txt("name"),
      txt("category"),
      select("assignedToType", ["student", "teacher", "event", "school", "other"]),
      txt("assignedToId"),
      txt("assignedToName"),
      num("quantity"),
      select("condition", ["New", "Good", "Repair Needed", "Damaged", "Lost"]),
      date("purchaseDate"),
      num("value"),
      select("status", ["Pending", "Available", "Assigned", "In Repair", "Retired"]),
      txt("notes"),
    ],
  },
  {
    name: "causal_leaves",
    fields: () => [txt("employeeId"), date("date"), txt("reason")],
  },
  {
    name: "salary_slip_audits",
    fields: () => [txt("employeeId"), txt("generatedBy"), date("timestamp")],
  },
  {
    name: "school_settings",
    relaxId: true,
    fields: () => [
      txt("schoolName"),
      txt("schoolLogo"),
      txt("primaryColor"),
      txt("secondaryColor"),
      txt("address"),
      txt("phone"),
      txt("email"),
      txt("pdfHeading"),
      txt("pdfSubtitle"),
      txt("pdfStudentSubtitle"),
      txt("pdfFeesSubtitle"),
      txt("pdfEmployeeSubtitle"),
      txt("pdfExpenseSubtitle"),
      txt("pdfEquipmentSubtitle"),
      txt("pdfClassSummarySubtitle"),
      txt("pdfFinancialSubtitle"),
      txt("pdfFooterText"),
      num("pdfLogoWidth"),
      num("pdfLogoHeight"),
      txt("pdfHeaderColor"),
      txt("pdfBodyColor"),
      txt("pdfTableHeaderColor"),
      txt("pdfAccentColor"),
      num("pdfTitleSize"),
      num("pdfBodySize"),
      txt("offerTitle"),
      txt("offerPointsHeading"),
      txt("offerIntro"),
      txt("offerPoints"),
      txt("offerTerms"),
      txt("offerSignatory"),
      txt("offerAck"),
    ],
  },
];

async function main() {
  try {
    await pb.admins.authWithPassword("dakshvirpatil.sphs@gmail.com", "dakshpatil@123");
  } catch (e) {
    console.error("❌ Admin auth failed – check PocketBase is running", e);
    process.exit(1);
  }

  for (const schema of SCHEMAS) {
    const { name, relaxId, fields: makeFields } = schema;
    try {
      let col = await pb.collections.getOne(name).catch(() => null);
      const rules = { listRule: "", viewRule: "", createRule: "", updateRule: "", deleteRule: "" };
      if (col) {
        await pb.collections.update(col.id, rules);
        console.log(`📦 "${name}" exists – rules set to public`);
      } else {
        col = await pb.collections.create({ name, type: "base", ...rules });
        console.log(`✅ Created "${name}" with public rules`);
      }

      // Re-fetch so we keep the real system `id` field when replacing fields.
      col = await pb.collections.getOne(name).catch(() => null);
      const flexId = col?.fields.find((f: any) => f.name === "id");
      if (relaxId && flexId) {
        flexId.pattern = "^[a-zA-Z0-9_-]+$";
        flexId.min = 1;
        flexId.max = 255;
      }
      const fields = makeFields().filter((f: any) => f.name !== "id");
      const nextFields: any[] = flexId ? [flexId, ...fields] : fields;
      if (col) await pb.collections.update(col.id, { fields: nextFields });
      console.log(`   schema applied (${nextFields.length} fields)`);
    } catch (e: any) {
      console.error(`❌ Error setting up "${name}":`, e?.response?.data?.message || e?.message || e);
    }
  }

  pb.authStore.clear();
  console.log("🎉 All collections ready!");
}

main();