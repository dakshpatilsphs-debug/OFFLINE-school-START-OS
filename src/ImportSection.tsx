import React, { useState } from 'react';
import {
  FiUpload, FiCpu, FiCheck, FiAlertCircle, FiRefreshCw, FiDownload, FiX
} from 'react-icons/fi';
import * as XLSX from 'xlsx';
import {
  addStudent, addFee, addExpense, addEmployee, addEquipment,
  saveAttendance, addHoliday, addSubject,
  saveTeacherSubjects, saveSubjectConfig, saveTimetableEntries, addCausalLeave,
  getStudents, getEmployees, getSubjects, getNextSequentialId,
  generateSecondaryStudentId,
} from './pocketbase';
import { DEFAULT_PERIODS } from './types';
import {
  SHEET_SCHEMAS, SCHEMA_BY_TYPE, detectSheetFromHeaders,
  cellFromRow, aiAvailable, aiDetectSheet,
} from './importMeta';
import type { SheetType } from './importMeta';

interface ParsedSheet {
  name: string;
  headers: string[];
  rows: any[];
}

interface RefData {
  students: any[];
  employees: any[];
  subjects: any[];
}

interface ImportProgress {
  active: boolean;
  current: number;
  total: number;
  status: string;
  success: number;
  failed: number;
}

interface ImportSectionProps {
  packages: { name: string; amount: number }[];
  classes: string[];
  isReadOnly?: boolean;
  showNotification: (msg: string, type: 'success' | 'error') => void;
  setImportProgress: React.Dispatch<React.SetStateAction<ImportProgress>>;
  loadData: () => Promise<void>;
}

interface BuildCtx {
  seq: number;
  ref: RefData;
  packages: { name: string; amount: number }[];
  classRollCounts: Record<string, number>;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const cleanRecord = (obj: any): any => {
  const out: any = {};
  for (const k in obj) {
    const v = obj[k];
    if (v === undefined || v === null) continue;
    if (typeof v === 'number' && (isNaN(v) || !isFinite(v))) continue;
    out[k] = v;
  }
  return out;
};
const getErr = (e: any) => (e?.message ? String(e.message) : 'Unknown error');

// ===== value normalizers =====
const toISODate = (v: any): string => {
  if (v === undefined || v === null || v === '') return '';
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return isNaN(+d) ? '' : d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(+d) ? '' : d.toISOString().slice(0, 10);
};
const toBool = (v: any): boolean => {
  const s = String(v ?? '').trim().toLowerCase();
  return ['true', 'yes', 'y', '1', 'x'].includes(s) || s === '✓';
};
const toNum = (v: any): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
};
const toList = (v: any): string[] =>
  String(v ?? '').split(/[,;]+/).map(s => s.trim()).filter(Boolean);
const normDay = (v: any): string => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const m = s.match(/day\s*(\d)/i) || s.match(/^(\d)$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 5) return WEEKDAYS[n - 1];
  }
  const low = s.toLowerCase();
  const day = WEEKDAYS.find(d => low === d.toLowerCase() || low.startsWith(d.toLowerCase().slice(0, 3)));
  return day || s;
};
const normAssignedType = (v: any): string => {
  const s = String(v ?? '').toLowerCase();
  if (s.includes('student')) return 'student';
  if (s.includes('teacher') || s.includes('employee') || s.includes('staff')) return 'teacher';
  if (s.includes('event')) return 'event';
  if (s.includes('school')) return 'school';
  return 'other';
};
const normClStatus = (v: any): string | undefined => {
  const s = String(v ?? '').toLowerCase();
  if (!s) return undefined;
  if (s.includes('appr') || s.includes('yes') || s === '1') return 'approved';
  if (s.includes('disappr') || s.includes('no') || s === '0') return 'disapproved';
  return undefined;
};

// ===== one filled-in sample row per sheet type (keyed by canonical field) =====
const SAMPLE_ROWS: Partial<Record<SheetType, Record<string, any>>> = {
  students: {
    autoId: 'STU-101', name: 'Aarav Sharma', rollNumber: '001', class: '5 ST',
    parentName: 'Rajesh Sharma', parentPhone: '9876543210', email: 'parent@example.com',
    address: '12, MG Road, New Delhi', dateOfBirth: '2015-04-12', gender: 'Male',
    admissionDate: '2025-06-01', package: 'Basic', feeAmount: 16000, status: 'ACTIVE',
  },
  fees: {
    autoId: 'FEE-101', studentId: 'STU-001', studentName: 'Aarav Sharma', amount: 16000,
    type: 'Tuition Fee', dueDate: '2026-01-10', paidDate: '2026-01-05', status: 'paid',
    description: 'Term 1 fees', secondaryAutoId: 'S2-AARAV-5ST-001',
  },
  expenses: {
    autoId: 'EXP-101', category: 'Stationery', amount: 2500, description: 'Notebooks for class 5',
    date: '2026-01-08', paidTo: 'Stationery Mart', status: 'paid',
  },
  employees: {
    autoId: 'EMP-101', name: 'Raveena Verma', role: 'TEACHER', phone: '9876511223',
    email: 'raveena@example.com', address: '45, Park Street, Delhi', salary: 25000,
    joinDate: '2024-04-01', status: 'ACTIVE', department: 'Academics',
    bankAccount: '12345678901', panTaxId: 'GABCD1234E', clQuota: 12,
  },
  equipments: {
    autoId: 'EQP-101', name: 'Projector', category: 'Electronics',
    assignedToType: 'student', assignedToId: 'STU-001', assignedToName: 'Aarav Sharma',
    quantity: 1, condition: 'Good', purchaseDate: '2025-01-15', value: 45000,
    status: 'Assigned', notes: 'Class 5 projector',
  },
  attendance: {
    personId: 'STU-001', personName: 'Aarav Sharma', personType: 'student',
    date: '2026-01-05', status: 'present', class: '5 ST',
  },
  holidays: {
    date: '2026-01-26', name: 'Republic Day', type: 'holiday',
  },
  subjects: {
    name: 'Mathematics', code: 'MATH-101', description: 'Algebra and Geometry',
  },
  teacher_subjects: {
    teacherId: 'EMP-001', teacherName: 'Raveena Verma', class: '5 ST',
    subjectIds: '1,2', subjectNames: 'Mathematics,Science',
  },
  subject_configs: {
    class: '5 ST', subjectId: '1', subjectName: 'Mathematics',
    doubled: 'No', allowSameDay: 'No', noTeacher: 'No', periodsPerWeek: 6,
  },
  timetable: {
    class: '5 ST', day: 'Day 1', period: 1, subjectId: '1', subjectName: 'Mathematics',
    teacherId: 'EMP-001', teacherName: 'Raveena Verma', startTime: '09:00', endTime: '09:40',
  },
  causal_leaves: {
    employeeId: 'EMP-001', date: '2026-01-07', reason: 'Family function',
  },
};

export const ImportSection: React.FC<ImportSectionProps> = ({
  packages, isReadOnly, showNotification, setImportProgress, loadData,
}) => {
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [type, setType] = useState<SheetType | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [aiBusy, setAiBusy] = useState(false);
  const [aiUsed, setAiUsed] = useState(false);
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);

  const sheet = sheets[sheetIdx] || null;
  const schema = type ? SCHEMA_BY_TYPE[type] : null;

  const loadRef = async (): Promise<RefData> => {
    const [students, employees, subjects] = await Promise.all([
      getStudents().catch(() => []),
      getEmployees().catch(() => []),
      getSubjects().catch(() => []),
    ]);
    return { students, employees, subjects };
  };

  const findStudentId = (name: string, ref: RefData): string => {
    const n = name.trim().toLowerCase();
    return ref.students.find((s: any) => String(s.name || '').toLowerCase() === n)?.autoId || '';
  };
  const findEmpId = (name: string, ref: RefData): string => {
    const n = name.trim().toLowerCase();
    return ref.employees.find((e: any) => String(e.name || '').toLowerCase() === n)?.autoId || '';
  };
  const findSubjectId = (nameOrCode: string, ref: RefData): string => {
    const n = String(nameOrCode || '').trim().toLowerCase();
    return (
      ref.subjects.find((s: any) => String(s.name || '').toLowerCase() === n)?.id ||
      ref.subjects.find((s: any) => String(s.code || '').toLowerCase() === n)?.id ||
      ref.subjects.find((s: any) => String(s.code || '').toLowerCase().includes(n))?.id ||
      ''
    );
  };
  const subjectNameOf = (id: string, ref: RefData): string =>
    ref.subjects.find((s: any) => s.id === id)?.name || '';

  const autoMapColumns = (headers: string[], t: SheetType | null): Record<string, string> => {
    const map: Record<string, string> = {};
    const sc = t ? SCHEMA_BY_TYPE[t] : null;
    if (!sc) return map;
    for (const h of headers) {
      const low = h.toLowerCase().trim();
      const fld = sc.fields.find(f =>
        f.aliases.some(a => {
          const al = a.toLowerCase();
          return low === al || low.includes(al);
        })
      );
      if (fld) map[h] = fld.field;
    }
    return map;
  };

  const processFile = (file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const parsed: ParsedSheet[] = [];
        for (const name of wb.SheetNames) {
          const json: any[] = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' });
          const rows = json.filter(r => Object.values(r).some(v => String(v).trim() !== ''));
          if (rows.length === 0) continue;
          const headers = Object.keys(rows[0]);
          parsed.push({ name, headers, rows });
        }
        if (parsed.length === 0) {
          showNotification('No data found in file', 'error');
          return;
        }
        setSheets(parsed);
        setSheetIdx(0);
        const first = parsed[0];
        const detected = detectSheetFromHeaders(first.headers);
        setType(detected);
        setAiUsed(false);
        setColumnMap(autoMapColumns(first.headers, detected));
        showNotification(`Detected: ${detected ? SCHEMA_BY_TYPE[detected].label : 'unknown'} (${first.headers.length} columns, ${first.rows.length} rows)`, 'success');
      } catch (err: any) {
        showNotification(`Failed to read file: ${getErr(err)}`, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (importing || isReadOnly) return;
    const file = Array.from(e.dataTransfer.files || []).find(f => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (!file) { showNotification('Please drop an .xlsx, .xls or .csv file', 'error'); return; }
    processFile(file);
  };

  const handleSheetChange = (idx: number) => {
    setSheetIdx(idx);
    const s = sheets[idx];
    if (!s) return;
    const detected = detectSheetFromHeaders(s.headers);
    setType(detected);
    setAiUsed(false);
    setColumnMap(autoMapColumns(s.headers, detected));
  };

  const handleTypeChange = (t: SheetType) => {
    setType(t);
    setAiUsed(false);
    if (sheet) setColumnMap(autoMapColumns(sheet.headers, t));
  };

  const runAI = async () => {
    if (!sheet) return;
    setAiBusy(true);
    const res = await aiDetectSheet(sheet.headers, sheet.rows);
    setAiUsed(res.usedAI);
    if (res.type) {
      setType(res.type);
      const map: Record<string, string> = {};
      for (const [field, header] of Object.entries(res.mapping)) {
        if (sheet.headers.includes(header)) map[header] = field;
      }
      setColumnMap(map);
      showNotification(`AI mapped ${Object.keys(map).length} columns → ${SCHEMA_BY_TYPE[res.type].label}`, 'success');
    } else if (res.usedAI) {
      showNotification('AI could not detect the sheet type. Set it manually.', 'error');
    } else {
      showNotification('AI assistant is not configured (missing API key). Using manual mapping.', 'error');
    }
    setAiBusy(false);
  };

  const downloadSample = () => {
    if (!schema || !type) return;
    const headers = schema.fields.map(f => f.aliases[0] || f.field);
    const sample = SAMPLE_ROWS[type] || {};
    const aoa: any[][] = [headers];
    aoa.push(schema.fields.map(f => sample[f.field] !== undefined ? sample[f.field] : ''));
    aoa.push(schema.fields.map(() => ''));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), schema.label);
    XLSX.writeFile(wb, `${schema.label}_sample.xlsx`);
  };

  // ===== per-type row builders =====
  const buildStudents = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const name = cellFromRow(row, rev, 'name', ['Name', 'Student Name']).toUpperCase();
    const studentClass = cellFromRow(row, rev, 'class', ['Class', 'Class Name', 'Grade', 'Standard']);
    const importedRoll = cellFromRow(row, rev, 'rollNumber', ['Roll Number', 'Roll No', 'Roll']);
    let syncedRoll = importedRoll;
    if (!syncedRoll) {
      if (studentClass) {
        ctx.classRollCounts[studentClass] = (ctx.classRollCounts[studentClass] || 0) + 1;
        syncedRoll = String(ctx.classRollCounts[studentClass]).padStart(3, '0');
      } else {
        syncedRoll = String(ctx.seq).padStart(3, '0');
      }
    }
    const pkgRaw = cellFromRow(row, rev, 'package', ['Package', 'Package Name', 'Fee Package']);
    const feeAmountRaw = toNum(cellFromRow(row, rev, 'feeAmount', ['Fee Amount', 'Fee', 'Amount', 'Amount (Rs)', 'Tuition Amount']));
    let resolvedPackage = '';
    let resolvedAmount = 0;
    if (pkgRaw) {
      const matchedPkg = ctx.packages.find(p => p.name.toLowerCase() === pkgRaw.toLowerCase());
      if (matchedPkg) {
        resolvedPackage = matchedPkg.name;
        resolvedAmount = matchedPkg.amount;
      } else {
        const pkgAsNum = toNum(pkgRaw);
        if (pkgAsNum > 0) {
          const matchByAmount = ctx.packages.find(p => p.amount === pkgAsNum);
          resolvedPackage = matchByAmount ? matchByAmount.name : 'Custom';
          resolvedAmount = pkgAsNum;
        } else {
          resolvedPackage = pkgRaw;
        }
      }
    }
    if (feeAmountRaw > 0) {
      resolvedAmount = feeAmountRaw;
      if (!resolvedPackage || (ctx.packages.find(p => p.name === resolvedPackage)?.amount !== feeAmountRaw)) {
        if (!ctx.packages.find(p => p.amount === feeAmountRaw)) resolvedPackage = 'Custom';
      }
    }
    if (!resolvedPackage) resolvedPackage = 'Basic';
    if (resolvedAmount === 0) resolvedAmount = ctx.packages.find(p => p.name === resolvedPackage)?.amount || 0;

    const finalClass = studentClass.toUpperCase();
    return cleanRecord({
      autoId: cellFromRow(row, rev, 'autoId', ['Auto ID', 'Student ID', 'Admission No', 'Enrollment No']) || ('STU-' + String(ctx.seq).padStart(3, '0')),
      name,
      rollNumber: syncedRoll,
      class: finalClass,
      parentName: cellFromRow(row, rev, 'parentName', ['Parent Name', 'Parent/Guardian', 'Guardian']).toUpperCase(),
      parentPhone: cellFromRow(row, rev, 'parentPhone', ['Parent Phone', 'Parent Mobile', 'Contact']),
      email: cellFromRow(row, rev, 'email', ['Email', 'Email Address', 'Mail']),
      address: cellFromRow(row, rev, 'address', ['Address', 'Home Address']),
      dateOfBirth: toISODate(cellFromRow(row, rev, 'dateOfBirth', ['Date of Birth', 'DOB', 'Birth Date'])),
      gender: cellFromRow(row, rev, 'gender', ['Gender', 'Sex']).toUpperCase() || 'MALE',
      admissionDate: toISODate(cellFromRow(row, rev, 'admissionDate', ['Admission Date', 'Date of Admission', 'Join Date'])),
      status: cellFromRow(row, rev, 'status', ['Status', 'Student Status']).toUpperCase() || 'ACTIVE',
      package: resolvedPackage,
      feeAmount: resolvedAmount,
      secondaryAutoId: generateSecondaryStudentId(name, finalClass, syncedRoll),
    });
  };

  const buildFees = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const studentName = cellFromRow(row, rev, 'studentName', ['Student Name', 'Name']);
    const studentId = cellFromRow(row, rev, 'studentId', ['Student Auto ID', 'Student ID', 'Auto ID']) || findStudentId(studentName, ctx.ref);
    if (!studentName && !studentId) throw new Error('Missing student');
    return cleanRecord({
      autoId: cellFromRow(row, rev, 'autoId', ['Auto ID', 'Receipt ID', 'Fee ID']) || ('FEE-' + String(ctx.seq).padStart(3, '0')),
      studentId,
      studentName,
      amount: toNum(cellFromRow(row, rev, 'amount', ['Amount', 'Fee Amount', 'Amount (Rs)']))
        || toNum(cellFromRow(row, rev, 'payableAmount', ['Payable Amount', 'Payable']))
        || toNum(cellFromRow(row, rev, 'paymentAmount', ['Payment Amount', 'Paid Amount', 'Paid'])),
      originalAmount: toNum(cellFromRow(row, rev, 'originalAmount', ['Original Amount', 'Package Amount'])) || undefined,
      discountType: (cellFromRow(row, rev, 'discountType', ['Discount Type']).toLowerCase() || undefined) as any,
      discountValue: toNum(cellFromRow(row, rev, 'discountValue', ['Discount Value', 'Discount (%)', 'Discount (Rs)'])) || undefined,
      discountAmount: toNum(cellFromRow(row, rev, 'discountAmount', ['Discount Amount'])) || undefined,
      payableAmount: toNum(cellFromRow(row, rev, 'payableAmount', ['Payable Amount', 'Payable'])) || undefined,
      paymentAmount: toNum(cellFromRow(row, rev, 'paymentAmount', ['Payment Amount', 'Paid Amount', 'Paid'])) || undefined,
      balanceAmount: toNum(cellFromRow(row, rev, 'balanceAmount', ['Balance Amount', 'Balance'])) || undefined,
      type: cellFromRow(row, rev, 'type', ['Fee Type', 'Type', 'Fee']) || 'Tuition Fee',
      dueDate: toISODate(cellFromRow(row, rev, 'dueDate', ['Due Date', 'Due'])),
      paidDate: toISODate(cellFromRow(row, rev, 'paidDate', ['Paid Date', 'Payment Date', 'Date Paid'])),
      status: cellFromRow(row, rev, 'status', ['Status', 'Payment Status']).toLowerCase() || 'pending',
      description: cellFromRow(row, rev, 'description', ['Description', 'Remarks', 'Notes']),
      secondaryAutoId: cellFromRow(row, rev, 'secondaryAutoId', ['Secondary ID', 'Secondary Auto ID']),
    });
  };

  const buildExpenses = (row: any, rev: Record<string, string>, ctx: BuildCtx) => cleanRecord({
    autoId: cellFromRow(row, rev, 'autoId', ['Auto ID', 'Expense ID']) || ('EXP-' + String(ctx.seq).padStart(3, '0')),
    category: cellFromRow(row, rev, 'category', ['Category', 'Expense Category']) || 'Other',
    amount: toNum(cellFromRow(row, rev, 'amount', ['Amount', 'Amount (Rs)', 'Cost', 'Expense'])),
    description: cellFromRow(row, rev, 'description', ['Description', 'Details', 'Expense', 'Remarks']),
    date: toISODate(cellFromRow(row, rev, 'date', ['Date', 'Expense Date', 'Payment Date'])),
    paidTo: cellFromRow(row, rev, 'paidTo', ['Paid To', 'Paid By', 'Vendor', 'Payee']),
    employeeId: cellFromRow(row, rev, 'employeeId', ['Employee ID', 'Employee']),
    status: cellFromRow(row, rev, 'status', ['Status', 'Payment Status']).toLowerCase() || 'pending',
    salaryMonth: cellFromRow(row, rev, 'salaryMonth', ['Salary Month', 'Month', 'YEAR-MONTH']),
  });

  const buildEmployees = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const name = cellFromRow(row, rev, 'name', ['Name', 'Employee Name', 'Staff Name']).toUpperCase();
    if (!name) throw new Error('Missing name');
    return cleanRecord({
      autoId: cellFromRow(row, rev, 'autoId', ['Auto ID', 'Employee ID']) || ('EMP-' + String(ctx.seq).padStart(3, '0')),
      name,
      role: cellFromRow(row, rev, 'role', ['Role', 'Designation', 'Position', 'Post']).toUpperCase() || 'TEACHER',
      phone: cellFromRow(row, rev, 'phone', ['Phone', 'Phone Number', 'Mobile', 'Contact']),
      email: cellFromRow(row, rev, 'email', ['Email', 'Email Address']),
      address: cellFromRow(row, rev, 'address', ['Address']),
      salary: toNum(cellFromRow(row, rev, 'salary', ['Salary', 'Monthly Salary', 'Base Salary', 'Wages'])),
      joinDate: toISODate(cellFromRow(row, rev, 'joinDate', ['Join Date', 'Date of Joining', 'Joining Date'])),
      status: cellFromRow(row, rev, 'status', ['Status']).toUpperCase() || 'ACTIVE',
      department: cellFromRow(row, rev, 'department', ['Department', 'Dept']).toUpperCase(),
      bankAccount: cellFromRow(row, rev, 'bankAccount', ['Bank Account', 'Bank A/C', 'Account No', 'Bank']),
      panTaxId: cellFromRow(row, rev, 'panTaxId', ['PAN', 'PAN/Tax ID', 'Tax ID', 'PAN Number']).toUpperCase(),
      clQuota: toNum(cellFromRow(row, rev, 'clQuota', ['CL Quota', 'Casual Leave', 'Annual Leave'])) || undefined,
      otherDeduction: toNum(cellFromRow(row, rev, 'otherDeduction', ['Other Deduction', 'Deduction'])) || undefined,
    });
  };

  const buildEquipments = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const name = cellFromRow(row, rev, 'name', ['Name', 'Equipment Name', 'Item Name', 'Item']);
    if (!name) throw new Error('Missing equipment name');
    const assignedType = normAssignedType(cellFromRow(row, rev, 'assignedToType', ['Assigned Type', 'Assigned To Type', 'Type']));
    let assignedToId = cellFromRow(row, rev, 'assignedToId', ['Assigned ID', 'Assigned To ID']);
    let assignedToName = cellFromRow(row, rev, 'assignedToName', ['Assigned To', 'Assigned Name', 'Location', 'Assignee']) || '—';
    if (!assignedToId && assignedToName && assignedToName !== '—') {
      if (assignedType === 'student') assignedToId = findStudentId(assignedToName, ctx.ref);
      else if (assignedType === 'teacher') assignedToId = findEmpId(assignedToName, ctx.ref);
    }
    return cleanRecord({
      autoId: cellFromRow(row, rev, 'autoId', ['Auto ID', 'Equipment ID']) || ('EQP-' + String(ctx.seq).padStart(3, '0')),
      name,
      category: cellFromRow(row, rev, 'category', ['Category', 'Type']) || 'Other',
      assignedToType: assignedType as any,
      assignedToId,
      assignedToName,
      quantity: toNum(cellFromRow(row, rev, 'quantity', ['Quantity', 'Qty', 'Count'])) || 1,
      condition: cellFromRow(row, rev, 'condition', ['Condition', 'State']) || 'Good',
      purchaseDate: toISODate(cellFromRow(row, rev, 'purchaseDate', ['Purchase Date', 'Date', 'Purchase'])),
      value: toNum(cellFromRow(row, rev, 'value', ['Value', 'Price', 'Cost', 'Amount'])),
      status: cellFromRow(row, rev, 'status', ['Status']) || 'Pending',
      notes: cellFromRow(row, rev, 'notes', ['Notes', 'Description']),
    });
  };

  const buildAttendance = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const personName = cellFromRow(row, rev, 'personName', ['Name', 'Employee Name', 'Student Name', 'Person Name']);
    const rawType = cellFromRow(row, rev, 'personType', ['Person Type', 'Type', 'Student/Employee']).toLowerCase();
    let personId = cellFromRow(row, rev, 'personId', ['Employee ID', 'Student ID', 'Person ID', 'Auto ID']);
    let personType = rawType === 'employee' ? 'employee' : 'student';
    if (!personId) {
      if (rawType === 'employee') {
        personId = findEmpId(personName, ctx.ref);
        personType = 'employee';
      } else {
        personId = findStudentId(personName, ctx.ref);
      }
      if (!personId && personName) {
        const emp = findEmpId(personName, ctx.ref);
        if (emp) { personId = emp; personType = 'employee'; }
      }
    }
    const date = toISODate(cellFromRow(row, rev, 'date', ['Date', 'Attendance Date', 'Day', 'Att Date']));
    if (!personId) throw new Error(`Could not resolve person: ${personName || '(blank)'}`);
    if (!date) throw new Error('Missing attendance date');
    return cleanRecord({
      personId,
      personName,
      personType: personType as any,
      date,
      status: cellFromRow(row, rev, 'status', ['Status', 'Attendance', 'Mark', 'Attendance Status']).toLowerCase() || 'present',
      class: cellFromRow(row, rev, 'class', ['Class']),
      role: cellFromRow(row, rev, 'role', ['Role', 'Designation']),
      clStatus: normClStatus(cellFromRow(row, rev, 'clStatus', ['CL Status', 'Leave Approved'])) as any,
    });
  };

  const buildHolidays = (row: any, rev: Record<string, string>) => {
    const date = toISODate(cellFromRow(row, rev, 'date', ['Date', 'Holiday Date', 'Day']));
    if (!date) throw new Error('Missing holiday date');
    return cleanRecord({
      date,
      name: cellFromRow(row, rev, 'name', ['Name', 'Holiday Name', 'Holiday', 'Reason']),
      type: cellFromRow(row, rev, 'type', ['Type', 'Holiday Type']).toLowerCase() || 'manual',
    });
  };

  const buildSubjects = (row: any, rev: Record<string, string>) => {
    const name = cellFromRow(row, rev, 'name', ['Name', 'Subject Name']);
    if (!name) throw new Error('Missing subject name');
    return cleanRecord({
      name,
      code: cellFromRow(row, rev, 'code', ['Code', 'Subject Code']),
      description: cellFromRow(row, rev, 'description', ['Description']),
    });
  };

  const buildTeacherSubjects = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const teacherName = cellFromRow(row, rev, 'teacherName', ['Teacher Name', 'Name', 'Teacher']);
    let teacherId = cellFromRow(row, rev, 'teacherId', ['Teacher ID', 'Teacher Auto ID']) || findEmpId(teacherName, ctx.ref);
    const className = cellFromRow(row, rev, 'class', ['Class']);
    if (!teacherId) throw new Error(`Could not resolve teacher: ${teacherName || '(blank)'}`);
    if (!className) throw new Error('Missing class');
    const subjectIds: string[] = [];
    const subjectNames = toList(cellFromRow(row, rev, 'subjectNames', ['Subject Names', 'Subjects']));
    for (const id of toList(cellFromRow(row, rev, 'subjectIds', ['Subject IDs', 'Subjects', 'Subject ID']))) {
      if (id && !subjectIds.includes(id)) subjectIds.push(id);
    }
    for (const n of subjectNames) {
      const id = findSubjectId(n, ctx.ref);
      if (id && !subjectIds.includes(id)) subjectIds.push(id);
    }
    if (subjectIds.length === 0) throw new Error('No subjects given for teacher');
    return { teacherId, teacherName, class: className, subjectIds, subjectNames };
  };

  const buildSubjectConfigs = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const className = cellFromRow(row, rev, 'class', ['Class']);
    if (!className) throw new Error('Missing class');
    const subjectName = cellFromRow(row, rev, 'subjectName', ['Subject Name', 'Subject']);
    let subjectId = cellFromRow(row, rev, 'subjectId', ['Subject ID', 'Subject Code']) || findSubjectId(subjectName, ctx.ref);
    if (!subjectId) throw new Error(`Could not resolve subject: ${subjectName || '(blank)'}`);
    return cleanRecord({
      class: className,
      subjectId,
      subjectName: subjectName || subjectNameOf(subjectId, ctx.ref),
      doubled: toBool(cellFromRow(row, rev, 'doubled', ['Doubled', 'Double Period'])),
      allowSameDay: toBool(cellFromRow(row, rev, 'allowSameDay', ['Allow Same Day', 'Same Day'])),
      noTeacher: toBool(cellFromRow(row, rev, 'noTeacher', ['No Teacher'])),
      periodsPerWeek: toNum(cellFromRow(row, rev, 'periodsPerWeek', ['Periods Per Week', 'Periods', 'Weekly Periods'])),
    });
  };

  const buildTimetable = (row: any, rev: Record<string, string>, ctx: BuildCtx) => {
    const className = cellFromRow(row, rev, 'class', ['Class']);
    const day = normDay(cellFromRow(row, rev, 'day', ['Day', 'Day 1', 'Weekday']));
    const period = toNum(cellFromRow(row, rev, 'period', ['Period', 'Period No', 'Slot']));
    if (!className) throw new Error('Missing class');
    if (!day) throw new Error('Missing day');
    if (!period) throw new Error('Missing period');
    const subjectName = cellFromRow(row, rev, 'subjectName', ['Subject Name', 'Subject']);
    let subjectId = cellFromRow(row, rev, 'subjectId', ['Subject ID', 'Subject Code']) || findSubjectId(subjectName, ctx.ref);
    if (!subjectId) throw new Error(`Could not resolve subject: ${subjectName || '(blank)'}`);
    const teacherName = cellFromRow(row, rev, 'teacherName', ['Teacher Name', 'Teacher']);
    let teacherId = cellFromRow(row, rev, 'teacherId', ['Teacher ID', 'Teacher Auto ID']) || findEmpId(teacherName, ctx.ref);
    const slot = DEFAULT_PERIODS[period - 1];
    return cleanRecord({
      class: className,
      day,
      period,
      subjectId,
      subjectName: subjectName || subjectNameOf(subjectId, ctx.ref),
      teacherId,
      teacherName,
      startTime: cellFromRow(row, rev, 'startTime', ['Start Time', 'Start']) || slot?.startTime || '',
      endTime: cellFromRow(row, rev, 'endTime', ['End Time', 'End']) || slot?.endTime || '',
    });
  };

  const buildCausalLeaves = (row: any, rev: Record<string, string>) => {
    const employeeId = cellFromRow(row, rev, 'employeeId', ['Employee ID', 'Employee Auto ID']);
    const date = toISODate(cellFromRow(row, rev, 'date', ['Date', 'Leave Date']));
    if (!employeeId) throw new Error('Missing employee ID');
    if (!date) throw new Error('Missing leave date');
    return { employeeId, date, reason: cellFromRow(row, rev, 'reason', ['Reason', 'Description']) };
  };

  const BUILDERS: Record<SheetType, (row: any, rev: Record<string, string>, ctx: BuildCtx) => any> = {
    students: buildStudents,
    fees: buildFees,
    expenses: buildExpenses,
    employees: buildEmployees,
    equipments: buildEquipments,
    attendance: buildAttendance,
    holidays: buildHolidays,
    subjects: buildSubjects,
    teacher_subjects: buildTeacherSubjects,
    subject_configs: buildSubjectConfigs,
    timetable: buildTimetable,
    causal_leaves: buildCausalLeaves,
  };

  const persistRecord = async (t: SheetType, r: any) => {
    switch (t) {
      case 'students': return addStudent(r);
      case 'fees': return addFee(r);
      case 'expenses': return addExpense(r);
      case 'employees': return addEmployee(r);
      case 'equipments': return addEquipment(r);
      case 'attendance': return saveAttendance(r);
      case 'holidays': return addHoliday(r);
      case 'subjects': return addSubject(r);
      case 'teacher_subjects': return saveTeacherSubjects(r.teacherId, r.teacherName, r.class, r.subjectIds, r.subjectNames);
      case 'subject_configs': return saveSubjectConfig(r);
      case 'timetable': return saveTimetableEntries([r]);
      case 'causal_leaves': return addCausalLeave(r.employeeId, r.date, r.reason);
    }
  };

  const runImport = async () => {
    if (!sheet || !type) return;
    const rev: Record<string, string> = {};
    for (const h of sheet.headers) {
      const f = columnMap[h];
      if (f) rev[f] = h;
    }
    const mapped = Object.keys(rev).length;
    if (mapped === 0) { showNotification('Map at least one column before importing', 'error'); return; }

    const upsertNote = (type === 'attendance' || type === 'holidays' || type === 'timetable')
      ? ' Rows with the same key as existing records will OVERWRITE them.'
      : '';
    if (!confirm(`Import ${sheet.rows.length} row(s) into "${SCHEMA_BY_TYPE[type].label}"?${upsertNote}`)) return;

    setImporting(true);
    setImportProgress({ active: true, current: 0, total: sheet.rows.length, status: `Importing ${SCHEMA_BY_TYPE[type].label}...`, success: 0, failed: 0 });

    let success = 0;
    let failed = 0;
    const errors: string[] = [];
    const ref = await loadRef();
    if (ref.students.length === 0 && ref.employees.length === 0 && !['students', 'employees'].includes(type)) {
      showNotification('Warning: reference data could not be loaded — name lookups may produce blank IDs. Is PocketBase running?', 'error');
    }
    const baseSeq = await getNextSequentialId(type);
    const classRollCounts: Record<string, number> = {};
    ref.students.forEach((s: any) => { const c = s.class || ''; classRollCounts[c] = (classRollCounts[c] || 0) + 1; });
    const ctx: BuildCtx = { seq: baseSeq, ref, packages, classRollCounts };

    for (let i = 0; i < sheet.rows.length; i++) {
      ctx.seq = baseSeq + i;
      try {
        const record = await BUILDERS[type](sheet.rows[i], rev, ctx);
        await persistRecord(type, record);
        success++;
      } catch (err: any) {
        failed++;
        errors.push(`Row ${i + 1}: ${getErr(err)}`);
      }
      setImportProgress(prev => ({ ...prev, current: i + 1, success, failed, status: `Adding row ${i + 1}/${sheet.rows.length}...` }));
      await sleep(15);
    }

    setImportProgress(prev => ({ ...prev, active: false, status: 'Complete!' }));
    setImporting(false);
    await loadData();
    if (failed === 0) {
      showNotification(`Successfully imported ${success} records`, 'success');
    } else {
      showNotification(`Imported ${success}/${sheet.rows.length}. ${failed} failed. First issues: ${errors.slice(0, 3).join(' | ')}${errors.length > 3 ? ` (+${errors.length - 3} more)` : ''}`, 'error');
      console.log('Import errors:', errors);
    }
    setTimeout(() => setImportProgress({ active: false, current: 0, total: 0, status: '', success: 0, failed: 0 }), 2500);
  };

  const mappedCount = sheet ? sheet.headers.filter(h => columnMap[h]).length : 0;

  return (
    <div className="space-y-6">
      {isReadOnly && (
        <div className="flex items-center gap-3 bg-amber-950/40 border border-amber-500/40 rounded-2xl px-5 py-4 text-amber-300 text-sm">
          <FiAlertCircle size={18} /> Read-only mode — imports are disabled.
        </div>
      )}

      {/* Step 1: file */}
      <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
        <h3 className="font-bold text-lg mb-1 flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 text-xs flex items-center justify-center font-bold">1</span>Upload Spreadsheet</h3>
        <p className="text-gray-400 text-sm mb-4">Upload an Excel (.xlsx / .xls) or CSV file. Every non-empty sheet is parsed and detected automatically.</p>
        <label
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex items-center justify-center gap-3 border-2 border-dashed rounded-xl p-8 cursor-pointer transition-all bg-gray-900/40 ${dragging ? 'border-cyan-500 bg-cyan-500/10' : 'border-gray-700 hover:border-cyan-500/60'}`}
        >
          <FiUpload size={22} className="text-cyan-400" />
          <div>
            <div className="font-semibold">{fileName || 'Choose a file or drag & drop it here'}</div>
            <div className="text-xs text-gray-500">Maximum one file at a time</div>
          </div>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" aria-label="Upload spreadsheet" />
        </label>
        {sheets.length > 1 && (
          <div className="mt-4">
            <label className="text-xs text-cyan-400">Sheet</label>
            <select value={sheetIdx} onChange={e => handleSheetChange(parseInt(e.target.value, 10))} className="w-full mt-1 p-3 bg-gray-800 rounded-lg border border-gray-700 text-white">
              {sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.headers.length} cols, {s.rows.length} rows)</option>)}
            </select>
          </div>
        )}
      </div>

      {sheet && (
        <>
          {/* Step 2: detect */}
          <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
            <h3 className="font-bold text-lg mb-1 flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 text-xs flex items-center justify-center font-bold">2</span>Detect Sheet Type</h3>
            <p className="text-gray-400 text-sm mb-4">The sheet type decides which record the data is imported into.</p>
            <div className="flex flex-wrap items-center gap-3">
              <select value={type || ''} onChange={e => handleTypeChange(e.target.value as SheetType)} className="p-3 bg-gray-800 rounded-lg border border-gray-700 text-white min-w-56">
                <option value="">— Select type —</option>
                {SHEET_SCHEMAS.map(s => <option key={s.type} value={s.type}>{s.label}</option>)}
              </select>
              {type && (
                <span className="flex items-center gap-1 text-xs px-3 py-2 bg-emerald-500/10 border border-emerald-500/40 rounded-lg text-emerald-400">
                  <FiCheck size={13} /> {SCHEMA_BY_TYPE[type].label}
                </span>
              )}
              <button onClick={runAI} disabled={aiBusy || isReadOnly} className="flex items-center gap-2 px-4 py-3 bg-[#2A2A2A] border border-gray-700 hover:border-purple-500/60 rounded-xl text-sm disabled:opacity-50 transition-all">
                <FiCpu size={16} className={aiBusy ? 'animate-spin text-purple-400' : 'text-purple-400'} /> {aiBusy ? 'Detecting…' : 'Auto-map with AI'}
              </button>
              {aiUsed && <span className="text-xs text-purple-400">AI-assisted mapping applied</span>}
            </div>
          </div>

          {/* Step 3: mapping */}
          <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="font-bold text-lg flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 text-xs flex items-center justify-center font-bold">3</span>Map Columns</h3>
              <div className="flex gap-2">
                <button onClick={() => sheet && setColumnMap(autoMapColumns(sheet.headers, type))} className="flex items-center gap-1.5 px-3 py-2 text-xs bg-[#2A2A2A] border border-gray-700 hover:border-cyan-500/50 rounded-lg transition-all"><FiRefreshCw size={13} /> Auto-map</button>
                <button onClick={() => setColumnMap({})} className="flex items-center gap-1.5 px-3 py-2 text-xs bg-[#2A2A2A] border border-gray-700 hover:border-red-500/50 rounded-lg transition-all"><FiX size={13} /> Clear</button>
              </div>
            </div>
            {!type || !schema ? (
              <p className="text-gray-400 text-sm">Select a sheet type first to see its fields.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-400 border-b border-gray-800">
                      <th className="py-2 pr-4">Column (from file)</th>
                      <th className="py-2 pr-4">Maps to</th>
                      <th className="py-2">Sample value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.headers.map(h => (
                      <tr key={h} className="border-b border-gray-800/60">
                        <td className="py-2 pr-4">
                          <span className="px-2 py-1 bg-gray-800 rounded-md font-mono text-xs">{h}</span>
                        </td>
                        <td className="py-2 pr-4">
                          <select value={columnMap[h] || ''} onChange={e => setColumnMap(prev => ({ ...prev, [h]: e.target.value }))} className="p-2 bg-gray-800 rounded-lg border border-gray-700 text-white text-xs min-w-52">
                            <option value="">— skip —</option>
                            {schema.fields.map(f => <option key={f.field} value={f.field}>{f.field}{f.aliases[0] ? ` (${f.aliases[0]})` : ''}</option>)}
                          </select>
                        </td>
                        <td className="py-2 text-gray-400 max-w-64 truncate" title={String(sheet.rows[0]?.[h] ?? '')}>{String(sheet.rows[0]?.[h] ?? '').slice(0, 40) || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Step 4: preview + import */}
          <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
            <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 text-xs flex items-center justify-center font-bold">4</span>Import</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5 text-sm">
              <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-4"><div className="text-2xl font-bold text-cyan-400">{sheet.rows.length}</div><div className="text-gray-400 text-xs">Rows ready</div></div>
              <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-4"><div className="text-2xl font-bold text-emerald-400">{mappedCount}</div><div className="text-gray-400 text-xs">Columns mapped</div></div>
              <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-4"><div className="text-2xl font-bold text-gray-300">{type ? SCHEMA_BY_TYPE[type].label : '—'}</div><div className="text-gray-400 text-xs">Target</div></div>
            </div>
            {sheet.rows.slice(0, 3).length > 0 && (
              <div className="overflow-x-auto mb-5">
                <div className="text-xs text-gray-500 mb-2">Preview (first {Math.min(3, sheet.rows.length)} rows)</div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-gray-400 border-b border-gray-800">
                      {sheet.headers.map(h => <th key={h} className="py-2 pr-4 font-mono">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.slice(0, 3).map((r, i) => (
                      <tr key={i} className="border-b border-gray-800/60">
                        {sheet.headers.map(h => <td key={h} className="py-2 pr-4 text-gray-300 max-w-40 truncate" title={String(r[h] ?? '')}>{String(r[h] ?? '').slice(0, 30) || '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <button onClick={runImport} disabled={importing || isReadOnly || !type || mappedCount === 0} className="flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 text-white px-6 py-3 rounded-xl font-semibold shadow-lg shadow-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
                <FiCheck size={18} /> {importing ? 'Importing…' : `Import ${sheet.rows.length} rows`}
              </button>
              <button onClick={downloadSample} disabled={!type} title={type ? 'Download a sample template' : 'Select a sheet type first'} className="flex items-center gap-2 px-5 py-3 bg-[#2A2A2A] border border-gray-700 hover:border-cyan-500/50 rounded-xl text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <FiDownload size={16} /> Download {type ? SCHEMA_BY_TYPE[type].label : ''} sample
              </button>
              <button onClick={() => { if (importing) return; setSheets([]); setType(null); setColumnMap({}); setFileName(''); setAiUsed(false); }} disabled={importing} title={importing ? 'Cannot clear while importing' : 'Clear the loaded file'} className="flex items-center gap-2 px-5 py-3 bg-[#2A2A2A] border border-gray-700 hover:border-red-500/50 rounded-xl text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <FiX size={16} /> Clear file
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ImportSection;
