import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  PLANS, planFeatures, WHATSAPP_NUMBER, FREE_TRIAL_DAYS, PAID_PERIOD_DAYS, ANNUAL_MONTHS_CHARGED,
} from './plans.js';
import { askGemini, aiConfigured } from './gemini.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// على Vercel الملفات مش بتتحفظ، فالبيانات المحلية بتروح /tmp (مؤقتة) — استخدم Redis هناك
const DATA_DIR = process.env.VERCEL ? '/tmp/hessa' : path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const CODES_FILE = path.join(ROOT, 'sms whatsap.txt');
const DAY = 86_400_000;

// ---------------- قاعدة البيانات ----------------
// محلياً: ملف data/db.json — على Vercel: Upstash Redis (من Vercel Marketplace)
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const DB_KEY = 'hessa:db';
const EMPTY = {
  teachers: [], accounts: [], groups: [], students: [], attendance: [],
  payments: [], expenses: [], grades: [], sessions: [], usedCodes: [], trialPhones: [],
};
async function redis(cmd) {
  const r = await fetch(REDIS_URL, {
    method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.result;
}
const db = structuredClone(EMPTY);
async function loadDb() {
  let raw = null;
  if (REDIS_URL) raw = await redis(['GET', DB_KEY]);
  else { try { raw = fs.readFileSync(DB_FILE, 'utf8'); } catch {} }
  const data = raw ? JSON.parse(raw) : {};
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, structuredClone(EMPTY), data);
}
let pending = Promise.resolve();
function save() {
  const snap = JSON.stringify(db);
  pending = pending.then(async () => {
    if (REDIS_URL) return redis(['SET', DB_KEY, snap]);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', snap);
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  }).catch(e => console.error('[db] save failed:', e.message));
  return pending;
}
const uid = () => crypto.randomUUID();
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const normPhone = p => String(p || '').replace(/\D/g, '').slice(-10);

function hashPass(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(String(p), salt, 64).toString('hex');
}
function checkPass(p, stored) {
  const [salt, key] = String(stored).split(':');
  if (!salt || !key) return false;
  const a = Buffer.from(key, 'hex'), b = crypto.scryptSync(String(p), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------- أكواد التفعيل ----------------
// المصدر: ملف "sms whatsap.txt" (محلياً) + متغير ACTIVATION_CODES (على Vercel)
// الكود المستخدم بيتسجل في usedCodes فمش بيشتغل تاني أبداً، وكمان بيتمسح من الملف لو موجود
function readCodeLines() {
  try { return fs.readFileSync(CODES_FILE, 'utf8').split(/\r?\n/); } catch { return []; }
}
function availableCodes() {
  const env = (process.env.ACTIVATION_CODES || '').split(/[\s,]+/);
  return [...readCodeLines(), ...env].map(s => s.trim()).filter(l => l && !l.startsWith('#'));
}
function consumeCode(code, teacherPhone) {
  code = String(code || '').trim();
  if (!code || code.startsWith('#')) return false;
  if (db.usedCodes.some(u => u.code === code)) return false;
  if (!availableCodes().includes(code)) return false;
  try {
    const lines = readCodeLines();
    const idx = lines.findIndex(l => l.trim() === code);
    if (idx >= 0) { lines.splice(idx, 1); fs.writeFileSync(CODES_FILE, lines.join('\n')); }
  } catch { /* على Vercel الملف للقراءة بس — usedCodes كفاية */ }
  db.usedCodes.push({ code, phone: teacherPhone, at: new Date().toISOString() });
  return true;
}

// ---------------- مساعدات ----------------
function teacherPlan(t) { return planFeatures(t.plan); }
function daysLeft(t) { return Math.ceil((new Date(t.subEnd) - Date.now()) / DAY); }
function newSession(data) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions = db.sessions.filter(s => s.exp > Date.now());
  db.sessions.push({ token, exp: Date.now() + 30 * DAY, ...data });
  save();
  return token;
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const num = v => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const own = (list, req, id) => db[list].find(x => x.id === id && x.teacherId === req.teacherId);

function studentReport(s) {
  const att = db.attendance.filter(a => a.studentId === s.id).sort((a, b) => a.date.localeCompare(b.date));
  const present = att.filter(a => a.status === 'present').length;
  const late = att.filter(a => a.status === 'late').length;
  const absent = att.filter(a => a.status === 'absent').length;
  const pays = db.payments.filter(p => p.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  const grades = db.grades.filter(g => g.studentId === s.id).sort((a, b) => a.date.localeCompare(b.date));
  const pct = g => (g.max ? Math.round((g.score / g.max) * 100) : null);
  const avg = arr => (arr.length ? Math.round(arr.reduce((x, g) => x + pct(g), 0) / arr.length) : null);
  const group = db.groups.find(g => g.id === s.groupId);
  return {
    student: s,
    group: group ? { id: group.id, name: group.name, fee: group.fee } : null,
    attendance: { list: att, present, late, absent, total: att.length, rate: att.length ? Math.round(((present + late) / att.length) * 100) : null },
    payments: { list: pays, total: pays.reduce((x, p) => x + p.amount, 0), paidThisMonth: pays.some(p => p.month === thisMonth()) },
    grades: {
      list: grades.map(g => ({ ...g, pct: pct(g) })),
      examAvg: avg(grades.filter(g => g.type === 'exam')),
      recitationAvg: avg(grades.filter(g => g.type === 'recitation')),
    },
  };
}

function reportText(r) {
  const s = r.student;
  const lines = [
    `الطالب: ${s.name} | المجموعة: ${r.group?.name || '-'} | ملاحظات المدرس: ${s.notes || 'لا يوجد'}`,
    `الحضور: ${r.attendance.present} حاضر، ${r.attendance.late} متأخر، ${r.attendance.absent} غائب من ${r.attendance.total} حصة (نسبة ${r.attendance.rate ?? '-'}%)`,
    `آخر 10 حصص: ${r.attendance.list.slice(-10).map(a => `${a.date}:${a.status}`).join('، ') || 'لا يوجد'}`,
    `المدفوعات: إجمالي ${r.payments.total} ج.م — دفع الشهر الحالي: ${r.payments.paidThisMonth ? 'نعم' : 'لا'}`,
    `متوسط الامتحانات: ${r.grades.examAvg ?? '-'}% | متوسط التسميع: ${r.grades.recitationAvg ?? '-'}%`,
    `الدرجات: ${r.grades.list.map(g => `${g.date} ${g.type === 'exam' ? 'امتحان' : 'تسميع'} "${g.title}": ${g.score}/${g.max}${g.note ? ' (' + g.note + ')' : ''}`).join('؛ ') || 'لا يوجد'}`,
  ];
  return lines.join('\n');
}

// ---------------- السيرفر ----------------
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(ROOT, 'public')));

// كل طلب API: نقرا أحدث نسخة من البيانات، والرد مبيتبعتش غير بعد ما الحفظ يخلص
app.use('/api', async (_req, res, next) => {
  try { await pending; await loadDb(); }
  catch (e) { return bad(res, 'مشكلة في قاعدة البيانات: ' + e.message, 500); }
  const json = res.json.bind(res);
  res.json = body => { pending.then(() => json(body)); return res; };
  next();
});

function auth(...roles) {
  return (req, res, next) => {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const s = token && db.sessions.find(x => x.token === token && x.exp > Date.now());
    if (!s) return bad(res, 'سجّل دخول الأول', 401);
    if (roles.length && !roles.includes(s.role)) return bad(res, 'مش مسموح لك', 403);
    const teacher = db.teachers.find(t => t.id === s.teacherId);
    if (!teacher) return bad(res, 'الحساب مش موجود', 401);
    req.session = s; req.teacher = teacher; req.teacherId = teacher.id; req.plan = teacherPlan(teacher);
    req.account = s.accountId ? db.accounts.find(a => a.id === s.accountId) : null;
    if (s.accountId && !req.account) return bad(res, 'الحساب اتمسح', 401);
    const expired = daysLeft(teacher) <= 0;
    if (expired && !req.path.startsWith('/api/subscription') && req.path !== '/api/me')
      return bad(res, 'الاشتراك خلص — جدّد بكود تفعيل جديد', 402);
    next();
  };
}
const staff = auth('teacher', 'secretary');
const teacherOnly = auth('teacher');

// ----- عام -----
app.get('/api/plans', (_req, res) => {
  res.json({
    plans: Object.keys(PLANS).map(planFeatures),
    whatsapp: WHATSAPP_NUMBER, trialDays: FREE_TRIAL_DAYS, annualMonthsCharged: ANNUAL_MONTHS_CHARGED,
  });
});

app.post('/api/register', (req, res) => {
  const { name, phone, password, subject, plan, code } = req.body || {};
  if (!name?.trim() || !normPhone(phone) || String(password || '').length < 6)
    return bad(res, 'اكتب الاسم ورقم الموبايل وباسورد 6 حروف على الأقل');
  if (!PLANS[plan]) return bad(res, 'اختار باقة');
  const p = normPhone(phone);
  if (db.accounts.some(a => normPhone(a.phone) === p)) return bad(res, 'الرقم ده متسجل قبل كده — سجّل دخول');

  let days = 0;
  const trialAvailable = !db.trialPhones.includes(p);
  if (code?.trim()) {
    if (!consumeCode(code, p)) return bad(res, 'كود التفعيل غلط أو اتستخدم قبل كده');
    days += PAID_PERIOD_DAYS;
  }
  if (trialAvailable) { days += FREE_TRIAL_DAYS; db.trialPhones.push(p); }
  if (!days) return bad(res, 'الرقم ده أخد الشهر المجاني قبل كده — محتاج كود تفعيل');

  const teacher = {
    id: uid(), name: name.trim(), phone: p, subject: subject?.trim() || '', plan,
    subEnd: new Date(Date.now() + days * DAY).toISOString(), createdAt: new Date().toISOString(),
  };
  const account = { id: uid(), teacherId: teacher.id, role: 'teacher', name: teacher.name, phone: p, pass: hashPass(password) };
  db.teachers.push(teacher); db.accounts.push(account);
  const token = newSession({ role: 'teacher', teacherId: teacher.id, accountId: account.id });
  res.json({ token, role: 'teacher', days });
});

app.post('/api/login', (req, res) => {
  const { phone, password } = req.body || {};
  const a = db.accounts.find(x => normPhone(x.phone) === normPhone(phone));
  if (!a || !checkPass(password, a.pass)) return bad(res, 'الرقم أو الباسورد غلط', 401);
  const token = newSession({ role: a.role, teacherId: a.teacherId, accountId: a.id });
  res.json({ token, role: a.role });
});

// ولي الأمر بيدخل برقم موبايله بس، ويشوف كل ولاده المسجلين بالرقم ده عند أي مدرس
function parentChildren(phone) {
  const p = normPhone(phone);
  if (!p) return [];
  return db.students.filter(s => normPhone(s.parentPhone) === p).map(s => {
    const t = db.teachers.find(x => x.id === s.teacherId);
    const plan = t && teacherPlan(t);
    return t && plan?.parents && daysLeft(t) > 0 ? { s, t, plan } : null;
  }).filter(Boolean);
}

app.post('/api/parent/login', (req, res) => {
  const { parentPhone } = req.body || {};
  const p = normPhone(parentPhone);
  if (!p) return bad(res, 'اكتب رقم موبايلك');
  if (!parentChildren(p).length) {
    const any = db.students.some(s => normPhone(s.parentPhone) === p);
    return bad(res, any ? 'المدرس مش مفعّل بوابة أولياء الأمور في باقته' : 'الرقم ده مش مسجل لأي طالب — اتأكد من الرقم مع المدرس', any ? 403 : 401);
  }
  const token = newSession({ role: 'parent', parentPhone: p });
  res.json({ token, role: 'parent' });
});

app.post('/api/logout', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  db.sessions = db.sessions.filter(s => s.token !== token); save();
  res.json({ ok: true });
});

app.get('/api/me', auth(), (req, res) => {
  const t = req.teacher;
  res.json({
    role: req.session.role,
    name: req.account?.name || null,
    teacher: { name: t.name, subject: t.subject, phone: t.phone },
    plan: req.plan, subEnd: t.subEnd, daysLeft: daysLeft(t),
    aiReady: aiConfigured(), whatsapp: WHATSAPP_NUMBER,
  });
});

// ----- الاشتراك -----
app.post('/api/subscription/redeem', teacherOnly, (req, res) => {
  const { code, plan } = req.body || {};
  if (plan && !PLANS[plan]) return bad(res, 'باقة غلط');
  if (!consumeCode(code, req.teacher.phone)) return bad(res, 'كود التفعيل غلط أو اتستخدم قبل كده');
  const t = req.teacher;
  const base = Math.max(Date.now(), new Date(t.subEnd).getTime());
  t.subEnd = new Date(base + PAID_PERIOD_DAYS * DAY).toISOString();
  if (plan) t.plan = plan;
  save();
  res.json({ ok: true, subEnd: t.subEnd, plan: t.plan });
});

// ----- المجموعات -----
app.get('/api/groups', staff, (req, res) => {
  res.json(db.groups.filter(g => g.teacherId === req.teacherId).map(g => ({
    ...g, students: db.students.filter(s => s.groupId === g.id).length,
  })));
});
app.post('/api/groups', staff, (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim()) return bad(res, 'اكتب اسم المجموعة');
  const g = { id: uid(), teacherId: req.teacherId, name: b.name.trim(), schedule: b.schedule || '', grade: b.grade || '', fee: num(b.fee) || 0 };
  db.groups.push(g); save(); res.json(g);
});
app.put('/api/groups/:id', staff, (req, res) => {
  const g = own('groups', req, req.params.id); if (!g) return bad(res, 'مش موجودة', 404);
  Object.assign(g, pick(req.body, ['name', 'schedule', 'grade']));
  if (req.body.fee !== undefined) g.fee = num(req.body.fee) || 0;
  save(); res.json(g);
});
app.delete('/api/groups/:id', teacherOnly, (req, res) => {
  const g = own('groups', req, req.params.id); if (!g) return bad(res, 'مش موجودة', 404);
  if (db.students.some(s => s.groupId === g.id)) return bad(res, 'انقل الطلاب الأول قبل مسح المجموعة');
  db.groups = db.groups.filter(x => x.id !== g.id); save(); res.json({ ok: true });
});
app.get('/api/groups/:id/overview', staff, (req, res) => {
  const g = own('groups', req, req.params.id); if (!g) return bad(res, 'مش موجودة', 404);
  const students = db.students.filter(s => s.groupId === g.id).map(s => {
    const r = studentReport(s);
    return { id: s.id, name: s.name, code: s.code, phone: s.phone, attendanceRate: r.attendance.rate, absent: r.attendance.absent,
      paidThisMonth: r.payments.paidThisMonth, examAvg: r.grades.examAvg, recitationAvg: r.grades.recitationAvg };
  });
  const sessions = {};
  db.attendance.filter(a => a.groupId === g.id).forEach(a => {
    sessions[a.date] ??= { date: a.date, present: 0, absent: 0, late: 0 };
    sessions[a.date][a.status]++;
  });
  res.json({ group: g, students, sessions: Object.values(sessions).sort((a, b) => a.date.localeCompare(b.date)).slice(-20) });
});

// ----- الطلاب -----
function newStudentCode() {
  let c;
  do { c = 'S' + crypto.randomInt(100000, 999999); } while (db.students.some(s => s.code === c));
  return c;
}
app.get('/api/students', staff, (req, res) => {
  let list = db.students.filter(s => s.teacherId === req.teacherId);
  if (req.query.groupId) list = list.filter(s => s.groupId === req.query.groupId);
  const m = thisMonth();
  res.json(list.map(s => ({ ...s, paidThisMonth: db.payments.some(p => p.studentId === s.id && p.month === m) })));
});
app.post('/api/students', staff, (req, res) => {
  const b = req.body || {};
  if (!b.name?.trim()) return bad(res, 'اكتب اسم الطالب');
  const count = db.students.filter(s => s.teacherId === req.teacherId).length;
  if (req.plan.maxStudents && count >= req.plan.maxStudents)
    return bad(res, `باقتك بتسمح بـ ${req.plan.maxStudents} طالب بس — رقّي الباقة`);
  if (b.groupId && !own('groups', req, b.groupId)) return bad(res, 'المجموعة مش موجودة');
  const s = { id: uid(), teacherId: req.teacherId, code: newStudentCode(), name: b.name.trim(), phone: b.phone || '',
    parentPhone: b.parentPhone || '', groupId: b.groupId || null, school: b.school || '', notes: b.notes || '', createdAt: today() };
  db.students.push(s); save(); res.json(s);
});
app.put('/api/students/:id', staff, (req, res) => {
  const s = own('students', req, req.params.id); if (!s) return bad(res, 'مش موجود', 404);
  if (req.body.groupId && !own('groups', req, req.body.groupId)) return bad(res, 'المجموعة مش موجودة');
  Object.assign(s, pick(req.body, ['name', 'phone', 'parentPhone', 'groupId', 'school', 'notes']));
  save(); res.json(s);
});
app.delete('/api/students/:id', staff, (req, res) => {
  const s = own('students', req, req.params.id); if (!s) return bad(res, 'مش موجود', 404);
  for (const k of ['students']) db[k] = db[k].filter(x => x.id !== s.id);
  for (const k of ['attendance', 'payments', 'grades']) db[k] = db[k].filter(x => x.studentId !== s.id);
  save(); res.json({ ok: true });
});
app.get('/api/students/:id/report', staff, (req, res) => {
  const s = own('students', req, req.params.id); if (!s) return bad(res, 'مش موجود', 404);
  res.json(studentReport(s));
});

// ----- الحضور والغياب -----
app.get('/api/attendance', staff, (req, res) => {
  const { date, groupId } = req.query;
  res.json(db.attendance.filter(a => a.teacherId === req.teacherId && (!date || a.date === date) && (!groupId || a.groupId === groupId)));
});
app.post('/api/attendance', staff, (req, res) => {
  const { date, groupId, records } = req.body || {};
  if (!date || !Array.isArray(records)) return bad(res, 'بيانات ناقصة');
  for (const r of records) {
    if (!['present', 'absent', 'late'].includes(r.status)) continue;
    const s = own('students', req, r.studentId); if (!s) continue;
    const ex = db.attendance.find(a => a.studentId === s.id && a.date === date);
    if (ex) { ex.status = r.status; ex.groupId = groupId || s.groupId; }
    else db.attendance.push({ id: uid(), teacherId: req.teacherId, studentId: s.id, groupId: groupId || s.groupId, date, status: r.status, by: req.account?.name });
  }
  save(); res.json({ ok: true });
});

// ----- المدفوعات -----
app.get('/api/payments', staff, (req, res) => {
  const { month } = req.query;
  res.json(db.payments.filter(p => p.teacherId === req.teacherId && (!month || p.month === month))
    .sort((a, b) => b.date.localeCompare(a.date)));
});
app.post('/api/payments', staff, (req, res) => {
  const b = req.body || {};
  const s = own('students', req, b.studentId); if (!s) return bad(res, 'اختار طالب');
  const amount = num(b.amount); if (!amount || amount <= 0) return bad(res, 'اكتب المبلغ');
  const p = { id: uid(), teacherId: req.teacherId, studentId: s.id, studentName: s.name, amount,
    month: b.month || thisMonth(), date: b.date || today(), note: b.note || '', by: req.account?.name };
  db.payments.push(p); save(); res.json(p);
});
app.delete('/api/payments/:id', staff, (req, res) => {
  if (!own('payments', req, req.params.id)) return bad(res, 'مش موجود', 404);
  db.payments = db.payments.filter(x => x.id !== req.params.id); save(); res.json({ ok: true });
});

// ----- المصاريف -----
app.get('/api/expenses', staff, (req, res) => {
  const { month } = req.query;
  res.json(db.expenses.filter(e => e.teacherId === req.teacherId && (!month || e.date.startsWith(month)))
    .sort((a, b) => b.date.localeCompare(a.date)));
});
app.post('/api/expenses', staff, (req, res) => {
  const b = req.body || {};
  const amount = num(b.amount);
  if (!b.title?.trim() || !amount) return bad(res, 'اكتب البند والمبلغ');
  const e = { id: uid(), teacherId: req.teacherId, title: b.title.trim(), category: b.category || 'أخرى', amount, date: b.date || today(), by: req.account?.name };
  db.expenses.push(e); save(); res.json(e);
});
app.delete('/api/expenses/:id', staff, (req, res) => {
  if (!own('expenses', req, req.params.id)) return bad(res, 'مش موجود', 404);
  db.expenses = db.expenses.filter(x => x.id !== req.params.id); save(); res.json({ ok: true });
});

// ----- الدرجات: امتحانات وتسميع -----
app.get('/api/grades', staff, (req, res) => {
  const { studentId, type, groupId } = req.query;
  res.json(db.grades.filter(g => g.teacherId === req.teacherId && (!studentId || g.studentId === studentId)
    && (!type || g.type === type) && (!groupId || g.groupId === groupId)).sort((a, b) => b.date.localeCompare(a.date)));
});
app.post('/api/grades', staff, (req, res) => {
  const { type, title, max, date, groupId, records } = req.body || {};
  if (!['exam', 'recitation'].includes(type) || !title?.trim() || !num(max) || !Array.isArray(records))
    return bad(res, 'اكتب النوع والعنوان والدرجة النهائية');
  let n = 0;
  for (const r of records) {
    const s = own('students', req, r.studentId); const score = num(r.score);
    if (!s || score === null) continue;
    db.grades.push({ id: uid(), teacherId: req.teacherId, studentId: s.id, groupId: groupId || s.groupId, type,
      title: title.trim(), score, max: num(max), date: date || today(), note: r.note || '', by: req.account?.name });
    n++;
  }
  save(); res.json({ ok: true, saved: n });
});
app.delete('/api/grades/:id', staff, (req, res) => {
  if (!own('grades', req, req.params.id)) return bad(res, 'مش موجود', 404);
  db.grades = db.grades.filter(x => x.id !== req.params.id); save(); res.json({ ok: true });
});

// ----- السكرتارية (المدرس بس) -----
app.get('/api/staff', teacherOnly, (req, res) => {
  res.json(db.accounts.filter(a => a.teacherId === req.teacherId && a.role === 'secretary').map(a => pick(a, ['id', 'name', 'phone'])));
});
app.post('/api/staff', teacherOnly, (req, res) => {
  const { name, phone, password } = req.body || {};
  const count = db.accounts.filter(a => a.teacherId === req.teacherId && a.role === 'secretary').length;
  if (!req.plan.secretaries) return bad(res, 'باقتك مفيهاش سكرتارية — المدرس بيعمل كل حاجة. رقّي الباقة لو محتاج');
  if (count >= req.plan.secretaries) return bad(res, `باقتك بتسمح بـ ${req.plan.secretaries} سكرتير بس`);
  if (!name?.trim() || !normPhone(phone) || String(password || '').length < 6) return bad(res, 'الاسم والرقم وباسورد 6 حروف');
  if (db.accounts.some(a => normPhone(a.phone) === normPhone(phone))) return bad(res, 'الرقم ده متسجل قبل كده');
  const a = { id: uid(), teacherId: req.teacherId, role: 'secretary', name: name.trim(), phone: normPhone(phone), pass: hashPass(password) };
  db.accounts.push(a); save(); res.json(pick(a, ['id', 'name', 'phone']));
});
app.delete('/api/staff/:id', teacherOnly, (req, res) => {
  const a = db.accounts.find(x => x.id === req.params.id && x.teacherId === req.teacherId && x.role === 'secretary');
  if (!a) return bad(res, 'مش موجود', 404);
  db.accounts = db.accounts.filter(x => x.id !== a.id);
  db.sessions = db.sessions.filter(s => s.accountId !== a.id);
  save(); res.json({ ok: true });
});

// ----- إحصائيات الداشبورد -----
app.get('/api/stats', staff, (req, res) => {
  const tid = req.teacherId;
  const students = db.students.filter(s => s.teacherId === tid);
  const groups = db.groups.filter(g => g.teacherId === tid);
  const att = db.attendance.filter(a => a.teacherId === tid);
  const pays = db.payments.filter(p => p.teacherId === tid);
  const exps = db.expenses.filter(e => e.teacherId === tid);
  const m = thisMonth();

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
    const rows = att.filter(a => a.date === d);
    days.push({ date: d, present: rows.filter(a => a.status !== 'absent').length, absent: rows.filter(a => a.status === 'absent').length });
  }
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - i);
    const k = dt.toISOString().slice(0, 7);
    months.push({ month: k, income: pays.filter(p => p.month === k).reduce((x, p) => x + p.amount, 0),
      expenses: exps.filter(e => e.date.startsWith(k)).reduce((x, e) => x + e.amount, 0) });
  }
  const last30 = att.filter(a => a.date >= new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10));
  const paidIds = new Set(pays.filter(p => p.month === m).map(p => p.studentId));
  const groupStats = groups.map(g => {
    const gs = students.filter(s => s.groupId === g.id);
    const ga = last30.filter(a => a.groupId === g.id);
    return { id: g.id, name: g.name, schedule: g.schedule, students: gs.length,
      attendanceRate: ga.length ? Math.round((ga.filter(a => a.status !== 'absent').length / ga.length) * 100) : null,
      paid: gs.filter(s => paidIds.has(s.id)).length };
  });
  // طلاب محتاجين متابعة: غياب كتير أو درجات واطية
  const watch = students.map(s => {
    const r = studentReport(s);
    const reasons = [];
    if (r.attendance.total >= 3 && r.attendance.rate < 70) reasons.push(`حضور ${r.attendance.rate}%`);
    if (r.grades.examAvg !== null && r.grades.examAvg < 50) reasons.push(`امتحانات ${r.grades.examAvg}%`);
    if (r.grades.recitationAvg !== null && r.grades.recitationAvg < 50) reasons.push(`تسميع ${r.grades.recitationAvg}%`);
    if (!r.payments.paidThisMonth) reasons.push('مدفعش الشهر');
    return { id: s.id, name: s.name, reasons };
  }).filter(x => x.reasons.length >= 2).slice(0, 10);

  res.json({
    totals: {
      students: students.length, groups: groups.length,
      attendanceRate: last30.length ? Math.round((last30.filter(a => a.status !== 'absent').length / last30.length) * 100) : null,
      incomeMonth: months.at(-1).income, expensesMonth: months.at(-1).expenses,
      paidThisMonth: paidIds.size, unpaidThisMonth: students.length - students.filter(s => paidIds.has(s.id)).length,
    },
    days, months, groupStats, watch,
  });
});

// ----- الذكاء الاصطناعي للمدرس -----
const SYSTEM_TEACHER = (t) => `أنت "مساعد حصّة" — مساعد تربوي ذكي لمدرس مصري اسمه ${t.name}${t.subject ? ' (مادة ' + t.subject + ')' : ''}.
مهمتك تساعد المدرس يفهم طلابه: مستواهم، انتظامهم، نقاط قوتهم وضعفهم، وإزاي يطورهم.
- اتكلم بالعامية المصرية بشكل واضح ومحترم ومنظم (عناوين صغيرة ونقاط).
- اعتمد على البيانات اللي قدامك بس، ولو البيانات قليلة قول كده ومتألفش أرقام.
- اقترح خطوات عملية ومحددة (مثلاً: تسميع إضافي، تواصل مع ولي الأمر، تقسيم الطالب لمجموعة تقوية).
- ممنوع تشخيص طبي أو نفسي؛ لو في مؤشر مقلق انصح بالتواصل مع الأهل أو مختص.`;

function teacherContext(req, studentId, groupId) {
  const tid = req.teacherId;
  if (studentId) {
    const s = own('students', req, studentId);
    if (s) return 'بيانات الطالب المختار:\n' + reportText(studentReport(s));
  }
  let students = db.students.filter(s => s.teacherId === tid);
  let header = 'ملخص كل الطلاب';
  if (groupId) {
    const g = own('groups', req, groupId);
    if (g) { students = students.filter(s => s.groupId === g.id); header = `ملخص مجموعة "${g.name}" (${g.schedule || ''})`; }
  }
  const rows = students.slice(0, 200).map(s => {
    const r = studentReport(s);
    return `- ${s.name} [${r.group?.name || 'بدون مجموعة'}]: حضور ${r.attendance.rate ?? '-'}% (غياب ${r.attendance.absent})، امتحانات ${r.grades.examAvg ?? '-'}%، تسميع ${r.grades.recitationAvg ?? '-'}%، دفع الشهر: ${r.payments.paidThisMonth ? 'نعم' : 'لا'}${s.notes ? '، ملاحظة: ' + s.notes : ''}`;
  });
  const groups = db.groups.filter(g => g.teacherId === tid).map(g => `${g.name} (${g.schedule || '-'}، ${g.fee || 0} ج.م)`).join('، ');
  return `المجموعات: ${groups || 'لا يوجد'}\n${header} (${students.length} طالب):\n${rows.join('\n') || 'لا يوجد طلاب'}`;
}

function needAi(level) {
  return (req, res, next) => {
    const ai = req.plan.ai;
    if (!ai || (level === 'full' && ai !== 'full')) return bad(res, 'الذكاء الاصطناعي مش في باقتك — رقّي لباقة فيها AI', 403);
    next();
  };
}

app.post('/api/ai/chat', teacherOnly, needAi('teacher'), async (req, res) => {
  const { message, history = [], studentId, groupId } = req.body || {};
  if (!message?.trim()) return bad(res, 'اكتب سؤالك');
  try {
    const ctx = teacherContext(req, studentId, groupId);
    const msgs = [
      { role: 'user', text: `البيانات الحالية من المنصة (تاريخ النهارده ${today()}):\n${ctx}` },
      { role: 'assistant', text: 'تمام، قريت البيانات. اسألني.' },
      ...history.slice(-10).map(h => ({ role: h.role, text: String(h.text).slice(0, 4000) })),
      { role: 'user', text: message.slice(0, 4000) },
    ];
    res.json({ reply: await askGemini({ system: SYSTEM_TEACHER(req.teacher), messages: msgs }) });
  } catch (e) { bad(res, e.message, 503); }
});

app.post('/api/ai/student/:id', teacherOnly, needAi('teacher'), async (req, res) => {
  const s = own('students', req, req.params.id); if (!s) return bad(res, 'مش موجود', 404);
  try {
    const reply = await askGemini({
      system: SYSTEM_TEACHER(req.teacher),
      messages: [{ role: 'user', text: `حلل الطالب ده تحليل كامل للمدرس:
1) مستواه العام وانتظامه  2) نقاط القوة  3) نقاط الضعف والمؤشرات المقلقة  4) خطة تطوير عملية للأسابيع الجاية  5) رسالة مقترحة يبعتها المدرس لولي الأمر.

${reportText(studentReport(s))}` }],
    });
    res.json({ reply });
  } catch (e) { bad(res, e.message, 503); }
});

// ----- بوابة ولي الأمر -----
function parentOnly(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const s = token && db.sessions.find(x => x.token === token && x.exp > Date.now() && x.role === 'parent');
  if (!s || !s.parentPhone) return bad(res, 'سجّل دخول الأول', 401);
  req.children = parentChildren(s.parentPhone);
  if (!req.children.length) return bad(res, 'مفيش طلاب متاحين على الرقم ده دلوقتي', 403);
  next();
}

function childView({ s, t, plan }) {
  const r = studentReport(s);
  const out = {
    id: s.id, level: plan.parents, ai: plan.ai === 'full',
    teacher: { name: t.name, subject: t.subject },
    student: pick(s, ['name', 'code', 'school']),
    group: r.group ? { name: r.group.name, schedule: db.groups.find(g => g.id === r.group.id)?.schedule } : null,
    attendance: r.attendance,
    payments: { list: r.payments.list.map(p => pick(p, ['amount', 'month', 'date'])), total: r.payments.total, paidThisMonth: r.payments.paidThisMonth },
  };
  if (plan.parents === 'full') out.grades = r.grades;
  return out;
}

app.get('/api/parent/children', parentOnly, (req, res) => {
  res.json({ children: req.children.map(childView) });
});

const SYSTEM_PARENT = `أنت "مساعد حصّة" لولي أمر عنده ولد أو أكتر بيدرسوا مع مدرسين على المنصة.
مهمتك تساعد ولي الأمر يفهم ولاده: مستواهم، انتظامهم، وإزاي يدعمهم ويطورهم في البيت.
- اتكلم بالعامية المصرية بلطف وتشجيع ومن غير لوم، ونظم الكلام في نقاط.
- اعتمد على بيانات ولاده اللي قدامك بس، ومتتكلمش عن أي طالب تاني.
- لو في أكتر من ولد، قارن بلطف من غير ما تقلل من حد، واقترح لكل واحد اللي يناسبه.
- اقترح خطوات بسيطة يقدر ولي الأمر يعملها (روتين مذاكرة، تشجيع، متابعة التسميع، التواصل مع المدرس).
- ممنوع تشخيص طبي أو نفسي؛ لو في مؤشر مقلق انصح بالتواصل مع المدرس أو مختص.`;

app.post('/api/parent/ai', parentOnly, async (req, res) => {
  const { message, history = [], studentId } = req.body || {};
  // الذكاء الاصطناعي متاح بس للولاد اللي مدرسينهم في باقة فيها AI لولي الأمر
  let kids = req.children.filter(c => c.plan.ai === 'full');
  if (studentId) kids = kids.filter(c => c.s.id === studentId);
  if (!kids.length) return bad(res, 'المساعد الذكي مش متاح للطالب ده — المدرس محتاج باقة الذكي AI', 403);
  const q = message?.trim() || 'حلل مستوى ولادي وقولي أفهمهم إزاي وأطورهم إزاي';
  const data = kids.map(c => `المدرس: ${c.t.name}${c.t.subject ? ' (' + c.t.subject + ')' : ''}\n${reportText(studentReport(c.s))}`).join('\n\n---\n\n');
  try {
    const reply = await askGemini({
      system: SYSTEM_PARENT,
      messages: [
        { role: 'user', text: `بيانات ${kids.length > 1 ? 'ولادي' : 'ابني'} من المنصة (النهارده ${today()}):\n${data}` },
        { role: 'assistant', text: 'تمام، شفت البيانات. تحب تعرف إيه؟' },
        ...history.slice(-10).map(h => ({ role: h.role, text: String(h.text).slice(0, 4000) })),
        { role: 'user', text: q.slice(0, 4000) },
      ],
    });
    res.json({ reply });
  } catch (e) { bad(res, e.message, 503); }
});

app.use('/api', (_req, res) => bad(res, 'مش موجود', 404));

export default app;

if (!process.env.VERCEL) {
  const PORT = +process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`حصّة شغالة على http://localhost:${PORT}`);
    if (!aiConfigured()) console.warn('تنبيه: مفيش GEMINI_API_KEYS في .env — الذكاء الاصطناعي مش هيشتغل');
    if (!fs.existsSync(CODES_FILE)) console.warn(`تنبيه: ملف الأكواد مش موجود: ${CODES_FILE}`);
  });
}
