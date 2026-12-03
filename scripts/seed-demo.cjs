/* eslint-disable @typescript-eslint/no-require-imports */
/*
 * BIG LOCAL DEMO SEED — The Elite Centre (center-kasme)
 *
 * Usage (local only):
 *   node --env-file=.env scripts/seed-demo.cjs            # refuse if data exists
 *   node --env-file=.env scripts/seed-demo.cjs --reset    # wipe demo data first
 *
 * Safety: refuses to run against any DATABASE_URL whose host is not local.
 *
 * Creates: teachers, levels, specialties, groups + sessions, students (+accounts),
 * enrollments, monthly invoices with lines, mixed payments (paid / partial /
 * unpaid / late), attendance, teacher attendance, notifications, audit logs,
 * registration periods.
 */
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const bcrypt = require("bcryptjs");

const RESET = process.argv.includes("--reset");

const databaseUrl = process.env.DATABASE_URL || "";
if (!databaseUrl) {
  console.error("DATABASE_URL is not set (run with --env-file=.env)");
  process.exit(1);
}
let dbHost = "";
try {
  dbHost = new URL(databaseUrl).hostname;
} catch {
  console.error("Invalid DATABASE_URL");
  process.exit(1);
}
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(dbHost)) {
  console.error(`REFUSING: DATABASE_URL host is "${dbHost}" (not local). This seed is local-only.`);
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

// ─── date / random helpers ─────────────────────────────────────────────────
const DAY = 86_400_000;
const now = new Date();
const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const rnd = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (arr) => arr[rnd(0, arr.length - 1)];
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const startOfDayUtc = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const monthStart = (d) => utc(d.getUTCFullYear(), d.getUTCMonth(), 1);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

const addMonthsClamped = (date, n) => {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + n;
  const day = date.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return utc(y, m, Math.min(day, last));
};
const monthlyDueDate = (start, month) =>
  utc(month.getUTCFullYear(), month.getUTCMonth(), Math.min(start.getUTCDate(), daysInMonth(month.getUTCFullYear(), month.getUTCMonth())));
const cycleAt = (anchor, index) => {
  const start = addMonthsClamped(anchor, index);
  const end = addMonthsClamped(anchor, index + 1);
  const month = monthStart(start);
  return { index, start, end, month, dueDate: monthlyDueDate(anchor, month) };
};
const cycleIndexForDate = (anchor, date) => {
  let i = (date.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (date.getUTCMonth() - anchor.getUTCMonth());
  if (date.getTime() < addMonthsClamped(anchor, i).getTime()) i -= 1;
  return i;
};
const monthKey = (d) => d.toISOString().slice(0, 7);

async function createManyBatched(model, data, batchSize = 1000) {
  for (let i = 0; i < data.length; i += batchSize) {
    await db[model].createMany({ data: data.slice(i, i + batchSize) });
  }
}
async function createManyReturnBatched(model, data, select, batchSize = 1000) {
  const out = [];
  for (let i = 0; i < data.length; i += batchSize) {
    const rows = await db[model].createManyAndReturn({ data: data.slice(i, i + batchSize), select });
    out.push(...rows);
  }
  return out;
}

// ─── reference data ────────────────────────────────────────────────────────
const FIRST_NAMES = [
  "Youssef", "Hamza", "Aya", "Salma", "Mohamed", "Fatima Zahra", "Omar", "Lina", "Adam", "Ghita",
  "Anas", "Sara", "Ilyas", "Nisrine", "Reda", "Soukaina", "Amine", "Hajar", "Ayoub", "Meryem",
  "Bilal", "Chaimae", "Zakaria", "Rim", "Aymane", "Kawtar", "Mehdi", "Asmae", "Yassine", "Imane",
  "Karim", "Oumaima", "Nabil", "Hanane", "Samir", "Khadija", "Rachid", "Zineb", "Driss", "Ikram",
  "El Mehdi", "Wissal", "Abdelilah", "Houda", "Marouane", "Naima", "Hicham", "Salima", "Said", "Ilham",
];
const LAST_NAMES = [
  "El Amrani", "Bennani", "Alaoui", "Idrissi", "El Fassi", "Berrada", "Chraibi", "El Mansouri", "Bouazza", "Tazi",
  "Lahlou", "Sekkat", "Ouazzani", "El Khattabi", "Bennis", "Zeroual", "Hafidi", "El Gharbi", "Ait Ali", "Bouzid",
  "Naciri", "El Ouafi", "Sabri", "Moutaouakil", "Kabbaj", "Benjelloun", "El Hachimi", "Ziani", "Fadili", "Belkacem",
  "Tahiri", "Rifai", "Moujahid", "Errahmani", "El Idrissi", "Chakiri", "Benslimane", "Aknin", "El Malki", "Kadiri",
];
const TEACHER_NAMES = [
  "Sara El Amrani", "Karim Bennani", "Imane Alaoui", "Yassine Idrissi", "Hajar El Fassi", "Mehdi Berrada",
  "Nisrine Chraibi", "Omar El Mansouri", "Kawtar Bouazza", "Anas Tazi", "Salma Lahlou", "Reda Sekkat",
  "Aya Ouazzani", "Bilal El Khattabi", "Rim Bennis", "Amine Zeroual",
];
const LANGS = [
  { name: "Anglais", color: "#2563eb" },
  { name: "Allemand", color: "#d97706" },
  { name: "Français", color: "#dc2626" },
  { name: "Espagnol", color: "#ea580c" },
  { name: "Italien", color: "#16a34a" },
  { name: "Préparation Concours", color: "#7c3aed" },
];
const LEVELS = [
  { name: "A1", order: 1 },
  { name: "A2", order: 2 },
  { name: "B1", order: 3 },
  { name: "B2", order: 4 },
  { name: "C1", order: 5 },
];
const FEES = { A1: 300, A2: 320, B1: 350, B2: 380, C1: 420 };
const TIME_SLOTS = [
  ["09:00", "10:30"],
  ["10:45", "12:15"],
  ["14:00", "15:30"],
  ["16:00", "17:30"],
  ["18:00", "19:30"],
];

// ─── reset / guard ─────────────────────────────────────────────────────────
async function wipeDemoData() {
  console.log("Wiping existing data (school/admin preserved)...");
  await db.$transaction([
    db.payment.deleteMany(),
    db.invoiceLine.deleteMany(),
    db.invoice.deleteMany(),
    db.attendance.deleteMany(),
    db.teacherAttendance.deleteMany(),
    db.enrollment.deleteMany(),
    db.student.deleteMany(),
    db.notification.deleteMany(),
    db.auditLog.deleteMany(),
    db.session.deleteMany(),
    db.group.deleteMany(),
    db.specialty.deleteMany(),
    db.level.deleteMany(),
    db.registrationPeriod.deleteMany(),
    db.user.deleteMany({ where: { role: { in: ["TEACHER", "STUDENT"] } } }),
  ]);
}

async function main() {
  const school = await db.school.findFirst({ select: { id: true, name: true } });
  if (!school) throw new Error("No school found. Run `npm run db:bootstrap` first.");
  const admin = await db.user.findFirst({ where: { role: "ADMIN", schoolId: school.id }, select: { id: true, email: true } });
  if (!admin) throw new Error("No admin found. Run `npm run db:bootstrap` first.");
  const schoolId = school.id;

  console.log(`School: #${schoolId} ${school.name} | admin: ${admin.email} | DB host: ${dbHost}`);

  if (RESET) {
    await wipeDemoData();
  } else if ((await db.student.count()) > 0) {
    throw new Error("Database already contains students. Re-run with --reset to rebuild the demo dataset.");
  }

  // ── teachers ─────────────────────────────────────────────────────────────
  const teacherHash = await bcrypt.hash("Enseignant123!", 10);
  const teachers = [];
  for (let i = 0; i < TEACHER_NAMES.length; i++) {
    const name = TEACHER_NAMES[i];
    const user = await db.user.create({
      data: {
        schoolId,
        name,
        email: `prof${i + 1}@exemple.ma`,
        phone: `06${rnd(10_000_000, 99_999_999)}`,
        password: teacherHash,
        role: "TEACHER",
      },
      select: { id: true },
    });
    teachers.push({ id: user.id, name });
  }
  console.log(`Teachers: ${teachers.length}`);

  // ── levels / specialties ─────────────────────────────────────────────────
  const levels = [];
  for (const lvl of LEVELS) {
    levels.push(await db.level.create({ data: { schoolId, name: lvl.name, order: lvl.order }, select: { id: true, name: true } }));
  }
  const specialties = [];
  for (const lang of LANGS) {
    specialties.push(
      await db.specialty.create({ data: { schoolId, name: lang.name, color: lang.color }, select: { id: true, name: true } }),
    );
  }
  const levelByName = new Map(levels.map((l) => [l.name, l]));
  const specByName = new Map(specialties.map((s) => [s.name, s]));
  console.log(`Levels: ${levels.length} | specialties: ${specialties.length}`);

  // ── groups + weekly sessions ─────────────────────────────────────────────
  const groups = [];
  let groupSeq = 0;
  const addGroup = async (specName, levelName, name, kind, monthlyFee, capacity) => {
    const g = await db.group.create({
      data: {
        schoolId,
        specialtyId: specByName.get(specName).id,
        levelId: levelByName.get(levelName).id,
        teacherId: teachers[groupSeq % teachers.length].id,
        name,
        kind,
        monthlyFee,
        capacity,
        active: true,
      },
      select: { id: true, name: true, monthlyFee: true, capacity: true },
    });
    const d1 = (groupSeq % 6) + 1;
    let d2 = ((groupSeq + 2) % 6) + 1;
    if (d2 === d1) d2 = (d1 % 6) + 1;
    const slot = TIME_SLOTS[groupSeq % TIME_SLOTS.length];
    const room = `Salle ${(groupSeq % 8) + 1}`;
    await db.session.createMany({
      data: [
        { groupId: g.id, dayOfWeek: d1, startTime: slot[0], endTime: slot[1], room },
        { groupId: g.id, dayOfWeek: d2, startTime: slot[0], endTime: slot[1], room },
      ],
    });
    groups.push({
      id: g.id,
      name: g.name,
      monthlyFee: Number(g.monthlyFee),
      capacity: g.capacity ?? 24,
      count: 0,
      days: [d1, d2],
    });
    groupSeq++;
  };

  for (const lang of LANGS.slice(0, 5)) {
    for (const lvl of LEVELS) {
      await addGroup(lang.name, lvl.name, `${lang.name} ${lvl.name}`, "REGULAR", FEES[lvl.name] + rnd(-10, 20), 24);
    }
  }
  const concours = [
    ["Prépa Concours – Médecine", "B2"],
    ["Prépa Concours – ENSA", "B2"],
    ["Prépa Concours – ENSAM", "C1"],
    ["Prépa Concours – Architecture", "C1"],
  ];
  for (const [name, levelName] of concours) {
    await addGroup("Préparation Concours", levelName, name, "CONCOURS", 500, 30);
  }
  console.log(`Groups: ${groups.length} (with ${groups.length * 2} weekly sessions)`);

  // ── students (+ optional login accounts) ─────────────────────────────────
  const studentHash = await bcrypt.hash("Etudiant123!", 10);
  const students = [];
  const TOTAL_STUDENTS = 480;
  for (let i = 0; i < TOTAL_STUDENTS; i++) {
    const firstName = FIRST_NAMES[i % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(i * 7 + 3) % LAST_NAMES.length];
    const fullName = `${firstName} ${lastName}`;
    const bucket = i % 100;
    let status = "ACTIVE";
    let archived = false;
    if (bucket >= 92) {
      status = "PENDING";
    } else if (bucket >= 86) {
      status = "INACTIVE";
      archived = bucket >= 89;
    } else if (bucket < 4 && i >= 10) {
      archived = true; // archived active students (historical)
    }

    const hasAccount = i < 3 || Math.random() < 0.7;
    let userId = null;
    if (hasAccount) {
      const u = await db.user.create({
        data: {
          schoolId,
          name: fullName,
          email: `etudiant${i + 1}@exemple.ma`,
          phone: `06${rnd(10_000_000, 99_999_999)}`,
          password: studentHash,
          role: "STUDENT",
        },
        select: { id: true },
      });
      userId = u.id;
    }

    const parentPhone = `06${rnd(10_000_000, 99_999_999)}`;
    const s = await db.student.create({
      data: {
        schoolId,
        userId,
        firstName,
        lastName,
        status,
        archived,
        parentName: `${pick(["M.", "Mme"])} ${lastName}`,
        parentPhone,
        parentEmail: Math.random() < 0.55 ? `parent${i + 1}@exemple.ma` : null,
        registeredAt: addDays(today, -rnd(30, 400)),
      },
      select: { id: true },
    });
    students.push({ id: s.id, firstName, lastName, status, archived, userId, index: i });
  }
  console.log(`Students: ${students.length} (${students.filter((s) => s.userId).length} with login accounts)`);

  // ── enrollments ──────────────────────────────────────────────────────────
  const candidates = students.filter((s) => s.status === "ACTIVE" && !s.archived);
  const enrollmentRows = [];
  for (const student of candidates) {
    const r = Math.random();
    const wanted = r < 0.6 ? 1 : r < 0.95 ? 2 : 3;
    const chosen = [];
    const pool = groups.filter((g) => g.count < g.capacity);
    for (let k = 0; k < wanted && pool.length > 0; k++) {
      const idx = rnd(0, pool.length - 1);
      const g = pool.splice(idx, 1)[0];
      if (chosen.some((c) => c.id === g.id)) continue;
      chosen.push(g);
    }
    if (!chosen.length) continue;
    chosen.forEach((g, pos) => {
      const startedAt = pos === 0 ? addDays(today, -rnd(25, 360)) : addDays(today, -rnd(10, 200));
      const stopped = Math.random() < 0.02;
      enrollmentRows.push({
        studentId: student.id,
        groupId: g.id,
        monthlyFee: Math.max(0, g.monthlyFee - (Math.random() < 0.1 ? 20 : 0)),
        status: stopped ? "STOPPED" : "ACTIVE",
        startedAt,
        stoppedAt: stopped ? addDays(startedAt, rnd(20, 100)) : null,
      });
      g.count++;
    });
  }
  const enrollmentCreates = await createManyReturnBatched(
    "enrollment",
    enrollmentRows,
    { id: true, studentId: true, groupId: true, startedAt: true, status: true, monthlyFee: true },
  );
  const enrollmentByKey = new Map(enrollmentCreates.map((e) => [`${e.studentId}:${e.groupId}`, e]));
  console.log(`Enrollments: ${enrollmentCreates.length}`);

  // attach enrollment ids to rows (same order is returned by createManyAndReturn)
  const enrollmentsByStudent = new Map();
  for (const row of enrollmentRows) {
    const created = enrollmentByKey.get(`${row.studentId}:${row.groupId}`);
    if (!created) continue;
    const list = enrollmentsByStudent.get(row.studentId) ?? [];
    list.push({
      id: created.id,
      groupId: row.groupId,
      groupName: groups.find((g) => g.id === row.groupId)?.name ?? "Groupe",
      monthlyFee: Number(row.monthlyFee),
      startedAt: row.startedAt,
      status: row.status,
    });
    enrollmentsByStudent.set(row.studentId, list);
  }

  // ── invoices plan ────────────────────────────────────────────────────────
  const studentProfile = new Map();
  for (const s of candidates) {
    const b = s.index % 100;
    studentProfile.set(s.id, b < 45 ? "A" : b < 65 ? "B" : b < 80 ? "C" : b < 90 ? "D" : "E");
  }
  const missingInvoiceStudents = new Set(candidates.filter((_, i) => i % 27 === 5).map((s) => s.id));

  const invoicePlans = [];
  for (const s of candidates) {
    const enrollments = enrollmentsByStudent.get(s.id) ?? [];
    if (!enrollments.length) continue;
    const activeEnrollments = enrollments.filter((e) => e.status === "ACTIVE");
    if (!activeEnrollments.length) continue;

    const anchor = new Date(Math.min(...enrollments.map((e) => startOfDayUtc(e.startedAt).getTime())));
    const currentIndex = cycleIndexForDate(anchor, today);
    if (currentIndex < 0) continue;
    const firstIndex = Math.max(0, currentIndex - 11);
    const profile = studentProfile.get(s.id) ?? "B";

    for (let index = firstIndex; index <= currentIndex; index++) {
      const cycle = cycleAt(anchor, index);
      const billable = activeEnrollments.filter((e) => e.startedAt.getTime() < cycle.end.getTime());
      if (!billable.length) continue;
      // Deliberately leave a few students without their 2 latest invoices (tests "missing invoices").
      if (missingInvoiceStudents.has(s.id) && index > currentIndex - 2) continue;
      invoicePlans.push({
        studentId: s.id,
        student: s,
        profile,
        age: currentIndex - index,
        cycle,
        lines: billable.map((e) => ({ enrollmentId: e.id, label: e.groupName, amount: e.monthlyFee })),
      });
    }
  }
  console.log(`Invoices planned: ${invoicePlans.length} (${missingInvoiceStudents.size} students kept with missing latest invoices)`);

  const invoiceCreates = await createManyReturnBatched(
    "invoice",
    invoicePlans.map((p) => ({
      studentId: p.studentId,
      month: p.cycle.month,
      periodStart: p.cycle.start,
      periodEnd: p.cycle.end,
      dueDate: p.cycle.dueDate,
    })),
    { id: true, studentId: true, month: true },
  );
  const invoiceIdByKey = new Map(invoiceCreates.map((i) => [`${i.studentId}:${i.month.getTime()}`, i.id]));
  for (const p of invoicePlans) {
    p.invoiceId = invoiceIdByKey.get(`${p.studentId}:${p.cycle.month.getTime()}`);
  }

  const lineData = [];
  for (const p of invoicePlans) {
    for (const l of p.lines) {
      lineData.push({ invoiceId: p.invoiceId, enrollmentId: l.enrollmentId, label: l.label, amount: l.amount });
    }
  }
  const lineCreates = await createManyReturnBatched(
    "invoiceLine",
    lineData,
    { id: true, invoiceId: true, enrollmentId: true },
  );
  const lineIdByKey = new Map(lineCreates.map((l) => [`${l.invoiceId}:${l.enrollmentId}`, l.id]));
  console.log(`Invoice lines: ${lineCreates.length}`);

  // ── payments (mixed) ─────────────────────────────────────────────────────
  const payments = [];
  let receiptSeq = 1;
  const receiptNo = (d) => `R-${d.getUTCFullYear()}-${String(receiptSeq++).padStart(5, "0")}`;
  const paymentFor = (p, lineId, amount, when) => {
    const method = Math.random() < 0.82 ? "CASH" : "TRANSFER";
    let paidAt = startOfDayUtc(when);
    if (paidAt.getTime() > today.getTime()) paidAt = addDays(today, -rnd(0, 3));
    const minDate = addDays(p.cycle.start, -7);
    if (paidAt.getTime() < minDate.getTime()) paidAt = minDate;
    payments.push({
      invoiceId: p.invoiceId,
      lineId,
      amount,
      method,
      paidAt,
      reference: method === "TRANSFER" ? `VIR-${rnd(10_000, 99_999)}` : null,
      receiptNo: receiptNo(paidAt),
    });
  };
  const delayByProfile = { A: 8, B: 18, C: 30, D: 75, E: 120 };

  for (const p of invoicePlans) {
    const due = p.lines.reduce((sum, l) => sum + l.amount, 0);
    if (due <= 0) continue;
    const roll = Math.random();
    let type = "none";
    switch (p.profile) {
      case "A":
        type = p.age === 0 && roll < 0.15 ? "none" : roll < 0.55 ? "full" : "split";
        break;
      case "B":
        if (p.age === 0) type = roll < 0.5 ? "none" : roll < 0.75 ? "partial" : "full";
        else type = roll < 0.9 ? "full" : "partial";
        break;
      case "C":
        type = roll < 0.55 ? "partial" : roll < 0.9 ? "full" : "none";
        break;
      case "D":
        if (p.age >= 3) type = roll < 0.15 ? "partial" : "none";
        else if (p.age >= 1) type = roll < 0.45 ? "partial" : roll < 0.55 ? "full" : "none";
        else type = roll < 0.3 ? "partial" : "none";
        break;
      default:
        type = roll < 0.08 ? "full" : "none";
    }
    const when = addDays(p.cycle.dueDate, rnd(-5, delayByProfile[p.profile] ?? 20));
    if (type === "full") {
      if (Math.random() < 0.6) {
        paymentFor(p, null, due, when);
      } else {
        for (const l of p.lines) {
          const lineId = lineIdByKey.get(`${p.invoiceId}:${l.enrollmentId}`);
          paymentFor(p, lineId ?? null, l.amount, when);
        }
      }
    } else if (type === "partial") {
      const amount = Math.max(1, Math.min(due - 1, Math.round(due * (0.35 + Math.random() * 0.35))));
      if (amount > 0 && amount < due) paymentFor(p, null, amount, when);
    }
  }
  await createManyBatched("payment", payments);
  console.log(`Payments: ${payments.length}`);

  // ── notifications for unpaid invoices (student accounts) ────────────────
  const paidByInvoice = new Map();
  for (const pay of payments) paidByInvoice.set(pay.invoiceId, (paidByInvoice.get(pay.invoiceId) ?? 0) + pay.amount);

  const notifications = [];
  for (const p of invoicePlans) {
    if (notifications.length >= 1500) break;
    if (!p.student.userId) continue;
    const due = p.lines.reduce((s, l) => s + l.amount, 0);
    const remaining = due - (paidByInvoice.get(p.invoiceId) ?? 0);
    if (remaining <= 0) continue;
    const createdAt = addDays(today, -rnd(0, 15));
    const read = Math.random() < 0.55;
    notifications.push({
      userId: p.student.userId,
      channel: "IN_APP",
      title: "Rappel de paiement",
      body: `Bonjour ${p.student.firstName}, votre facture ${monthKey(p.cycle.month)} n'est pas encore réglée. Reste à payer : ${Math.round(remaining)} DH. Merci de régulariser.`,
      createdAt,
      readAt: read ? addDays(createdAt, rnd(0, 5)) : null,
    });
  }
  await createManyBatched("notification", notifications);
  console.log(`Notifications: ${notifications.length}`);

  // ── attendance (last 8 weeks) ────────────────────────────────────────────
  const groupStudents = new Map();
  for (const [studentId, list] of enrollmentsByStudent) {
    for (const e of list) {
      const arr = groupStudents.get(e.groupId) ?? [];
      arr.push({ studentId, startedAt: e.startedAt });
      groupStudents.set(e.groupId, arr);
    }
  }
  const attendance = [];
  for (const g of groups) {
    const members = groupStudents.get(g.id) ?? [];
    if (!members.length) continue;
    for (let offset = 1; offset <= 56; offset++) {
      const date = addDays(today, -offset);
      const dow = date.getUTCDay();
      const appDow = dow === 0 ? 7 : dow;
      if (!g.days.includes(appDow)) continue;
      for (const m of members) {
        if (m.startedAt.getTime() > date.getTime()) continue;
        const roll = Math.random();
        const status = roll < 0.84 ? "PRESENT" : roll < 0.95 ? "ABSENT" : "LATE";
        attendance.push({
          groupId: g.id,
          studentId: m.studentId,
          date,
          status,
          note: status !== "PRESENT" && Math.random() < 0.3 ? pick(["Maladie", "Retard transport", "Rendez-vous", "Problème familial"]) : null,
        });
      }
    }
  }
  await createManyBatched("attendance", attendance, 2000);
  console.log(`Attendance records: ${attendance.length}`);

  // ── teacher attendance (last 6 weeks, weekdays) ─────────────────────────
  const teacherAttendance = [];
  for (const t of teachers) {
    for (let offset = 1; offset <= 42; offset++) {
      const date = addDays(today, -offset);
      const dow = date.getUTCDay();
      if (dow === 0 || dow === 6) continue;
      const roll = Math.random();
      teacherAttendance.push({
        schoolId,
        teacherId: t.id,
        date,
        status: roll < 0.92 ? "PRESENT" : roll < 0.97 ? "ABSENT" : "LATE",
        note: null,
        recordedById: admin.id,
      });
    }
  }
  await createManyBatched("teacherAttendance", teacherAttendance);
  console.log(`Teacher attendance records: ${teacherAttendance.length}`);

  // ── registration periods ─────────────────────────────────────────────────
  await db.registrationPeriod.createMany({
    data: [
      { schoolId, name: "Rentrée 2026-2027", startDate: addDays(today, -4 * 30), endDate: addDays(today, -2 * 30), closedAt: addDays(today, -2 * 30 - 3) },
      { schoolId, name: "Inscriptions Janvier 2027", startDate: addDays(today, -10), endDate: addDays(today, 21), closedAt: null },
      { schoolId, name: "Session d'été 2027", startDate: addDays(today, 40), endDate: addDays(today, 70), closedAt: null },
    ],
  });

  // ── audit logs ───────────────────────────────────────────────────────────
  const reminderLogs = [];
  for (const p of invoicePlans) {
    if (reminderLogs.length >= 60) break;
    if (!p.student.userId) continue;
    const due = p.lines.reduce((s, l) => s + l.amount, 0);
    if (due - (paidByInvoice.get(p.invoiceId) ?? 0) <= 0) continue;
    reminderLogs.push({
      schoolId,
      userId: admin.id,
      action: "REMINDER",
      entity: "Invoice",
      entityId: p.invoiceId,
      details: { studentId: p.studentId, month: monthKey(p.cycle.month) },
      createdAt: addDays(today, -rnd(0, 3)),
    });
  }
  await db.auditLog.createMany({
    data: [
      ...reminderLogs,
      { schoolId, userId: admin.id, action: "IMPORT", entity: "DemoData", entityId: null, details: { source: "scripts/seed-demo.cjs", students: students.length } },
    ],
  });

  // ── summary ──────────────────────────────────────────────────────────────
  const invoiceRows = await db.invoice.findMany({ select: { id: true, lines: { select: { amount: true } }, payments: { select: { amount: true } }, periodStart: true, dueDate: true } });
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let overdueCount = 0;
  let totalDue = 0;
  let totalPaid = 0;
  let totalRemaining = 0;
  let maxLate = 0;
  for (const inv of invoiceRows) {
    const due = inv.lines.reduce((s, l) => s + Number(l.amount), 0);
    const paid = inv.payments.reduce((s, p) => s + Number(p.amount), 0);
    const remaining = Math.max(0, due - paid);
    totalDue += due;
    totalPaid += paid;
    totalRemaining += remaining;
    if (paid <= 0) unpaidCount++;
    else if (paid < due) partialCount++;
    else paidCount++;
    if (remaining > 0) {
      const late = Math.max(0, Math.floor((today.getTime() - startOfDayUtc(inv.dueDate).getTime()) / DAY));
      if (late > 0) {
        overdueCount++;
        if (late > maxLate) maxLate = late;
      }
    }
  }

  const counts = {};
  for (const m of ["user", "student", "enrollment", "group", "invoice", "invoiceLine", "payment", "attendance", "teacherAttendance", "notification", "registrationPeriod"]) {
    counts[m] = await db[m].count();
  }

  console.log("\n================ DEMO DATASET READY ================");
  console.log(`Users: ${counts.user} | Students: ${counts.student} | Enrollments: ${counts.enrollment} | Groups: ${counts.group}`);
  console.log(`Invoices: ${counts.invoice} | Lines: ${counts.invoiceLine} | Payments: ${counts.payment}`);
  console.log(`Attendance: ${counts.attendance} | Teacher attendance: ${counts.teacherAttendance} | Notifications: ${counts.notification}`);
  console.log(`\nInvoice status: PAID ${paidCount} | PARTIAL ${partialCount} | UNPAID ${unpaidCount}`);
  console.log(`Overdue invoices: ${overdueCount} (max delay: ${maxLate} days)`);
  console.log(`Total due: ${Math.round(totalDue)} DH | paid: ${Math.round(totalPaid)} DH | remaining: ${Math.round(totalRemaining)} DH`);
  console.log("\nTest logins:");
  console.log("  Admin    : admin@exemple.ma        (password = ADMIN_PASSWORD in .env)");
  console.log("  Teacher  : prof1@exemple.ma        / Enseignant123!");
  console.log("  Student  : etudiant1@exemple.ma    / Etudiant123!");
  console.log("  Student  : etudiant2@exemple.ma    / Etudiant123!");
  console.log("====================================================");
}

main()
  .catch((error) => {
    console.error("\nSEED FAILED:", error.message);
    if (error.meta) console.error(error.meta);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
