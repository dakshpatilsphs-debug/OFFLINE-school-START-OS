// PocketBase-optimized TypeScript interfaces
// These extend PocketBase's base record type with our custom fields

export interface PocketBaseRecord {
  id: string;
  created: string;
  updated: string;
  collectionId: string;
  collectionName: string;
}

export interface Student extends PocketBaseRecord {
  autoId: string;
  name: string;
  rollNumber: string;
  class: string;
  parentName: string;
  parentPhone: string;
  email: string;
  address: string;
  dateOfBirth: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  admissionDate: string;
  status: 'ACTIVE' | 'INACTIVE';
  package: string;
  feeAmount: number;
  submittedDocuments: string[];
  packageAmount?: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  discountAmount?: number;
  sortOrder?: number;
  secondaryAutoId?: string;
  inactiveDate?: string;
  deactivationReason?: string;
  refundAmount?: number;
  refundDescription?: string;
  refundDate?: string;
}

export interface Fee extends PocketBaseRecord {
  autoId: string;
  studentId: string;
  studentName: string;
  originalAmount: number;
  applyDiscount: boolean;
  discountType: 'amount' | 'percent';
  discountValue: number;
  discountAmount: number;
  payableAmount: number;
  paymentAmount: number;
  balanceAmount: number;
  amount: number;
  type: string;
  dueDate: string;
  paidDate: string;
  status: 'paid' | 'pending' | 'overdue';
  description: string;
  billUrl?: string;
  secondaryAutoId?: string;
}

export interface Expense extends PocketBaseRecord {
  autoId: string;
  category: string;
  amount: number;
  description: string;
  date: string;
  paidTo: string;
  employeeId?: string;
  status: 'paid' | 'pending';
  billUrl?: string;
  salaryMonth?: string;
}

export interface Employee extends PocketBaseRecord {
  autoId: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  address: string;
  salary: number;
  joinDate: string;
  status: 'ACTIVE' | 'INACTIVE';
  department?: string;
  bankAccount?: string;
  panTaxId?: string;
  oldSalary?: number;
  monthSalary?: Record<string, number>;
  salaryAutoRefresh?: boolean;
  salaryRefreshDay?: number;
  inactiveDate?: string;
  clQuota?: number;
  clAllowance?: number;
  otherDeduction?: number;
  monthDeduction?: Record<string, number>;
  hidden?: boolean;
}

export interface Attendance extends PocketBaseRecord {
  personId: string;
  personName: string;
  personType: 'student' | 'employee';
  date: string;
  status: 'present' | 'late' | 'absent' | 'holiday';
  class?: string;
  role?: string;
  clStatus?: 'approved' | 'disapproved';
}

export interface Holiday extends PocketBaseRecord {
  date: string;
  name: string;
  type: 'manual' | 'sunday';
}

export interface Subject extends PocketBaseRecord {
  name: string;
  code: string;
  description: string;
}

export interface TeacherSubject extends PocketBaseRecord {
  teacherId: string;
  teacherName: string;
  class: string;
  subjectIds: string[];
  subjectNames: string[];
}

export interface SubjectConfig extends PocketBaseRecord {
  class: string;
  subjectId: string;
  subjectName: string;
  doubled: boolean;
  allowSameDay: boolean;
  noTeacher: boolean;
  periodsPerWeek: number;
}

export interface TimetableEntry extends PocketBaseRecord {
  class: string;
  day: string;
  period: number;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  startTime: string;
  endTime: string;
}

export interface Equipment extends PocketBaseRecord {
  autoId: string;
  name: string;
  category: string;
  assignedToType: 'student' | 'teacher' | 'event' | 'school' | 'other';
  assignedToId?: string;
  assignedToName: string;
  quantity: number;
  condition: 'New' | 'Good' | 'Repair Needed' | 'Damaged' | 'Lost';
  purchaseDate: string;
  value: number;
  status: 'Pending' | 'Available' | 'Assigned' | 'In Repair' | 'Retired';
  notes: string;
}

export interface CausalLeave extends PocketBaseRecord {
  employeeId: string;
  date: string;
  reason: string;
}

export interface SalarySlipAudit extends PocketBaseRecord {
  employeeId: string;
  generatedBy: string;
  timestamp: string;
}

export interface SchoolSettings extends PocketBaseRecord {
  id: 'settings';
  schoolName: string;
  schoolLogo: string;
  primaryColor: string;
  secondaryColor: string;
  address: string;
  phone: string;
  email: string;
  pdfSettings: Record<string, any>;
  offerLetterSettings: Record<string, any>;
  clQuota: number;
  classes: string[];
  packages: { name: string; amount: number }[];
  documentOptions: string[];
}

// Query result types
export interface PaginatedResult {
  page: number;
  perPage: number;
  totalPages: number;
  totalItems: number;
  items: any[];
}

// Form data types (for create/update operations)
export type StudentFormData = Omit<Student, keyof PocketBaseRecord>;
export type FeeFormData = Omit<Fee, keyof PocketBaseRecord>;
export type ExpenseFormData = Omit<Expense, keyof PocketBaseRecord>;
export type EmployeeFormData = Omit<Employee, keyof PocketBaseRecord>;
export type AttendanceFormData = Omit<Attendance, keyof PocketBaseRecord>;
export type HolidayFormData = Omit<Holiday, keyof PocketBaseRecord>;
export type SubjectFormData = Omit<Subject, keyof PocketBaseRecord>;
export type TeacherSubjectFormData = Omit<TeacherSubject, keyof PocketBaseRecord>;
export type SubjectConfigFormData = Omit<SubjectConfig, keyof PocketBaseRecord>;
export type TimetableFormData = Omit<TimetableEntry, keyof PocketBaseRecord>;
export type EquipmentFormData = Omit<Equipment, keyof PocketBaseRecord>;
export type CausalLeaveFormData = Omit<CausalLeave, keyof PocketBaseRecord>;