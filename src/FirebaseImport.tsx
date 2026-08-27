import React, { useState } from 'react';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, collection, getDocs, setDoc, doc, type Firestore } from 'firebase/firestore';
import { getDatabase, ref, get, set, type Database } from 'firebase/database';
import {
  FiDatabase, FiRefreshCw, FiCheck, FiAlertCircle, FiCloud, FiUpload, FiSave, FiX, FiUploadCloud, FiDownloadCloud
} from 'react-icons/fi';
import * as PB from './pocketbase';

interface FirebaseImportProps {
  isReadOnly?: boolean;
  showNotification: (msg: string, type: 'success' | 'error') => void;
  setImportProgress: React.Dispatch<React.SetStateAction<{ active: boolean; current: number; total: number; status: string; success: number; failed: number }>>;
  loadData: () => Promise<void>;
}

type Source = {
  key: string;
  label: string;
  fs?: string;
  rtdb?: string;
  dedupe: (r: any) => string;
};

const SOURCES: Source[] = [
  { key: 'students', label: 'Students', fs: 'students', dedupe: r => r.autoId || r.id || r.name || '' },
  { key: 'employees', label: 'Employees', fs: 'employees', dedupe: r => r.autoId || r.id || r.name || '' },
  { key: 'fees', label: 'Fees', fs: 'fees', dedupe: r => r.autoId || r.id || '' },
  { key: 'expenses', label: 'Expenses', fs: 'expenses', dedupe: r => r.autoId || r.id || '' },
  { key: 'equipments', label: 'Equipments', fs: 'equipments', dedupe: r => r.autoId || r.id || r.name || '' },
  { key: 'subjects', label: 'Subjects', fs: 'subjects', dedupe: r => r.id || r.name || '' },
  { key: 'teacher_subjects', label: 'Teacher Subjects', fs: 'teacherSubjects', dedupe: r => `${r.teacherId || ''}_${r.class || ''}` },
  { key: 'subject_configs', label: 'Subject Configs', fs: 'subjectConfigs', dedupe: r => `${r.class || ''}_${r.subjectId || ''}` },
  { key: 'timetable', label: 'Timetable', fs: 'timetable', dedupe: r => `${r.class || ''}_${r.day || ''}_${r.period || ''}` },
  { key: 'causal_leaves', label: 'Causal Leaves', fs: 'causalLeaves', dedupe: r => `${r.employeeId || ''}_${r.date || ''}` },
  { key: 'attendance', label: 'Attendance', rtdb: 'attendance', fs: 'attendance', dedupe: r => `${r.personId || ''}_${r.date || ''}` },
  { key: 'holidays', label: 'Holidays', rtdb: 'holidays', fs: 'holidays', dedupe: r => r.date || r.id || '' },
];

const CONFIG_KEYS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];
const CONFIG_STORAGE = 'firebaseImportConfig';
const CONFIG_LABELS: Record<string, string> = {
  apiKey: 'API Key',
  authDomain: 'Auth Domain',
  databaseURL: 'Database URL (Realtime DB)',
  projectId: 'Project ID',
  storageBucket: 'Storage Bucket',
  messagingSenderId: 'Messaging Sender ID',
  appId: 'App ID',
  measurementId: 'Measurement ID',
};
const CONFIG_FIELDS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];

const configToText = (obj: any): string => {
  if (!obj) return '';
  const out: any = {};
  for (const k of CONFIG_FIELDS) {
    const v = obj[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = String(v).trim();
  }
  return JSON.stringify(out, null, 2);
};

const appsByConfig: Record<string, FirebaseApp> = {};
const getAppFor = (config: any): FirebaseApp => {
  const key = JSON.stringify(config);
  if (appsByConfig[key]) return appsByConfig[key];
  for (const oldKey of Object.keys(appsByConfig)) {
    deleteApp(appsByConfig[oldKey]).catch(() => { });
    delete appsByConfig[oldKey];
  }
  const app = initializeApp(config);
  appsByConfig[key] = app;
  return app;
};

const normalizeFireValue = (v: any): any => {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map(normalizeFireValue).filter(x => x !== undefined);
  if (typeof v === 'object') {
    if (typeof v.toDate === 'function') {
      const d = v.toDate();
      return isNaN(+d) ? undefined : d.toISOString().slice(0, 10);
    }
    const out: any = {};
    for (const [k, x] of Object.entries(v)) {
      const nx = normalizeFireValue(x);
      if (nx !== undefined) out[k] = nx;
    }
    return out;
  }
  return String(v);
};

const normalizeRecord = (rec: any): any => {
  const out: any = {};
  for (const [k, v] of Object.entries(rec)) {
    if (['id', 'createdAt', 'updatedAt', 'collectionId', 'collectionName'].includes(k)) continue;
    const nx = normalizeFireValue(v);
    if (nx !== undefined) out[k] = nx;
  }
  return out;
};

const finalizeRecord = (key: string, rec: any): any => {
  const r = normalizeRecord(rec);
  if (key === 'students') {
    if (r.gender) r.gender = String(r.gender).toUpperCase();
    if (r.status) r.status = String(r.status).toUpperCase();
  }
  if (key === 'employees') {
    if (r.status) r.status = String(r.status).toUpperCase();
  }
  if (key === 'equipments' && (!r.quantity || r.quantity === 0)) r.quantity = 1;
  return r;
};

const readFirestore = async (db: Firestore, name: string): Promise<any[]> => {
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) {
    return [];
  }
};

const readRtdb = async (rtdb: Database, path: string): Promise<any[]> => {
  try {
    const snap = await get(ref(rtdb, path));
    if (!snap.exists()) return [];
    const val = snap.val();
    return Object.keys(val).map(k => ({ id: k, ...val[k] }));
  } catch (e) {
    return [];
  }
};

const readSource = async (db: Firestore, rtdb: Database, src: Source): Promise<any[]> => {
  const merged: any[] = [];
  if (src.rtdb) merged.push(...(await readRtdb(rtdb, src.rtdb)));
  if (src.fs) merged.push(...(await readFirestore(db, src.fs)));
  const seen = new Set<string>();
  const out: any[] = [];
  for (const r of merged) {
    const k = src.dedupe(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
};

const sanitizeKey = (s: string) => String(s || '').replace(/[.#$\[\]\/]/g, '-');
const makeAttKey = (personId: string, date: string) => sanitizeKey(`${personId}_${date}`);

const firestoreDocId = (src: Source, r: any): string => {
  switch (src.key) {
    case 'students':
    case 'employees':
    case 'fees':
    case 'expenses':
    case 'equipments':
      return sanitizeKey(r.autoId || r.id || PB.generateAutoId('ID-'));
    case 'subjects':
      return sanitizeKey(r.id || r.name || PB.generateAutoId('ID-'));
    case 'teacher_subjects':
      return sanitizeKey(`${r.teacherId || ''}_${r.class || ''}`);
    case 'subject_configs':
      return sanitizeKey(`${r.class || ''}_${r.subjectId || ''}`);
    case 'timetable':
      return sanitizeKey(`${r.class || ''}_${r.day || ''}_${r.period || ''}`);
    case 'causal_leaves':
      return sanitizeKey(`${r.employeeId || ''}_${r.date || ''}`);
    case 'attendance':
      return makeAttKey(r.personId, r.date);
    case 'holidays':
      return sanitizeKey(String(r.date || '').replace(/-/g, ''));
  }
  return sanitizeKey(r.id || PB.generateAutoId('ID-'));
};

const rtdbNodeId = (src: Source, r: any): string => {
  if (src.key === 'attendance') return makeAttKey(r.personId, r.date);
  if (src.key === 'holidays') return sanitizeKey(String(r.date || '').replace(/-/g, ''));
  return sanitizeKey(r.autoId || r.id || PB.generateAutoId('ID-'));
};

const writeRecord = async (db: Firestore, rtdb: Database, src: Source, rec: any): Promise<void> => {
  const r = finalizeRecord(src.key, rec);
  const cleaned = { ...r, updatedAt: new Date().toISOString() };
  if (src.rtdb) {
    await set(ref(rtdb, `${src.rtdb}/${rtdbNodeId(src, r)}`), cleaned);
  } else if (src.fs) {
    await setDoc(doc(db, src.fs, firestoreDocId(src, r)), cleaned);
  }
};

const CONFIG_PLACEHOLDER = `{
  "apiKey": "AIza...",
  "authDomain": "your-project.firebaseapp.com",
  "databaseURL": "https://your-project-default-rtdb.firebaseio.com",
  "projectId": "your-project",
  "storageBucket": "your-project.firebasestorage.app",
  "messagingSenderId": "123456789012",
  "appId": "1:123456789012:web:abcdef",
  "measurementId": "G-XXXXXXXX"
}`;

export const FirebaseImport: React.FC<FirebaseImportProps> = ({
  isReadOnly, showNotification, setImportProgress, loadData,
}) => {
  const [configText, setConfigText] = useState<string>(() => {
    const saved = localStorage.getItem(CONFIG_STORAGE);
    return saved || '';
  });
  const [fieldConfig, setFieldConfig] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem(CONFIG_STORAGE);
    if (saved) {
      try {
        const obj = JSON.parse(saved);
        const out: Record<string, string> = {};
        for (const k of CONFIG_FIELDS) out[k] = String(obj[k] ?? '');
        return out;
      } catch (e) { /* ignore */ }
    }
    return Object.fromEntries(CONFIG_FIELDS.map(k => [k, '']));
  });
  const [saved, setSaved] = useState<boolean>(() => Boolean(localStorage.getItem(CONFIG_STORAGE)));
  const [fetching, setFetching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [fetched, setFetched] = useState<Record<string, any[]> | null>(null);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});

  const parseConfig = (): any => {
    try {
      const obj = JSON.parse(configText);
      if (!obj || typeof obj !== 'object') throw new Error('Config must be a JSON object');
      const missing = CONFIG_KEYS.filter(k => !obj[k]);
      if (missing.length > 0) throw new Error(`Missing: ${missing.join(', ')}`);
      return obj;
    } catch (e: any) {
      throw new Error(`Invalid Firebase config: ${e?.message || e}`);
    }
  };

  const handleSave = () => {
    try {
      const obj = parseConfig();
      localStorage.setItem(CONFIG_STORAGE, JSON.stringify(obj, null, 2));
      const next: Record<string, string> = {};
      for (const k of CONFIG_FIELDS) next[k] = String(obj[k] ?? '');
      setFieldConfig(next);
      setConfigText(configToText(next));
      setSaved(true);
      showNotification('Firebase config saved locally', 'success');
    } catch (e: any) {
      showNotification(String(e?.message || e), 'error');
    }
  };

  const handleFetch = async () => {
    let config: any;
    try { config = parseConfig(); } catch (e: any) { showNotification(String(e?.message || e), 'error'); return; }
    setFetching(true);
    try {
      const app = getAppFor(config);
      const db = getFirestore(app);
      const rtdb = getDatabase(app);
      const results: Record<string, any[]> = {};
      const enabledMap: Record<string, boolean> = {};
      for (const src of SOURCES) {
        const recs = await readSource(db, rtdb, src);
        results[src.key] = recs;
        enabledMap[src.key] = recs.length > 0;
      }
      setFetched(results);
      setEnabled(enabledMap);
      const total = Object.values(results).reduce((s, a) => s + a.length, 0);
      if (total === 0) {
        showNotification('No data found in Firebase (Firestore + Realtime DB)', 'error');
      } else {
        showNotification(`Fetched ${total} records from Firebase`, 'success');
      }
    } catch (e: any) {
      showNotification(`Firebase connection failed: ${e?.message || e}`, 'error');
    }
    setFetching(false);
  };

  const handleImport = async (autoFetch = false) => {
    let config: any;
    try { config = parseConfig(); } catch (e: any) { showNotification(String(e?.message || e), 'error'); return; }

    let results = fetched;
    if (autoFetch || !results) {
      setFetching(true);
      try {
        const app = getAppFor(config);
        const db = getFirestore(app);
        const rtdb = getDatabase(app);
        const r: Record<string, any[]> = {};
        for (const src of SOURCES) r[src.key] = await readSource(db, rtdb, src);
        results = r;
      } catch (e: any) {
        setFetching(false);
        showNotification(`Firebase connection failed: ${e?.message || e}`, 'error');
        return;
      }
      setFetching(false);
      setFetched(results);
    }

    const activeSources = SOURCES.filter(src => enabled[src.key] !== false && (results![src.key]?.length || 0) > 0);
    const total = activeSources.reduce((s, src) => s + (results![src.key]?.length || 0), 0);
    if (total === 0) { showNotification('Nothing to import', 'error'); return; }

    setImporting(true);
    setImportProgress({ active: true, current: 0, total, status: 'Importing from Firebase…', success: 0, failed: 0 });

    let success = 0;
    let failed = 0;
    let current = 0;

    const existingIds = {
      students: new Set((await PB.getStudents().catch(() => [])).map((s: any) => s.autoId)),
      employees: new Set((await PB.getEmployees().catch(() => [])).map((s: any) => s.autoId)),
      fees: new Set((await PB.getFees().catch(() => [])).map((s: any) => s.autoId)),
      expenses: new Set((await PB.getExpenses().catch(() => [])).map((s: any) => s.autoId)),
      equipments: new Set((await PB.getEquipments().catch(() => [])).map((s: any) => s.autoId)),
      holidays: new Set((await PB.getHolidays().catch(() => [])).map((s: any) => s.date)),
    };

    const saveOne = async (src: Source, rec: any): Promise<boolean> => {
      const r = finalizeRecord(src.key, rec);
      try {
        switch (src.key) {
          case 'students':
            if (existingIds.students.has(r.autoId)) return true;
            await PB.addStudent(r); return true;
          case 'employees':
            if (existingIds.employees.has(r.autoId)) return true;
            await PB.addEmployee(r); return true;
          case 'fees':
            if (existingIds.fees.has(r.autoId)) return true;
            await PB.addFee(r); return true;
          case 'expenses':
            if (existingIds.expenses.has(r.autoId)) return true;
            await PB.addExpense(r); return true;
          case 'equipments':
            if (existingIds.equipments.has(r.autoId)) return true;
            await PB.addEquipment(r); return true;
          case 'subjects':
            await PB.addSubject(r); return true;
          case 'teacher_subjects':
            await PB.saveTeacherSubjects(r.teacherId, r.teacherName, r.class, r.subjectIds || [], r.subjectNames || []); return true;
          case 'subject_configs':
            await PB.saveSubjectConfig(r); return true;
          case 'timetable':
            await PB.saveTimetableEntries([r]); return true;
          case 'causal_leaves':
            await PB.addCausalLeave(r.employeeId, r.date, r.reason); return true;
          case 'attendance':
            await PB.saveAttendance(r); return true;
          case 'holidays':
            if (existingIds.holidays.has(r.date)) return true;
            await PB.addHoliday(r); return true;
        }
        return true;
      } catch (e) {
        return false;
      }
    };

    for (const src of activeSources) {
      const recs = results![src.key] || [];
      for (const rec of recs) {
        current++;
        const ok = await saveOne(src, rec);
        if (ok) success++; else failed++;
        setImportProgress(prev => ({ ...prev, current, success, failed, status: `Importing ${src.label}…` }));
      }
    }

    setImportProgress(prev => ({ ...prev, active: false, status: 'Complete!' }));
    setImporting(false);
    await loadData();
    if (failed === 0) {
      showNotification(`Successfully imported ${success} records from Firebase`, 'success');
    } else {
      showNotification(`Imported ${success}, failed ${failed}`, 'error');
    }
    setTimeout(() => setImportProgress({ active: false, current: 0, total: 0, status: '', success: 0, failed: 0 }), 2500);
  };

  // ===== Export / Update local data back to Firebase =====
  const handleExport = async () => {
    let config: any;
    try { config = parseConfig(); } catch (e: any) { showNotification(String(e?.message || e), 'error'); return; }

    const local: Record<string, any[]> = {};
    for (const src of SOURCES) {
      try {
        switch (src.key) {
          case 'students': local[src.key] = await PB.getStudents(); break;
          case 'employees': local[src.key] = await PB.getEmployees(); break;
          case 'fees': local[src.key] = await PB.getFees(); break;
          case 'expenses': local[src.key] = await PB.getExpenses(); break;
          case 'equipments': local[src.key] = await PB.getEquipments(); break;
          case 'subjects': local[src.key] = await PB.getSubjects(); break;
          case 'teacher_subjects': local[src.key] = await PB.getTeacherSubjects(); break;
          case 'subject_configs': local[src.key] = await PB.getSubjectConfigs(); break;
          case 'timetable': local[src.key] = await PB.getTimetableEntries(); break;
          case 'causal_leaves': local[src.key] = await PB.getAllCausalLeaves(); break;
          case 'attendance': local[src.key] = await PB.getAttendance(); break;
          case 'holidays': local[src.key] = await PB.getHolidays(); break;
        }
      } catch (e) {
        local[src.key] = [];
      }
    }
    if (local['causal_leaves'] === undefined) local['causal_leaves'] = [];

    const total = SOURCES.reduce((s, src) => s + (local[src.key]?.length || 0), 0);
    if (total === 0) { showNotification('No local data to push to Firebase', 'error'); return; }

    setExporting(true);
    setImportProgress({ active: true, current: 0, total, status: 'Pushing to Firebase…', success: 0, failed: 0 });

    let success = 0;
    let failed = 0;
    let current = 0;
    try {
      const app = getAppFor(config);
      const db = getFirestore(app);
      const rtdb = getDatabase(app);
      for (const src of SOURCES) {
        const recs = local[src.key] || [];
        for (const rec of recs) {
          current++;
          try {
            await writeRecord(db, rtdb, src, rec);
            success++;
          } catch (e) {
            failed++;
          }
          setImportProgress(prev => ({ ...prev, current, success, failed, status: `Pushing ${src.label}…` }));
        }
      }
    } catch (e: any) {
      showNotification(`Firebase connection failed: ${e?.message || e}`, 'error');
    }

    setImportProgress(prev => ({ ...prev, active: false, status: 'Complete!' }));
    setExporting(false);
    if (failed === 0) {
      showNotification(`Pushed ${success} records to Firebase (Firestore + Realtime DB)`, 'success');
    } else {
      showNotification(`Pushed ${success}, failed ${failed}`, 'error');
    }
    setTimeout(() => setImportProgress({ active: false, current: 0, total: 0, status: '', success: 0, failed: 0 }), 2500);
  };

  const totalFetched = fetched ? Object.values(fetched).reduce((s, a) => s + a.length, 0) : 0;
  const selectedCount = fetched
    ? SOURCES.filter(src => enabled[src.key] !== false).reduce((s, src) => s + (fetched[src.key]?.length || 0), 0)
    : 0;

  return (
    <div className="space-y-6">
      {isReadOnly && (
        <div className="flex items-center gap-3 bg-amber-950/40 border border-amber-500/40 rounded-2xl px-5 py-4 text-amber-300 text-sm">
          <FiAlertCircle size={18} /> Read-only mode — Firebase import/export is disabled.
        </div>
      )}

      {/* Config */}
      <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
        <h3 className="font-bold text-lg mb-1 flex items-center gap-2"><FiCloud className="text-cyan-400" /> Firebase Sync</h3>
        <p className="text-gray-400 text-sm mb-4">
          Enter your Firebase web app config. This connects to both <span className="text-cyan-400">Firestore</span> and{' '}
          <span className="text-emerald-400">Realtime Database</span> — import data in, and push local updates back out.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          {CONFIG_FIELDS.map(k => (
            <div key={k}>
              <label className="text-xs text-cyan-400 mb-1 block">{CONFIG_LABELS[k]}</label>
              <input
                value={fieldConfig[k]}
                onChange={e => {
                  const v = e.target.value;
                  const next = { ...fieldConfig, [k]: v };
                  setFieldConfig(next);
                  setConfigText(configToText(next));
                  setSaved(false);
                }}
                placeholder={k}
                spellCheck={false}
                className="w-full p-3 bg-gray-800 rounded-lg border border-gray-700 text-white font-mono text-sm"
              />
            </div>
          ))}
        </div>
        <textarea
          value={configText}
          onChange={e => {
            const t = e.target.value;
            setConfigText(t);
            setSaved(false);
            try {
              const obj = JSON.parse(t);
              if (obj && typeof obj === 'object') {
                const next = { ...fieldConfig };
                for (const k of CONFIG_FIELDS) if (obj[k] !== undefined) next[k] = String(obj[k]);
                setFieldConfig(next);
              }
            } catch (err) { /* keep fields as-is while typing */ }
          }}
          placeholder={CONFIG_PLACEHOLDER}
          spellCheck={false}
          className="w-full p-3 bg-gray-800 rounded-lg border border-gray-700 text-white font-mono text-xs min-h-32 resize-y"
        />
        <div className="flex flex-wrap gap-3 mt-4">
          <button onClick={handleSave} disabled={isReadOnly} className="flex items-center gap-2 px-4 py-2.5 bg-[#2A2A2A] border border-gray-700 hover:border-emerald-500/50 rounded-xl text-sm disabled:opacity-50 transition-all">
            <FiSave size={15} className={saved ? 'text-emerald-400' : 'text-gray-400'} /> {saved ? 'Config saved' : 'Save config'}
          </button>
          <button onClick={handleFetch} disabled={fetching || importing || exporting || isReadOnly} className="flex items-center gap-2 px-4 py-2.5 bg-[#2A2A2A] border border-gray-700 hover:border-cyan-500/50 rounded-xl text-sm disabled:opacity-50 transition-all">
            <FiRefreshCw size={15} className={fetching ? 'animate-spin text-cyan-400' : 'text-cyan-400'} /> {fetching ? 'Fetching…' : 'Connect & Fetch'}
          </button>
          <button onClick={() => handleImport(true)} disabled={fetching || importing || exporting || isReadOnly} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 text-white rounded-xl text-sm font-semibold shadow-lg shadow-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
            <FiDownloadCloud size={15} /> {importing ? 'Importing…' : 'Import from Firebase'}
          </button>
          <button onClick={handleExport} disabled={fetching || importing || exporting || isReadOnly} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white rounded-xl text-sm font-semibold shadow-lg shadow-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
            <FiUploadCloud size={15} /> {exporting ? 'Pushing…' : 'Update Firebase with local data'}
          </button>
        </div>
      </div>

      {/* Fetched results */}
      {fetched && (
        <div className="bg-[#1E1E1E] border border-gray-800 rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="font-bold text-lg flex items-center gap-2"><FiDatabase className="text-cyan-400" /> Data found ({totalFetched} records)</h3>
            <div className="flex gap-2">
              <button onClick={() => setEnabled(Object.fromEntries(SOURCES.map(s => [s.key, true])))} className="px-3 py-1.5 text-xs bg-[#2A2A2A] border border-gray-700 hover:border-cyan-500/50 rounded-lg transition-all">Select all</button>
              <button onClick={() => setEnabled(Object.fromEntries(SOURCES.map(s => [s.key, false])))} className="px-3 py-1.5 text-xs bg-[#2A2A2A] border border-gray-700 hover:border-red-500/50 rounded-lg transition-all">Clear</button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {SOURCES.map(src => {
              const count = fetched[src.key]?.length || 0;
              return (
                <label key={src.key} className={`flex items-center justify-between gap-3 border rounded-xl px-4 py-3 cursor-pointer transition-all ${count === 0 ? 'opacity-40' : enabled[src.key] === false ? 'border-gray-800 bg-gray-900/40' : 'border-cyan-500/40 bg-cyan-500/5'}`}>
                  <span className="flex items-center gap-3">
                    <input type="checkbox" checked={enabled[src.key] !== false} disabled={count === 0} onChange={() => setEnabled(prev => ({ ...prev, [src.key]: !prev[src.key] }))} className="accent-cyan-500 w-4 h-4 cursor-pointer" />
                    <span>
                      <span className="font-semibold text-sm block">{src.label}</span>
                      <span className="text-xs text-gray-500">{src.rtdb ? 'Realtime DB' : 'Firestore'}</span>
                    </span>
                  </span>
                  <span className="text-lg font-bold text-cyan-400">{count}</span>
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-5">
            <button onClick={() => handleImport(false)} disabled={importing || isReadOnly || selectedCount === 0} className="flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-600 hover:to-blue-600 text-white px-6 py-3 rounded-xl font-semibold shadow-lg shadow-cyan-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
              <FiCheck size={18} /> Import {selectedCount} selected records
            </button>
            <button onClick={() => setFetched(null)} disabled={importing} className="flex items-center gap-2 px-5 py-3 bg-[#2A2A2A] border border-gray-700 hover:border-red-500/50 rounded-xl text-sm disabled:opacity-50 transition-all">
              <FiX size={16} /> Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FirebaseImport;