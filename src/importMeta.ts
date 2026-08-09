// Shared import metadata + helpers for Excel imports.
// - `SHEET_SCHEMAS` tells the AI and the heuristic detector which column headers
//   belong to which target collection (canonical field -> accepted headers).
//  - `detectSheetFromHeaders` picks a sheet type from header names alone (offline).
// - `aiDetect` asks OpenRouter to pick the sheet type + map columns -> fields.
// - `resolveCell` reads one cell from a row honouring an AI mapping first.

export type SheetType =
  | 'students' | 'fees' | 'expenses' | 'employees' | 'equipments'
  | 'attendance' | 'holidays' | 'subjects' | 'teacher_subjects'
  | 'subject_configs' | 'timetable' | 'causal_leaves';

export interface SheetSchema {
  type: SheetType;
  label: string;
  // Distinctive headers used for heuristic detection (>=2 hits picks the sheet).
  signature: string[];
  fields: { field: string; aliases: string[] }[];
}

export const SHEET_SCHEMAS: SheetSchema[] = [
  {
    type: 'students', label: 'Students', signature: ['Class', 'Roll Number', 'Package', 'Admission Date'],
    fields: [
      { field: 'autoId', aliases: ['Auto ID', 'Student ID', 'Admission No', 'Enrollment No'] },
      { field: 'name', aliases: ['Name', 'Student Name'] },
      { field: 'rollNumber', aliases: ['Roll Number', 'Roll No', 'Roll'] },
      { field: 'class', aliases: ['Class', 'Class Name', 'Grade', 'Standard'] },
      { field: 'parentName', aliases: ['Parent Name', 'Parent/Guardian', 'Guardian'] },
      { field: 'parentPhone', aliases: ['Parent Phone', 'Parent Mobile', 'Contact'] },
      { field: 'email', aliases: ['Email', 'Email Address', 'Mail'] },
      { field: 'address', aliases: ['Address', 'Home Address'] },
      { field: 'dateOfBirth', aliases: ['Date of Birth', 'DOB', 'Birth Date'] },
      { field: 'gender', aliases: ['Gender', 'Sex'] },
      { field: 'admissionDate', aliases: ['Admission Date', 'Date of Admission', 'Join Date'] },
      { field: 'package', aliases: ['Package', 'Package Name', 'Fee Package'] },
      { field: 'feeAmount', aliases: ['Fee Amount', 'Fee', 'Amount', 'Fee Amount (Rs)', 'Tuition Amount', 'Fee (Rs)'] },
      { field: 'status', aliases: ['Status', 'Student Status'] },
      { field: 'documents', aliases: ['Documents', 'Submitted Documents'] },
    ],
  },
  {
    type: 'fees', label: 'Fees', signature: ['Student Name', 'Fee Type', 'Paid Amount', 'Balance'],
    fields: [
      { field: 'autoId', aliases: ['Auto ID', 'Receipt ID', 'Fee ID'] },
      { field: 'studentId', aliases: ['Student Auto ID', 'Student ID', 'Auto ID'] },
      { field: 'studentName', aliases: ['Student Name', 'Name'] },
      { field: 'originalAmount', aliases: ['Original Amount', 'Package Amount'] },
      { field: 'applyDiscount', aliases: ['Apply Discount', 'Discount Applied'] },
      { field: 'discountType', aliases: ['Discount Type'] },
      { field: 'discountValue', aliases: ['Discount Value', 'Discount (%)', 'Discount (Rs)'] },
      { field: 'discountAmount', aliases: ['Discount Amount'] },
      { field: 'payableAmount', aliases: ['Payable Amount', 'Payable'] },
      { field: 'paymentAmount', aliases: ['Payment Amount', 'Paid Amount', 'Amount Paid', 'Paid'] },
      { field: 'balanceAmount', aliases: ['Balance Amount', 'Balance'] },
      { field: 'amount', aliases: ['Amount', 'Fee Amount', 'Amount (Rs)'] },
      { field: 'type', aliases: ['Fee Type', 'Type', 'Fee'] },
      { field: 'dueDate', aliases: ['Due Date', 'Due'] },
      { field: 'paidDate', aliases: ['Paid Date', 'Payment Date', 'Date Paid'] },
      { field: 'status', aliases: ['Status', 'Payment Status'] },
      { field: 'description', aliases: ['Description', 'Remarks', 'Notes'] },
      { field: 'secondaryAutoId', aliases: ['Secondary ID', 'Secondary Auto ID'] },
    ],
  },
  {
    type: 'expenses', label: 'Expenses', signature: ['Paid To', 'Expense Category', 'Salary Month'],
    fields: [
      { field: 'autoId', aliases: ['Auto ID', 'Expense ID'] },
      { field: 'category', aliases: ['Category', 'Expense Category'] },
      { field: 'amount', aliases: ['Amount', 'Amount (Rs)', 'Cost', 'Expense'] },
      { field: 'description', aliases: ['Description', 'Details', 'Expense', 'Remarks'] },
      { field: 'date', aliases: ['Date', 'Expense Date', 'Payment Date'] },
      { field: 'paidTo', aliases: ['Paid To', 'Paid By', 'Vendor', 'Payee'] },
      { field: 'employeeId', aliases: ['Employee ID', 'Employee'] },
      { field: 'status', aliases: ['Status', 'Payment Status'] },
      { field: 'salaryMonth', aliases: ['Salary Month', 'Month', 'YEAR-MONTH'] },
    ],
  },
  {
    type: 'employees', label: 'Employees', signature: ['Role', 'Designation', 'Salary', 'Department'],
    fields: [
      { field: 'autoId', aliases: ['Auto ID', 'Employee ID'] },
      { field: 'name', aliases: ['Name', 'Employee Name', 'Staff Name'] },
      { field: 'role', aliases: ['Role', 'Designation', 'Position', 'Post'] },
      { field: 'phone', aliases: ['Phone', 'Phone Number', 'Mobile', 'Contact'] },
      { field: 'email', aliases: ['Email', 'Email Address'] },
      { field: 'address', aliases: ['Address'] },
      { field: 'salary', aliases: ['Salary', 'Monthly Salary', 'Base Salary', 'Wages'] },
      { field: 'joinDate', aliases: ['Join Date', 'Date of Joining', 'Joining Date', 'Admission Date'] },
      { field: 'status', aliases: ['Status'] },
      { field: 'department', aliases: ['Department', 'Dept'] },
      { field: 'bankAccount', aliases: ['Bank Account', 'Bank A/C', 'Account No', 'Bank'] },
      { field: 'panTaxId', aliases: ['PAN', 'PAN/Tax ID', 'Tax ID', 'PAN Number'] },
      { field: 'clQuota', aliases: ['CL Quota', 'Casual Leave', 'Annual Leave'] },
      { field: 'otherDeduction', aliases: ['Other Deduction', 'Deduction'] },
    ],
  },
  {
    type: 'equipments', label: 'Equipments', signature: ['Condition', 'Purchase Date', 'Quantity', 'Assigned To'],
    fields: [
      { field: 'autoId', aliases: ['Auto ID', 'Equipment ID'] },
      { field: 'name', aliases: ['Name', 'Equipment Name', 'Item Name', 'Item'] },
      { field: 'category', aliases: ['Category', 'Type'] },
      { field: 'assignedToType', aliases: ['Assigned Type', 'Assigned To Type', 'Type'] },
      { field: 'assignedToId', aliases: ['Assigned ID', 'Assigned To ID'] },
      { field: 'assignedToName', aliases: ['Assigned To', 'Assigned Name', 'Location', 'Assignee'] },
      { field: 'quantity', aliases: ['Quantity', 'Qty', 'Count'] },
      { field: 'condition', aliases: ['Condition', 'State'] },
      { field: 'purchaseDate', aliases: ['Purchase Date', 'Date', 'Purchase'] },
      { field: 'value', aliases: ['Value', 'Price', 'Cost', 'Amount'] },
      { field: 'status', aliases: ['Status'] },
      { field: 'notes', aliases: ['Notes', 'Description'] },
    ],
  },
  {
    type: 'attendance', label: 'Attendance', signature: ['Attendance', 'Work Date', 'Employee Name'],
    fields: [
      { field: 'personId', aliases: ['Employee ID', 'Student ID', 'Person ID', 'Auto ID'] },
      { field: 'personName', aliases: ['Name', 'Employee Name', 'Student Name', 'Person Name'] },
      { field: 'personType', aliases: ['Person Type', 'Type', 'Student/Employee'] },
      { field: 'date', aliases: ['Date', 'Attendance Date', 'Day', 'Att Date'] },
      { field: 'status', aliases: ['Status', 'Attendance', 'Mark', 'Attendance Status'] },
      { field: 'class', aliases: ['Class'] },
      { field: 'role', aliases: ['Role', 'Designation'] },
      { field: 'clStatus', aliases: ['CL Status', 'Leave Approved'] },
    ],
  },
  {
    type: 'holidays', label: 'Holidays', signature: ['Holiday', 'Working'],
    fields: [
      { field: 'date', aliases: ['Date', 'Holiday Date', 'Day'] },
      { field: 'name', aliases: ['Name', 'Holiday Name', 'Holiday', 'Reason'] },
      { field: 'type', aliases: ['Type', 'Holiday Type'] },
    ],
  },
  {
    type: 'subjects', label: 'Subjects', signature: ['Subject Code', 'Code'],
    fields: [
      { field: 'name', aliases: ['Name', 'Subject Name'] },
      { field: 'code', aliases: ['Code', 'Subject Code'] },
      { field: 'description', aliases: ['Description'] },
    ],
  },
  {
    type: 'teacher_subjects', label: 'Teacher Subjects', signature: ['Teacher', 'Subject ID'],
    fields: [
      { field: 'teacherId', aliases: ['Teacher ID', 'Teacher Auto ID'] },
      { field: 'teacherName', aliases: ['Teacher Name', 'Name', 'Teacher'] },
      { field: 'class', aliases: ['Class'] },
      { field: 'subjectIds', aliases: ['Subject IDs', 'Subjects', 'Subject ID'] },
      { field: 'subjectNames', aliases: ['Subject Names', 'Subjects'] },
    ],
  },
  {
    type: 'subject_configs', label: 'Subject Configs', signature: ['Subject', 'Periods', 'Stack'],
    fields: [
      { field: 'class', aliases: ['Class'] },
      { field: 'subjectId', aliases: ['Subject ID', 'Subject Code'] },
      { field: 'subjectName', aliases: ['Subject Name', 'Subject'] },
      { field: 'doubled', aliases: ['Doubled', 'Double Period'] },
      { field: 'allowSameDay', aliases: ['Allow Same Day', 'Same Day'] },
      { field: 'noTeacher', aliases: ['No Teacher'] },
      { field: 'periodsPerWeek', aliases: ['Periods Per Week', 'Periods', 'Weekly Periods'] },
    ],
  },
  {
    type: 'timetable', label: 'Timetable', signature: ['Period', 'Day', 'Start Time', 'End Time'],
    fields: [
      { field: 'class', aliases: ['Class'] },
      { field: 'day', aliases: ['Day', 'Day 1', 'Weekday'] },
      { field: 'period', aliases: ['Period', 'Period No', 'Slot'] },
      { field: 'subjectId', aliases: ['Subject ID', 'Subject Code'] },
      { field: 'subjectName', aliases: ['Subject Name', 'Subject'] },
      { field: 'teacherId', aliases: ['Teacher ID', 'Teacher Auto ID'] },
      { field: 'teacherName', aliases: ['Teacher Name', 'Teacher'] },
      { field: 'startTime', aliases: ['Start Time', 'Start'] },
      { field: 'endTime', aliases: ['End Time', 'End'] },
    ],
  },
  {
    type: 'causal_leaves', label: 'Causal Leaves', signature: ['Leave', 'Reason'],
    fields: [
      { field: 'employeeId', aliases: ['Employee ID', 'Employee Auto ID'] },
      { field: 'date', aliases: ['Date', 'Leave Date'] },
      { field: 'reason', aliases: ['Reason', 'Reason', 'Description'] },
    ],
  },
];

export const SCHEMA_BY_TYPE: Record<string, SheetSchema> = Object.fromEntries(
  SHEET_SCHEMAS.map(s => [s.type, s])
) as Record<string, SheetSchema>;

// Heuristic detection from headers alone (no AI required / no network).
export function detectSheetFromHeaders(headers: string[]): SheetType | null {
  const lower = headers.map(h => h.toLowerCase().trim());
  let best: { type: SheetType; score: number } | null = null;
  for (const s of SHEET_SCHEMAS) {
    const sig = s.signature.map(x => x.toLowerCase());
    const hits = sig.filter(x => lower.some(h => h.includes(x))).length;
    if (hits > 0 && (best === null || hits > best.score)) best = { type: s.type, score: hits };
  }
  return best && best.score >= 2 ? best.type : null;
}

export const cellFromRow = (
  row: any,
  mapping: Record<string, string> | null | undefined,
  field: string,
  aliases: string[]
): string => {
  // 1) AI mapping takes priority (key = canonical field name).
  const header = mapping?.[field];
  if (header) {
    const v = row[header];
    if (v !== undefined && String(v).trim() !== '') return String(v).trim();
  }
  // 2) Fall back to any known alias (keys are matched case-insensitively).
  const keys = Object.keys(row);
  for (const a of aliases) {
    const k = keys.find(x => x.toLowerCase() === a.toLowerCase());
    if (k && String(row[k]).trim() !== '') return String(row[k]).trim();
  }
  return '';
};

// ===== OpenRouter (AI) detection =====
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_KEY: string = (import.meta as any).env?.VITE_OPENROUTER_KEY || '';
const OPENROUTER_MODEL: string =
  (import.meta as any).env?.VITE_OPENROUTER_MODEL || 'google/gemma-4-26b-a4b-it:free';

export const aiAvailable = () => !!OPENROUTER_KEY;

const fieldList = (s: SheetSchema) =>
  s.fields.map(f => `${f.field} (headers: ${f.aliases.join(', ') || 'any'})`).join('\n');

const SYSTEM = `You map uploaded spreadsheet columns onto fields of a school management app so the app can import them.
For each sheet type below you know its canonical JSON field names.
Pick ONE matching sheet type for the given headers + sample rows. Then return a mapping of canonical field -> exact column header (must be one of the given headers). Only include columns that exist.

Allowed sheet types and their fields:
${SHEET_SCHEMAS.map(s => `- ${s.type}:\n${fieldList(s)}`).join('\n\n')}

Rules:
- Choose based on the columns, not the values of a single cell.
- "Type"/"Status" alone is not enough — require other clues.
- If a header has no sensible place to map, omit it.
- Output ONLY JSON with no commentary: {"type": "<sheetType>", "mapping": {"FIELD": "exact column header"}}.`;

export interface AIDetectResult {
  type: SheetType | null;
  mapping: Record<string, string>;
  usedAI: boolean;
}

export const aiDetectSheet = async (
  headers: string[],
  samples: any[]
): Promise<AIDetectResult> => {
  if (!OPENROUTER_KEY) return { type: null, mapping: {}, usedAI: false };

  const prompt =
    'Headers: ' + JSON.stringify(headers) +
    '\nSample rows:\n' + JSON.stringify(samples.slice(0, 3), null, 0);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENROUTER_KEY}`,
        'HTTP-Referer': window.location.origin,
        'X-Title': 'School OS Import',
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: prompt },
        ],
        temperature: 0,
        max_tokens: 2048,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { type: null, mapping: {}, usedAI: true };
    const data: any = await res.json();
    const content: string = data.choices?.[0]?.message?.content || '';
    const parsed = JSON.parse(
      content.replace(/^```(json)?\s*/i, '').replace(/\s*```$/, '')
    );

    const type: SheetType | null = SCHEMA_BY_TYPE[parsed.type] ? parsed.type : null;
    const mapping: Record<string, string> = {};
    if (parsed.mapping && typeof parsed.mapping === 'object') {
      for (const [field, header] of Object.entries<any>(parsed.mapping)) {
        if (SCHEMA_BY_TYPE[type!]?.fields.some(f => f.field === field)) {
          mapping[field] = String(header);
        }
      }
    }
    if (!type) return { type: null, mapping: {}, usedAI: true };
    return { type, mapping, usedAI: type !== null };
  } catch {
    return { type: null, mapping: {}, usedAI: true };
  }
};