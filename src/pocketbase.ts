import PocketBase from 'pocketbase';

// Initialize PocketBase client
const pb = new PocketBase('http://127.0.0.1:8090');

// Auto-enable auto-cancellation for requests
pb.autoCancellation(false);

// Generate Auto ID (prefix + timestamp + random for guaranteed uniqueness)
let _autoIdSeq = 0;
export const generateAutoId = (prefix: string = 'A'): string => {
  _autoIdSeq = (_autoIdSeq + 1) % 10000;
  const ts = Date.now().toString(36).slice(-4);
  const seq = String(_autoIdSeq).padStart(4, '0');
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `${prefix}${ts}${seq}${rand}`;
};

// Format student auto ID: STU-001, STU-002, etc.
export const formatStudentAutoId = (num: number): string => `STU-${String(num).padStart(3, '0')}`;

// Generate secondary auto ID for students (stable reference)
export const generateSecondaryStudentId = (
  name?: string,
  studentClass?: string,
  roll?: string
): string => {
  const n = (name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'STU';
  const c = (studentClass || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const r = (roll || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return `S2-${n}-${c || 'NA'}-${r || 'NA'}`;
};

// ===== Collection Names =====
const COLLECTIONS = {
  students: 'students',
  fees: 'fees',
  expenses: 'expenses',
  employees: 'employees',
  attendance: 'attendance',
  holidays: 'holidays',
  subjects: 'subjects',
  teacherSubjects: 'teacher_subjects',
  subjectConfigs: 'subject_configs',
  timetable: 'timetable',
  equipments: 'equipments',
  causalLeaves: 'causal_leaves',
  salarySlipAudits: 'salary_slip_audits',
  schoolSettings: 'school_settings',
} as const;

// ===== Generic Helpers =====
const getFullList = async <T>(collection: string, options?: { sort?: string; filter?: string }): Promise<T[]> => {
  try {
    const queryParams: any = {};
    if (options?.sort) queryParams.sort = options.sort;
    if (options?.filter) queryParams.filter = options.filter;
    return await pb.collection(collection).getFullList<T>(queryParams);
  } catch (error) {
    // Fallback: If sorting or filtering failed (e.g. field not indexed/defined in schema), retry plain getFullList
    if (options?.sort || options?.filter) {
      try {
        return await pb.collection(collection).getFullList<T>();
      } catch (retryError) {
        console.warn(`Failed to fetch ${collection} even without query options:`, retryError);
      }
    }
    console.warn(`Failed to fetch ${collection}, returning empty array:`, error);
    return [];
  }
};

const cleanData = (obj: any): any => {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(cleanData);
  if (typeof obj === 'object' && !(obj instanceof File) && !(obj instanceof Blob)) {
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) {
        cleaned[key] = cleanData(obj[key]);
      }
    }
    return cleaned;
  }
  return obj;
};

const getOne = async <T>(collection: string, id: string): Promise<T> => {
  return await pb.collection(collection).getOne<T>(id);
};

const create = async <T>(collection: string, data: Partial<T>): Promise<T> => {
  return await pb.collection(collection).create<T>(cleanData(data));
};

const update = async <T>(collection: string, id: string, data: Partial<T>): Promise<T> => {
  return await pb.collection(collection).update<T>(id, cleanData(data));
};

const remove = async (collection: string, id: string): Promise<boolean> => {
  await pb.collection(collection).delete(id);
  return true;
};

// ===== Student Functions =====
export const addStudent = async (student: any) => create(COLLECTIONS.students, student);
export const getStudents = async () => getFullList(COLLECTIONS.students);
export const updateStudent = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.students, id, data); };
export const deleteStudent = async (id: string): Promise<void> => { await remove(COLLECTIONS.students, id); };

// ===== Fee Functions =====
export const addFee = async (fee: any) => create(COLLECTIONS.fees, fee);
export const getFees = async () => getFullList(COLLECTIONS.fees);
export const updateFee = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.fees, id, data); };
export const deleteFee = async (id: string): Promise<void> => { await remove(COLLECTIONS.fees, id); };

// ===== Expense Functions =====
export const addExpense = async (expense: any) => create(COLLECTIONS.expenses, expense);
export const getExpenses = async () => getFullList(COLLECTIONS.expenses);
export const updateExpense = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.expenses, id, data); };
export const deleteExpense = async (id: string): Promise<void> => { await remove(COLLECTIONS.expenses, id); };

// ===== Employee Functions =====
export const addEmployee = async (employee: any) => create(COLLECTIONS.employees, employee);
export const getEmployees = async () => getFullList(COLLECTIONS.employees);
export const updateEmployee = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.employees, id, data); };
export const deleteEmployee = async (id: string): Promise<void> => { await remove(COLLECTIONS.employees, id); };

// ===== Causal Leaves =====
export const addCausalLeave = async (employeeId: string, date: string, reason: string) =>
  create(COLLECTIONS.causalLeaves, { employeeId, date, reason });

export const getCausalLeaves = async (employeeId: string) =>
  getFullList(COLLECTIONS.causalLeaves, { filter: `employeeId = "${employeeId}"`, sort: '-date' });

export const getAllCausalLeaves = async () => getFullList(COLLECTIONS.causalLeaves);

export const deleteCausalLeave = async (id: string) => remove(COLLECTIONS.causalLeaves, id);

// ===== Salary Slip Audit =====
export const logSalarySlipAudit = async (employeeId: string): Promise<void> => {
  // In PocketBase, we can use the auth store if needed
  const auth = pb.authStore;
  const generatedBy = auth.model?.id || 'system';
  await create(COLLECTIONS.salarySlipAudits, { employeeId, generatedBy, timestamp: new Date().toISOString() });
};

// ===== Attendance Functions =====
// PocketBase uses a single collection with deterministic ID: personId_date
const makeAttKey = (personId: string, date: string) => `${personId}_${date}`.replace(/[.#$\[\]\/]/g, '-');

export const saveAttendance = async (record: any) => {
  const key = makeAttKey(record.personId, record.date);
  const existing = await pb.collection(COLLECTIONS.attendance).getFullList({
    filter: `id = "${key}"`,
  });
  if (existing.length > 0) {
    // Update existing record
    return await update(COLLECTIONS.attendance, key, { ...record, createdAt: Date.now() });
  }
  // Create new (deterministic id: personId_date)
  return await create(COLLECTIONS.attendance, { ...record, id: key, createdAt: Date.now() });
};

export const saveBatchAttendance = async (records: any[]) => {
  const results: any[] = [];
  let failed = 0;
  let lastError = '';

  for (const record of records) {
    try {
      const key = makeAttKey(record.personId, record.date);
      try {
        await pb.collection(COLLECTIONS.attendance).getOne(key);
        await update(COLLECTIONS.attendance, key, { ...record, createdAt: Date.now() });
      } catch {
        await create(COLLECTIONS.attendance, { ...record, id: key, createdAt: Date.now() });
      }
      results.push({ id: key, ...record });
    } catch (err) {
      failed++;
      lastError = (err as any)?.message || 'Unknown error';
    }
  }

  return { results, failed, total: records.length, error: lastError };
};

export const getAttendance = async () => getFullList(COLLECTIONS.attendance);

export const deleteAttendance = async (personId: string, date: string) => {
  const key = makeAttKey(personId, date);
  await remove(COLLECTIONS.attendance, key);
};

// ===== Holiday Functions =====
export const addHoliday = async (holiday: any) => {
  const key = holiday.date.replace(/-/g, '');
  return create(COLLECTIONS.holidays, { ...holiday, id: key, createdAt: Date.now() });
};

export const getHolidays = async () => getFullList(COLLECTIONS.holidays);

export const deleteHoliday = async (id: string) => remove(COLLECTIONS.holidays, id);

// ===== Schedule / Timetable Functions =====
// Subjects
export const addSubject = async (subject: any) => create(COLLECTIONS.subjects, subject);
export const getSubjects = async () => getFullList(COLLECTIONS.subjects);
export const updateSubject = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.subjects, id, data); };
export const deleteSubject = async (id: string): Promise<void> => { await remove(COLLECTIONS.subjects, id); };

// Teacher Subject Assignments
export const saveTeacherSubjects = async (
  teacherId: string,
  teacherName: string,
  className: string,
  subjectIds: string[],
  subjectNames: string[]
) => {
  const filter = `teacherId = "${teacherId}" && class = "${className}"`;
  const existing = await pb.collection(COLLECTIONS.teacherSubjects).getFirstListItem(filter).catch(() => null);
  
  const data = { teacherId, teacherName, class: className, subjectIds, subjectNames, updatedAt: new Date().toISOString() };
  
  if (existing) {
    return await update(COLLECTIONS.teacherSubjects, existing.id, data);
  } else {
    return await create(COLLECTIONS.teacherSubjects, { ...data, createdAt: new Date().toISOString() });
  }
};

export const getTeacherSubjects = async () => getFullList(COLLECTIONS.teacherSubjects);
export const deleteTeacherSubject = async (id: string): Promise<void> => { await remove(COLLECTIONS.teacherSubjects, id); };

// Subject Configs
export const saveSubjectConfig = async (config: any) => {
  const filter = `class = "${config.class}" && subjectId = "${config.subjectId}"`;
  const existing = await pb.collection(COLLECTIONS.subjectConfigs).getFirstListItem(filter).catch(() => null);
  
  const data = {
    class: config.class,
    subjectId: config.subjectId,
    subjectName: config.subjectName,
    doubled: config.doubled ?? false,
    allowSameDay: config.allowSameDay ?? false,
    noTeacher: config.noTeacher ?? false,
    periodsPerWeek: config.periodsPerWeek ?? 0,
    updatedAt: new Date().toISOString(),
  };
  
  if (existing) {
    return await update(COLLECTIONS.subjectConfigs, existing.id, data);
  } else {
    return await create(COLLECTIONS.subjectConfigs, { ...data, createdAt: new Date().toISOString() });
  }
};

export const getSubjectConfigs = async () => getFullList(COLLECTIONS.subjectConfigs);
export const deleteSubjectConfig = async (id: string): Promise<void> => { await remove(COLLECTIONS.subjectConfigs, id); };

// Timetable Entries
export const saveTimetableEntries = async (entries: any[]) => {
  const results = [];
  for (const entry of entries) {
    const filter = `class = "${entry.class}" && day = "${entry.day}" && period = ${entry.period}`;
    const existing = await pb.collection(COLLECTIONS.timetable).getFirstListItem(filter).catch(() => null);
    
    const data = { ...entry, updatedAt: new Date().toISOString() };
    
    if (existing) {
      results.push(await update(COLLECTIONS.timetable, existing.id, data));
    } else {
      results.push(await create(COLLECTIONS.timetable, { ...data, createdAt: new Date().toISOString() }));
    }
  }
  return results;
};

export const getTimetableEntries = async () => getFullList(COLLECTIONS.timetable);

export const deleteTimetableForClass = async (className: string): Promise<void> => {
  const records = await pb.collection(COLLECTIONS.timetable).getFullList({ filter: `class = "${className}"` });
  await Promise.all(records.map(r => remove(COLLECTIONS.timetable, r.id)));
};

export const deleteTimetableEntry = async (id: string): Promise<void> => { await remove(COLLECTIONS.timetable, id); };

// ===== Sequential ID Generator =====
export const getNextSequentialId = async (collectionName: string): Promise<number> => {
  const records = await getFullList<any>(collectionName);
  const maxNum = records.reduce<number>((max: number, doc: any) => {
    const id = String(doc.autoId || '');
    const match = id.match(/(\d+)$/);
    const num = match ? parseInt(match[1], 10) : 0;
    return num > max ? num : max;
  }, 0);
  return maxNum + 1;
};

// ===== Date-Range Query Functions (for Reports) =====
export const getFeesByDateRange = async (startDate: string, endDate: string): Promise<any[]> => {
  // PocketBase supports OR filters with || operator
  const filter = `(paidDate >= "${startDate}" && paidDate <= "${endDate}") || (dueDate >= "${startDate}" && dueDate <= "${endDate}")`;
  return getFullList(COLLECTIONS.fees, { filter });
};

export const getExpensesByDateRange = async (startDate: string, endDate: string): Promise<any[]> => {
  const filter = `date >= "${startDate}" && date <= "${endDate}"`;
  return getFullList(COLLECTIONS.expenses, { filter });
};

export const getFeesByMonth = async (year: number, month: number): Promise<any[]> => {
  const mm = String(month + 1).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  return getFeesByDateRange(start, end);
};

export const getExpensesByMonth = async (year: number, month: number): Promise<any[]> => {
  const mm = String(month + 1).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  return getExpensesByDateRange(start, end);
};

// ===== Equipment Functions =====
export const addEquipment = async (equipment: any) => create(COLLECTIONS.equipments, equipment);
export const getEquipments = async () => getFullList(COLLECTIONS.equipments);
export const updateEquipment = async (id: string, data: any): Promise<void> => { await update(COLLECTIONS.equipments, id, data); };
export const deleteEquipment = async (id: string): Promise<void> => { await remove(COLLECTIONS.equipments, id); };

// ===== Update Student AutoId References =====
export const updateStudentAutoIdReferences = async (oldAutoId: string, newAutoId: string) => {
  if (!oldAutoId || !newAutoId || oldAutoId === newAutoId) return;

  // Fees
  const fees = await pb.collection(COLLECTIONS.fees).getFullList({ filter: `studentId = "${oldAutoId}"` });
  await Promise.all(fees.map(f => update(COLLECTIONS.fees, f.id, { studentId: newAutoId })));

  // Attendance
  const attendance = await pb.collection(COLLECTIONS.attendance).getFullList({ filter: `personId = "${oldAutoId}"` });
  await Promise.all(attendance.map(a => update(COLLECTIONS.attendance, a.id, { personId: newAutoId })));

  // Equipments
  const equipments = await pb.collection(COLLECTIONS.equipments).getFullList({ filter: `assignedToId = "${oldAutoId}"` });
  await Promise.all(equipments.map(e => update(COLLECTIONS.equipments, e.id, { assignedToId: newAutoId })));
};

// ===== School Settings Functions =====
export const getSchoolSettings = async () => {
  try {
    return await pb.collection(COLLECTIONS.schoolSettings).getOne('settings');
  } catch {
    // Return defaults if not found
    return null;
  }
};

export const saveSchoolSettings = async (settings: any) => {
  try {
    const existing = await pb.collection(COLLECTIONS.schoolSettings).getOne('settings');
    return await update(COLLECTIONS.schoolSettings, 'settings', settings);
  } catch {
    return await create(COLLECTIONS.schoolSettings, { ...settings, id: 'settings' });
  }
};

// ===== Image Upload (using PocketBase file upload) =====
export const uploadImage = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append('bill', file);
  
  // Create a temporary record to upload the file
  // We'll use a dedicated 'bill_images' collection or upload directly to a record
  // For simplicity, we'll use the fees collection as a placeholder
  // In production, create a dedicated collection for file uploads
  
  // Alternative: Convert to base64 and store as string (for offline use)
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
};

export default pb;