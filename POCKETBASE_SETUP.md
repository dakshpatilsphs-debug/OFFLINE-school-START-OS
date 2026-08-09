# PocketBase Setup Guide for School Management System

## 1. Start PocketBase
```bash
# Download PocketBase from https://pocketbase.io/downloads/
# Extract and run:
./pocketbase serve --http="127.0.0.1:8090"
```

## 2. Access Admin UI
Open http://127.0.0.1:8090/_/ in your browser and create an admin account.

## 3. Create Collections

### Collection: `students`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| autoId | Text | Yes | Unique, Pattern: `^STU-\d{3}$` |
| name | Text | Yes | Max: 100 |
| rollNumber | Text | Yes | |
| class | Text | Yes | |
| parentName | Text | Yes | |
| parentPhone | Text | Yes | |
| email | Email | No | |
| address | Text | No | Max: 500 |
| dateOfBirth | Date | No | |
| gender | Select | Yes | Options: MALE, FEMALE, OTHER |
| admissionDate | Date | Yes | |
| status | Select | Yes | Options: ACTIVE, INACTIVE |
| package | Text | Yes | |
| feeAmount | Number | Yes | Min: 0 |
| submittedDocuments | JSON | No | Array of strings |
| packageAmount | Number | No | Min: 0 |
| discountType | Select | No | Options: amount, percent |
| discountValue | Number | No | Min: 0 |
| discountAmount | Number | No | Min: 0 |
| sortOrder | Number | No | Default: 999999 |
| secondaryAutoId | Text | No | Unique |
| inactiveDate | Date | No | |
| deactivationReason | Text | No | |
| refundAmount | Number | No | Min: 0 |
| refundDescription | Text | No | |
| refundDate | Date | No | |

**Indexes**:
- `autoId` (unique)
- `secondaryAutoId` (unique)
- `class`
- `status`

---

### Collection: `fees`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| autoId | Text | Yes | Unique, Pattern: `^FEE-\d{3}$` |
| studentId | Text | Yes | |
| studentName | Text | Yes | |
| originalAmount | Number | Yes | Min: 0 |
| applyDiscount | Bool | No | Default: false |
| discountType | Select | No | Options: amount, percent |
| discountValue | Number | No | Min: 0 |
| discountAmount | Number | No | Min: 0 |
| payableAmount | Number | No | Min: 0 |
| paymentAmount | Number | No | Min: 0 |
| balanceAmount | Number | No | Min: 0 |
| amount | Number | Yes | Min: 0 |
| type | Text | Yes | |
| dueDate | Date | No | |
| paidDate | Date | No | |
| status | Select | Yes | Options: paid, pending, overdue |
| description | Text | No | |
| billUrl | Text | No | URL |
| secondaryAutoId | Text | No | |

**Indexes**:
- `autoId` (unique)
- `studentId`
- `paidDate`
- `dueDate`
- `status`

---

### Collection: `expenses`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| autoId | Text | Yes | Unique, Pattern: `^EXP-\d{3}$` |
| category | Text | Yes | |
| amount | Number | Yes | Min: 0 |
| description | Text | No | |
| date | Date | Yes | |
| paidTo | Text | Yes | |
| employeeId | Text | No | |
| status | Select | Yes | Options: paid, pending |
| billUrl | Text | No | URL |
| salaryMonth | Text | No | Format: YYYY-MM |

**Indexes**:
- `autoId` (unique)
- `employeeId`
- `date`
- `category`
- `salaryMonth`
- `status`

---

### Collection: `employees`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| autoId | Text | Yes | Unique, Pattern: `^EMP-\d{3}$` |
| name | Text | Yes | Max: 100 |
| role | Text | Yes | |
| phone | Text | Yes | |
| email | Email | No | |
| address | Text | No | Max: 500 |
| salary | Number | Yes | Min: 0 |
| joinDate | Date | Yes | |
| status | Select | Yes | Options: ACTIVE, INACTIVE |
| department | Text | No | |
| bankAccount | Text | No | |
| panTaxId | Text | No | |
| oldSalary | Number | No | Min: 0 |
| monthSalary | JSON | No | Object: { "YYYY-MM": number } |
| salaryAutoRefresh | Bool | No | Default: false |
| salaryRefreshDay | Number | No | Min: 1, Max: 28, Default: 1 |
| inactiveDate | Date | No | |
| clQuota | Number | No | Min: 0, Max: 365 |
| clAllowance | Number | No | Min: 0 |
| otherDeduction | Number | No | Min: 0, Default: 0 |
| monthDeduction | JSON | No | Object: { "YYYY-MM": number } |
| hidden | Bool | No | Default: false |

**Indexes**:
- `autoId` (unique)
- `status`
- `role`
- `department`

---

### Collection: `attendance`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| personId | Text | Yes | |
| personName | Text | Yes | |
| personType | Select | Yes | Options: student, employee |
| date | Date | Yes | |
| status | Select | Yes | Options: present, late, absent, holiday |
| class | Text | No | |
| role | Text | No | |
| clStatus | Select | No | Options: approved, disapproved |

**Indexes**:
- `personId`
- `date`
- `personType`
- Composite: `personId + date` (unique constraint via app logic)

---

### Collection: `holidays`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| date | Date | Yes | |
| name | Text | Yes | |
| type | Select | Yes | Options: manual, sunday |

**Indexes**:
- `date` (unique)
- `type`

---

### Collection: `equipments`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| autoId | Text | Yes | Unique, Pattern: `^EQP-\d{3}$` |
| name | Text | Yes | |
| category | Text | Yes | |
| assignedToType | Select | Yes | Options: student, teacher, event, school, other |
| assignedToId | Text | No | |
| assignedToName | Text | No | |
| quantity | Number | Yes | Min: 1, Default: 1 |
| condition | Select | Yes | Options: New, Good, Repair Needed, Damaged, Lost |
| purchaseDate | Date | No | |
| value | Number | Yes | Min: 0 |
| status | Select | Yes | Options: Pending, Available, Assigned, In Repair, Retired |
| notes | Text | No | |

**Indexes**:
- `autoId` (unique)
- `assignedToType`
- `assignedToId`
- `status`

---

### Collection: `subjects`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| name | Text | Yes | |
| code | Text | Yes | |
| description | Text | No | |

**Indexes**:
- `code` (unique)
- `name`

---

### Collection: `teacherSubjects`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| teacherId | Text | Yes | |
| teacherName | Text | Yes | |
| class | Text | Yes | |
| subjectIds | JSON | Yes | Array of strings |
| subjectNames | JSON | Yes | Array of strings |

**Indexes**:
- Composite: `teacherId + class` (unique via app logic)

---

### Collection: `subjectConfigs`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| class | Text | Yes | |
| subjectId | Text | Yes | |
| subjectName | Text | Yes | |
| doubled | Bool | No | Default: false |
| allowSameDay | Bool | No | Default: false |
| noTeacher | Bool | No | Default: false |
| periodsPerWeek | Number | No | Default: 0 |

**Indexes**:
- Composite: `class + subjectId` (unique via app logic)

---

### Collection: `timetable`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| class | Text | Yes | |
| day | Text | Yes | |
| period | Number | Yes | Min: 1 |
| subjectId | Text | Yes | |
| subjectName | Text | Yes | |
| teacherId | Text | Yes | |
| teacherName | Text | Yes | |
| startTime | Text | Yes | Format: HH:MM |
| endTime | Text | Yes | Format: HH:MM |

**Indexes**:
- `class`
- `day`
- Composite: `class + day + period` (unique via app logic)

---

### Collection: `causalLeaves`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| employeeId | Text | Yes | |
| date | Date | Yes | |
| reason | Text | Yes | |

**Indexes**:
- `employeeId`
- `date`

---

### Collection: `salarySlipAudits`
**Type**: Base  
**Fields**:
| Field Name | Type | Required | Options |
|------------|------|----------|---------|
| employeeId | Text | Yes | |
| generatedBy | Text | No | Default: "system" |
| timestamp | Date | Yes | Auto: true |

**Indexes**:
- `employeeId`
- `timestamp`

---

## 4. Create API Rules (Optional - for Public Access)
Since this runs locally, you can leave all rules as default (admin only).  
If you want to allow unauthenticated read/write for local development:

Go to **Settings → API Rules** and set each collection to:
- **List/View**: `@request.auth.id != "" || true` (allow all)
- **Create/Update/Delete**: `@request.auth.id != "" || true` (allow all)

Or simpler: Create a "public" user and use its token, or just use the admin token in the app.

## 5. Environment Configuration
Create `.env` file in project root:
```env
VITE_POCKETBASE_URL=http://127.0.0.1:8090
```

## 6. Install PocketBase SDK
```bash
npm install pocketbase
npm uninstall firebase
```

## 7. Key Differences from Firebase
| Firebase | PocketBase |
|----------|------------|
| `addDoc(collection, data)` | `pb.collection('name').create(data)` |
| `getDocs(query(...))` | `pb.collection('name').getFullList({ filter, sort })` |
| `updateDoc(doc, data)` | `pb.collection('name').update(id, data)` |
| `deleteDoc(doc)` | `pb.collection('name').delete(id)` |
| `Timestamp.now()` | `new Date().toISOString()` |
| `where('field', '==', value)` | Filter string: `"field = 'value'"` |
| `orderBy('field', 'desc')` | Sort: `-field` |
| Realtime listeners | `pb.collection('name').subscribe('*', callback)` |
| Storage (Firebase Storage) | PocketBase File fields + `pb.files.getURL(record, filename)` |

## 8. Auto ID Generation
PocketBase uses its own `id` field (auto-generated UUID).  
We keep `autoId` as a separate field for display (STU-001, FEE-001, etc.)  
The `generateAutoId` logic moves to the client side.

## 9. File Upload (Bill Images)
PocketBase handles file uploads natively:
1. Add a `File` type field to collections that need bills (fees, expenses)
2. Use `formData.append('bill', file)` when creating/updating
3. Access via `pb.files.getURL(record, 'bill.jpg')`

For this migration, we'll keep billUrl as text (data URL or external URL) to avoid schema changes.