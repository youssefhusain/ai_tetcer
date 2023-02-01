// داشبورد المدرس والسكرتارية
let ME = null, GROUPS = [], STUDENTS = [];
const charts = [];
const $view = document.getElementById('view');
const C = { brand: '#0f766e', brand2: '#14b8a6', accent: '#6d28d9', ok: '#16a34a', warn: '#d97706', bad: '#dc2626', grid: '#e4e8f0' };
if (window.Chart) { Chart.defaults.font.family = 'Cairo'; Chart.defaults.color = '#66708a'; }

function chart(canvas, cfg) {
  const c = new Chart(canvas, { ...cfg, options: { responsive: true, maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom', rtl: true, textDirection: 'rtl', labels: { boxWidth: 12 } }, tooltip: { rtl: true, textDirection: 'rtl' } }, ...cfg.options } });
  charts.push(c); return c;
}

const isTeacher = () => ME.role === 'teacher';
const hasAi = () => isTeacher() && !!ME.plan.ai;

const ROUTES = [
  { id: 'dashboard', label: 'الرئيسية', icon: '📊', show: () => true },
  { id: 'groups', label: 'المجموعات', icon: '👥', show: () => true },
  { id: 'students', label: 'الطلاب', icon: '🎓', show: () => true },
  { id: 'attendance', label: 'الحضور والغياب', icon: '✅', show: () => true },
  { id: 'payments', label: 'المدفوعات', icon: '💵', show: () => true },
  { id: 'expenses', label: 'المصاريف', icon: '🧾', show: () => true },
  { id: 'grades', label: 'الامتحانات والتسميع', icon: '📝', show: () => true },
  { id: 'ai', label: 'المساعد الذكي', icon: '🤖', show: () => isTeacher() },
  { id: 'staff', label: 'السكرتارية', icon: '🗂️', show: () => isTeacher() },
  { id: 'subscription', label: 'الاشتراك', icon: '⭐', show: () => isTeacher() },
];

async function boot() {
  if (!getToken()) return (location.href = '/#login');
  try { ME = await api('/me'); } catch { setToken(null); return (location.href = '/#login'); }
  if (ME.role === 'parent') return (location.href = '/parent.html');
  document.getElementById('nav').innerHTML = ROUTES.filter(r => r.show()).map(r =>
    `<a href="#${r.id}" data-r="${r.id}">${r.icon} ${r.label}${r.id === 'ai' && !ME.plan.ai ? ' 🔒' : ''}${r.id === 'staff' && !ME.plan.secretaries ? ' 🔒' : ''}</a>`).join('');
  document.getElementById('who').innerHTML = `<div><b>${esc(ME.name)}</b></div>
    <div>${isTeacher() ? 'مدرس' : 'سكرتارية — أ/ ' + esc(ME.teacher.name)}</div>
    <div class="small">باقة: ${esc(ME.plan.name)}</div>
    <a href="#" onclick="logout();return false" style="color:#fca5a5">تسجيل خروج</a>`;
  const b = document.getElementById('banner');
  if (ME.daysLeft <= 0) b.innerHTML = `<div class="banner bad">الاشتراك خلص — ${isTeacher() ? '<a href="#subscription">جدّد بكود تفعيل</a>' : 'كلّم المدرس يجدد الاشتراك'}</div>`;
  else if (ME.daysLeft <= 5) b.innerHTML = `<div class="banner warn">باقي ${ME.daysLeft} يوم على نهاية الاشتراك</div>`;
  window.onhashchange = route; route();
}

async function logout() { try { await api('/logout', { method: 'POST' }); } catch {} setToken(null); location.href = '/'; }

async function refreshLists() {
  [GROUPS, STUDENTS] = await Promise.all([api('/groups'), api('/students')]);
}

async function route() {
  charts.splice(0).forEach(c => c.destroy());
  document.getElementById('side').classList.remove('open');
  document.getElementById('topActions').innerHTML = '';
  let [id, arg] = (location.hash.slice(1) || 'dashboard').split('/');
  if (ME.daysLeft <= 0 && isTeacher()) id = 'subscription';
  if (!isTeacher() && ['ai', 'staff', 'subscription'].includes(id)) id = 'dashboard';
  const base = { group: 'groups', student: 'students' }[id] || id;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === base));
  const fn = VIEWS[id] || VIEWS.dashboard;
  document.getElementById('title').textContent = (ROUTES.find(r => r.id === base) || {}).label || '';
  $view.innerHTML = '<div class="empty">جاري التحميل...</div>';
  try { await refreshLists(); await fn(arg); }
  catch (e) { $view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
}

const groupOpts = (sel = '', all = false) => (all ? '<option value="">كل المجموعات</option>' : '<option value="">بدون مجموعة</option>')
  + GROUPS.map(g => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
const groupName = id => GROUPS.find(g => g.id === id)?.name || '—';
const studentOpts = (list = STUDENTS) => list.map(s => `<option value="${s.id}">${esc(s.name)} — ${esc(groupName(s.groupId))}</option>`).join('');

const VIEWS = {
  // ------------------------------------------------ الرئيسية
  async dashboard() {
    const s = await api('/stats');
    const t = s.totals;
    $view.innerHTML = `
      ${ME.plan.key === 'solo' || ME.plan.key === 'solo_ai' ? '<div class="banner warn" style="background:var(--brand-soft);color:var(--brand)">النظام البسيط: إنت بتقوم بدور المدرس والسكرتارية من نفس الحساب.</div>' : ''}
      <div class="grid g4">
        <div class="card kpi"><div class="l">الطلاب</div><div class="v">${t.students}</div><div class="small muted">${ME.plan.maxStudents ? 'من ' + ME.plan.maxStudents : 'غير محدود'}</div></div>
        <div class="card kpi"><div class="l">نسبة الحضور (30 يوم)</div><div class="v">${t.attendanceRate ?? '—'}${t.attendanceRate !== null ? '%' : ''}</div></div>
        <div class="card kpi"><div class="l">دخل الشهر</div><div class="v">${money(t.incomeMonth)}</div><div class="small muted">${t.paidThisMonth} دفعوا · ${t.unpaidThisMonth} لسه</div></div>
        <div class="card kpi"><div class="l">صافي الشهر</div><div class="v" style="color:${t.incomeMonth - t.expensesMonth >= 0 ? C.ok : C.bad}">${money(t.incomeMonth - t.expensesMonth)}</div><div class="small muted">مصاريف ${money(t.expensesMonth)}</div></div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h4>الحضور آخر 14 يوم</h4><div class="chart-box"><canvas id="cAtt"></canvas></div></div>
        <div class="card"><h4>الدخل والمصاريف (6 شهور)</h4><div class="chart-box"><canvas id="cMoney"></canvas></div></div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h4>المجموعات — اختار مجموعة تشوف كل تفاصيلها</h4>
          ${s.groupStats.length ? `<div class="table-wrap"><table><tr><th>المجموعة</th><th>الطلاب</th><th>الحضور</th><th>دفعوا الشهر</th></tr>
          ${s.groupStats.map(g => `<tr class="click" onclick="location.hash='group/${g.id}'"><td><b>${esc(g.name)}</b><div class="small muted">${esc(g.schedule)}</div></td><td>${g.students}</td><td>${pctBadge(g.attendanceRate)}</td><td>${g.paid}/${g.students}</td></tr>`).join('')}</table></div>`
          : '<div class="empty">مفيش مجموعات لسه — <a href="#groups">أضف مجموعة</a></div>'}
        </div>
        <div class="card"><h4>⚠️ طلاب محتاجين متابعة</h4>
          ${s.watch.length ? s.watch.map(w => `<div class="att-row click" style="cursor:pointer" onclick="location.hash='student/${w.id}'"><b>${esc(w.name)}</b><span>${w.reasons.map(r => `<span class="badge bad">${esc(r)}</span>`).join(' ')}</span></div>`).join('')
          : '<div class="empty">كله تمام 👌</div>'}
        </div>
      </div>`;
    chart(document.getElementById('cAtt'), { type: 'bar', data: {
      labels: s.days.map(d => d.date.slice(5)),
      datasets: [{ label: 'حاضر', data: s.days.map(d => d.present), backgroundColor: C.brand2, borderRadius: 4 },
                 { label: 'غايب', data: s.days.map(d => d.absent), backgroundColor: C.bad, borderRadius: 4 }] },
      options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } } });
    chart(document.getElementById('cMoney'), { type: 'bar', data: {
      labels: s.months.map(m => m.month),
      datasets: [{ label: 'الدخل', data: s.months.map(m => m.income), backgroundColor: C.brand, borderRadius: 4 },
                 { label: 'المصاريف', data: s.months.map(m => m.expenses), backgroundColor: C.warn, borderRadius: 4 }] },
      options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } } });
  },

  // ------------------------------------------------ المجموعات
  async groups() {
    $view.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h4>إضافة مجموعة</h4>
        <form id="fG" class="row">
          <div><label>اسم المجموعة</label><input name="name" required placeholder="مثلاً: تالتة ثانوي - السبت"></div>
          <div><label>المواعيد</label><input name="schedule" placeholder="سبت وتلات 4 العصر"></div>
          <div><label>الصف</label><input name="grade"></div>
          <div><label>الاشتراك الشهري (ج.م)</label><input name="fee" type="number" min="0"></div>
          <button class="btn">إضافة</button>
        </form></div>
      <div class="grid g3">${GROUPS.map(g => `
        <div class="card"><h3>${esc(g.name)}</h3>
          <div class="muted small">${esc(g.schedule || 'بدون مواعيد')} ${g.grade ? '· ' + esc(g.grade) : ''}</div>
          <p>${g.students} طالب · ${money(g.fee)} شهرياً</p>
          <div class="row"><a class="btn sm" href="#group/${g.id}">افتح المجموعة</a>
          ${isTeacher() ? `<button class="btn danger sm" onclick="delGroup('${g.id}')">مسح</button>` : ''}</div>
        </div>`).join('') || '<div class="card empty">مفيش مجموعات لسه</div>'}</div>`;
    const f = document.getElementById('fG');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      await api('/groups', { method: 'POST', body: formData(f) }); toast('اتضافت المجموعة'); route(); }); };
  },

  async group(id) {
    const o = await api(`/groups/${id}/overview`);
    document.getElementById('title').textContent = 'مجموعة: ' + o.group.name;
    const paid = o.students.filter(s => s.paidThisMonth).length;
    const rates = o.students.map(s => s.attendanceRate).filter(v => v !== null);
    const exams = o.students.map(s => s.examAvg).filter(v => v !== null);
    const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
    $view.innerHTML = `
      <div class="grid g4">
        <div class="card kpi"><div class="l">الطلاب</div><div class="v">${o.students.length}</div></div>
        <div class="card kpi"><div class="l">متوسط الحضور</div><div class="v">${avg(rates) ?? '—'}${avg(rates) !== null ? '%' : ''}</div></div>
        <div class="card kpi"><div class="l">متوسط الامتحانات</div><div class="v">${avg(exams) ?? '—'}${avg(exams) !== null ? '%' : ''}</div></div>
        <div class="card kpi"><div class="l">دفعوا الشهر</div><div class="v">${paid}/${o.students.length}</div><div class="small muted">${money(paid * (o.group.fee || 0))} من ${money(o.students.length * (o.group.fee || 0))}</div></div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h4>الحضور في آخر الحصص</h4><div class="chart-box"><canvas id="cS"></canvas></div></div>
        <div class="card"><h4>مستوى الطلاب (متوسط الامتحانات)</h4><div class="chart-box"><canvas id="cL"></canvas></div></div>
      </div>
      ${hasAi() ? `<div class="card" style="margin-top:14px"><div class="row" style="align-items:center"><h4 style="margin:0">🤖 تحليل المجموعة بالذكاء الاصطناعي</h4>
        <button class="btn accent sm" id="aiG">حلل المجموعة</button></div><div id="aiGOut"></div></div>` : ''}
      <div class="card" style="margin-top:14px"><h4>طلاب المجموعة</h4><div class="table-wrap"><table>
        <tr><th>الطالب</th><th>الحضور</th><th>الغياب</th><th>امتحانات</th><th>تسميع</th><th>دفع الشهر</th></tr>
        ${o.students.map(s => `<tr class="click" onclick="location.hash='student/${s.id}'"><td><b>${esc(s.name)}</b> <span class="small muted">${s.code}</span></td>
          <td>${pctBadge(s.attendanceRate)}</td><td>${s.absent}</td><td>${pctBadge(s.examAvg)}</td><td>${pctBadge(s.recitationAvg)}</td>
          <td>${s.paidThisMonth ? '<span class="badge ok">دفع</span>' : '<span class="badge bad">لسه</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">مفيش طلاب</td></tr>'}
      </table></div></div>`;
    chart(document.getElementById('cS'), { type: 'line', data: { labels: o.sessions.map(x => x.date.slice(5)),
      datasets: [{ label: 'حاضر', data: o.sessions.map(x => x.present + x.late), borderColor: C.brand, backgroundColor: C.brand2 + '33', fill: true, tension: .3 },
                 { label: 'غايب', data: o.sessions.map(x => x.absent), borderColor: C.bad, tension: .3 }] },
      options: { scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
    const buckets = [0, 0, 0, 0];
    exams.forEach(v => buckets[v >= 85 ? 0 : v >= 65 ? 1 : v >= 50 ? 2 : 3]++);
    chart(document.getElementById('cL'), { type: 'doughnut', data: { labels: ['ممتاز 85%+', 'جيد 65-84%', 'مقبول 50-64%', 'ضعيف أقل من 50%'],
      datasets: [{ data: buckets, backgroundColor: [C.ok, C.brand2, C.warn, C.bad] }] } });
    document.getElementById('aiG')?.addEventListener('click', e => withBusy(e.target, async () => {
      const r = await api('/ai/chat', { method: 'POST', body: { groupId: id, message: 'حلل المجموعة دي: المستوى العام، أكتر طلاب محتاجين اهتمام وليه، الطلاب المتفوقين، واقترح خطة للمجموعة.' } });
      document.getElementById('aiGOut').innerHTML = `<div class="ai-out" style="margin-top:10px">${md(r.reply)}</div>`;
    }));
  },

  // ------------------------------------------------ الطلاب
  async students() {
    document.getElementById('topActions').innerHTML = `<button class="btn" onclick="studentForm()">+ طالب جديد</button>`;
    $view.innerHTML = `<div class="card">
      <div class="row" style="margin-bottom:10px"><div><input id="q" placeholder="🔍 دوّر بالاسم أو الكود أو الرقم"></div><div><select id="fg">${groupOpts('', true)}</select></div></div>
      <div class="table-wrap"><table id="tS"></table></div></div>`;
    const draw = () => {
      const q = document.getElementById('q').value.trim(), g = document.getElementById('fg').value;
      const list = STUDENTS.filter(s => (!g || s.groupId === g) && (!q || [s.name, s.code, s.phone, s.parentPhone].join(' ').includes(q)));
      document.getElementById('tS').innerHTML = `<tr><th>الاسم</th><th>الكود</th><th>المجموعة</th><th>موبايل ولي الأمر</th><th>الشهر</th><th></th></tr>` +
        (list.map(s => `<tr class="click" onclick="location.hash='student/${s.id}'"><td><b>${esc(s.name)}</b></td><td>${s.code}</td><td>${esc(groupName(s.groupId))}</td>
          <td>${esc(s.parentPhone || '—')}</td><td>${s.paidThisMonth ? '<span class="badge ok">دفع</span>' : '<span class="badge bad">لسه</span>'}</td>
          <td><button class="btn soft sm" onclick="event.stopPropagation();studentForm('${s.id}')">تعديل</button></td></tr>`).join('')
          || '<tr><td colspan="6" class="empty">مفيش طلاب</td></tr>');
    };
    document.getElementById('q').oninput = draw; document.getElementById('fg').onchange = draw; draw();
  },

  async student(id) {
    const r = await api(`/students/${id}/report`);
    const s = r.student;
    document.getElementById('title').textContent = s.name;
    document.getElementById('topActions').innerHTML = `<button class="btn soft" onclick="studentForm('${s.id}')">تعديل</button>`;
    $view.innerHTML = `
      <div class="grid g4">
        <div class="card kpi"><div class="l">نسبة الحضور</div><div class="v">${r.attendance.rate ?? '—'}${r.attendance.rate !== null ? '%' : ''}</div><div class="small muted">${r.attendance.absent} غياب من ${r.attendance.total}</div></div>
        <div class="card kpi"><div class="l">متوسط الامتحانات</div><div class="v">${r.grades.examAvg ?? '—'}${r.grades.examAvg !== null ? '%' : ''}</div></div>
        <div class="card kpi"><div class="l">متوسط التسميع</div><div class="v">${r.grades.recitationAvg ?? '—'}${r.grades.recitationAvg !== null ? '%' : ''}</div></div>
        <div class="card kpi"><div class="l">المدفوع</div><div class="v">${money(r.payments.total)}</div><div class="small">${r.payments.paidThisMonth ? '<span class="badge ok">دفع الشهر</span>' : '<span class="badge bad">لسه مدفعش الشهر</span>'}</div></div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h4>بيانات الطالب</h4>
          <p>المجموعة: <b>${esc(r.group?.name || '—')}</b><br>كود الطالب: <b>${s.code}</b><br>
          موبايل الطالب: ${esc(s.phone || '—')}<br>موبايل ولي الأمر: ${esc(s.parentPhone || '—')}<br>المدرسة: ${esc(s.school || '—')}<br>ملاحظات: ${esc(s.notes || '—')}</p>
          ${ME.plan.parents ? `<p class="small muted">${s.parentPhone ? `ولي الأمر يدخل من <b>${location.origin}/parent.html</b> برقم موبايله بس (<b>${esc(s.parentPhone)}</b>) ويشوف كل ولاده.` : 'اكتب موبايل ولي الأمر عشان يقدر يدخل يتابع.'}</p>` : ''}
          ${s.parentPhone ? `<a class="btn wa sm" target="_blank" rel="noopener" href="${waLink('20' + s.parentPhone.replace(/\D/g, '').replace(/^0/, ''), `ولي أمر الطالب ${s.name}، ده تقرير مختصر: حضور ${r.attendance.rate ?? '-'}%، امتحانات ${r.grades.examAvg ?? '-'}%، تسميع ${r.grades.recitationAvg ?? '-'}%.`)}">راسل ولي الأمر واتساب</a>` : ''}
        </div>
        <div class="card"><h4>الدرجات عبر الوقت</h4><div class="chart-box"><canvas id="cG"></canvas></div></div>
      </div>
      ${isTeacher() ? `<div class="card" style="margin-top:14px">
        <div class="row" style="align-items:center"><h4 style="margin:0">🤖 فهم الطالب بالذكاء الاصطناعي</h4>
        ${hasAi() ? `<button class="btn accent sm" id="aiS">حلل الطالب</button><button class="btn soft sm" onclick="location.hash='ai';setTimeout(()=>{document.getElementById('aiStudent').value='${s.id}'},300)">اسأل عنه</button>`
        : `<a class="btn soft sm" href="#subscription">🔒 متاح في باقات الذكاء الاصطناعي</a>`}</div><div id="aiSOut"></div></div>` : ''}
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h4>سجل الحضور</h4><div class="table-wrap" style="max-height:300px;overflow:auto"><table>
          ${r.attendance.list.slice().reverse().map(a => `<tr><td>${a.date}</td><td>${{ present: '<span class="badge ok">حاضر</span>', late: '<span class="badge warn">متأخر</span>', absent: '<span class="badge bad">غايب</span>' }[a.status]}</td></tr>`).join('') || '<tr><td class="empty">مفيش</td></tr>'}</table></div></div>
        <div class="card"><h4>الدرجات</h4><div class="table-wrap" style="max-height:300px;overflow:auto"><table>
          ${r.grades.list.slice().reverse().map(g => `<tr><td>${g.date}</td><td>${g.type === 'exam' ? 'امتحان' : 'تسميع'}: ${esc(g.title)}</td><td>${g.score}/${g.max}</td><td>${pctBadge(g.pct)}</td></tr>`).join('') || '<tr><td class="empty">مفيش</td></tr>'}</table></div></div>
      </div>
      <div class="card" style="margin-top:14px"><h4>المدفوعات</h4><table>
        ${r.payments.list.map(p => `<tr><td>${p.date}</td><td>شهر ${p.month}</td><td>${money(p.amount)}</td><td class="small muted">${esc(p.note)}</td></tr>`).join('') || '<tr><td class="empty">مفيش</td></tr>'}</table></div>
      <div style="margin-top:14px"><button class="btn danger sm" onclick="delStudent('${s.id}')">مسح الطالب نهائياً</button></div>`;
    const ex = r.grades.list.filter(g => g.type === 'exam'), rc = r.grades.list.filter(g => g.type === 'recitation');
    const labels = [...new Set(r.grades.list.map(g => g.date))].sort();
    const series = arr => labels.map(d => { const g = arr.find(x => x.date === d); return g ? g.pct : null; });
    chart(document.getElementById('cG'), { type: 'line', data: { labels,
      datasets: [{ label: 'امتحانات %', data: series(ex), borderColor: C.brand, spanGaps: true, tension: .3 },
                 { label: 'تسميع %', data: series(rc), borderColor: C.accent, spanGaps: true, tension: .3 }] },
      options: { scales: { y: { min: 0, max: 100 } } } });
    document.getElementById('aiS')?.addEventListener('click', e => withBusy(e.target, async () => {
      const a = await api(`/ai/student/${id}`, { method: 'POST' });
      document.getElementById('aiSOut').innerHTML = `<div class="ai-out" style="margin-top:10px">${md(a.reply)}</div>`;
    }));
  },

  // ------------------------------------------------ الحضور
  async attendance() {
    $view.innerHTML = `<div class="card">
      <div class="row"><div><label>المجموعة</label><select id="ag">${GROUPS.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></div>
      <div><label>التاريخ</label><input type="date" id="ad" value="${todayStr()}"></div>
      <button class="btn soft" id="allP">الكل حاضر</button></div>
      <div id="aList" style="margin-top:12px"></div>
      <button class="btn" id="aSave" style="margin-top:12px">حفظ الحضور</button></div>`;
    if (!GROUPS.length) { $view.innerHTML = '<div class="card empty">أضف مجموعة الأول من <a href="#groups">المجموعات</a></div>'; return; }
    const load = async () => {
      const g = document.getElementById('ag').value, d = document.getElementById('ad').value;
      const existing = await api(`/attendance?date=${d}`);
      const list = STUDENTS.filter(s => s.groupId === g);
      document.getElementById('aList').innerHTML = list.map(s => {
        const st = existing.find(a => a.studentId === s.id)?.status || '';
        return `<div class="att-row" data-id="${s.id}"><b>${esc(s.name)}</b><div class="seg">
          ${[['present', 'حاضر'], ['late', 'متأخر'], ['absent', 'غايب']].map(([v, l]) => `<button type="button" data-v="${v}" class="${st === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
      }).join('') || '<div class="empty">مفيش طلاب في المجموعة دي</div>';
      document.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
        b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
    };
    document.getElementById('ag').onchange = load; document.getElementById('ad').onchange = load;
    document.getElementById('allP').onclick = () => document.querySelectorAll('.seg').forEach(sg =>
      sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === 'present')));
    document.getElementById('aSave').onclick = e => withBusy(e.target, async () => {
      const records = [...document.querySelectorAll('.att-row')].map(r => ({ studentId: r.dataset.id, status: r.querySelector('button.on')?.dataset.v })).filter(r => r.status);
      if (!records.length) return toast('حدد حضور الطلاب الأول', true);
      await api('/attendance', { method: 'POST', body: { date: document.getElementById('ad').value, groupId: document.getElementById('ag').value, records } });
      toast(`اتسجل حضور ${records.length} طالب ✔️`);
    });
    load();
  },

  // ------------------------------------------------ المدفوعات
  async payments() {
    $view.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h4>تسجيل دفع</h4><form id="fP" class="row">
        <div><label>الطالب</label><select name="studentId" id="pStu" required>${studentOpts()}</select></div>
        <div><label>المبلغ</label><input name="amount" id="pAmt" type="number" min="1" required></div>
        <div><label>عن شهر</label><input name="month" type="month" value="${monthStr()}"></div>
        <div><label>ملاحظة</label><input name="note"></div><button class="btn">تسجيل</button></form></div>
      <div class="card"><div class="row" style="align-items:center"><h4 style="margin:0">مدفوعات شهر</h4><div><input type="month" id="pm" value="${monthStr()}"></div></div>
        <div id="pSum" style="margin:10px 0"></div><div class="table-wrap"><table id="tP"></table></div></div>`;
    const setFee = () => { const s = STUDENTS.find(x => x.id === document.getElementById('pStu').value);
      const g = GROUPS.find(x => x.id === s?.groupId); if (g?.fee) document.getElementById('pAmt').value = g.fee; };
    document.getElementById('pStu').onchange = setFee; setFee();
    const load = async () => {
      const m = document.getElementById('pm').value;
      const list = await api(`/payments?month=${m}`);
      const paidIds = new Set(list.map(p => p.studentId));
      const unpaid = STUDENTS.filter(s => !paidIds.has(s.id));
      document.getElementById('pSum').innerHTML = `<span class="badge ok">الإجمالي ${money(list.reduce((x, p) => x + p.amount, 0))}</span>
        <span class="badge">${paidIds.size} دفعوا</span> <span class="badge bad">${unpaid.length} لسه</span>
        ${unpaid.length ? `<details style="margin-top:8px"><summary class="small">مين لسه مدفعش؟</summary><p class="small">${unpaid.map(s => esc(s.name)).join('، ')}</p></details>` : ''}`;
      document.getElementById('tP').innerHTML = '<tr><th>التاريخ</th><th>الطالب</th><th>المبلغ</th><th>ملاحظة</th><th>سجّله</th><th></th></tr>' +
        (list.map(p => `<tr><td>${p.date}</td><td>${esc(STUDENTS.find(s => s.id === p.studentId)?.name || p.studentName)}</td><td>${money(p.amount)}</td><td class="small">${esc(p.note)}</td><td class="small muted">${esc(p.by || '')}</td>
          <td><button class="btn danger sm" onclick="delItem('payments','${p.id}')">مسح</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">مفيش مدفوعات</td></tr>');
    };
    document.getElementById('pm').onchange = load; load();
    const f = document.getElementById('fP');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      await api('/payments', { method: 'POST', body: formData(f) }); toast('اتسجل الدفع ✔️'); load(); }); };
  },

  // ------------------------------------------------ المصاريف
  async expenses() {
    $view.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h4>إضافة مصروف</h4><form id="fE" class="row">
        <div><label>البند</label><input name="title" required placeholder="إيجار القاعة، مذكرات، طباعة..."></div>
        <div><label>النوع</label><select name="category">${['إيجار', 'مذكرات وطباعة', 'مرتبات', 'أدوات', 'أخرى'].map(c => `<option>${c}</option>`).join('')}</select></div>
        <div><label>المبلغ</label><input name="amount" type="number" min="1" required></div>
        <div><label>التاريخ</label><input name="date" type="date" value="${todayStr()}"></div><button class="btn">إضافة</button></form></div>
      <div class="grid g2"><div class="card"><div class="row" style="align-items:center"><h4 style="margin:0">مصاريف شهر</h4><div><input type="month" id="em" value="${monthStr()}"></div></div>
        <div id="eSum" style="margin:10px 0"></div><div class="table-wrap"><table id="tE"></table></div></div>
        <div class="card"><h4>توزيع المصاريف</h4><div class="chart-box"><canvas id="cE"></canvas></div></div></div>`;
    let pie;
    const load = async () => {
      const list = await api(`/expenses?month=${document.getElementById('em').value}`);
      document.getElementById('eSum').innerHTML = `<span class="badge warn">الإجمالي ${money(list.reduce((x, e) => x + e.amount, 0))}</span>`;
      document.getElementById('tE').innerHTML = '<tr><th>التاريخ</th><th>البند</th><th>النوع</th><th>المبلغ</th><th></th></tr>' +
        (list.map(e => `<tr><td>${e.date}</td><td>${esc(e.title)}</td><td>${esc(e.category)}</td><td>${money(e.amount)}</td>
          <td><button class="btn danger sm" onclick="delItem('expenses','${e.id}')">مسح</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">مفيش مصاريف</td></tr>');
      const by = {}; list.forEach(e => by[e.category] = (by[e.category] || 0) + e.amount);
      pie?.destroy();
      pie = chart(document.getElementById('cE'), { type: 'doughnut', data: { labels: Object.keys(by),
        datasets: [{ data: Object.values(by), backgroundColor: [C.brand, C.accent, C.warn, C.brand2, C.bad] }] } });
    };
    document.getElementById('em').onchange = load; load();
    const f = document.getElementById('fE');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      await api('/expenses', { method: 'POST', body: formData(f) }); toast('اتضاف المصروف'); f.reset(); load(); }); };
  },

  // ------------------------------------------------ الامتحانات والتسميع
  async grades() {
    if (!GROUPS.length) { $view.innerHTML = '<div class="card empty">أضف مجموعة الأول من <a href="#groups">المجموعات</a></div>'; return; }
    $view.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h4>رصد درجات</h4>
        <div class="row"><div><label>النوع</label><select id="gt"><option value="exam">امتحان</option><option value="recitation">تسميع</option></select></div>
        <div><label>المجموعة</label><select id="gg">${GROUPS.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></div>
        <div><label>العنوان</label><input id="gti" placeholder="امتحان الفصل الأول / تسميع الدرس 3"></div>
        <div><label>الدرجة النهائية</label><input id="gm" type="number" min="1" value="20"></div>
        <div><label>التاريخ</label><input id="gd" type="date" value="${todayStr()}"></div></div>
        <div id="gList" style="margin-top:12px"></div><button class="btn" id="gSave" style="margin-top:12px">حفظ الدرجات</button></div>
      <div class="card"><h4>آخر الدرجات</h4><div class="table-wrap"><table id="tGr"></table></div></div>`;
    const drawInputs = () => {
      const list = STUDENTS.filter(s => s.groupId === document.getElementById('gg').value);
      document.getElementById('gList').innerHTML = list.map(s => `<div class="att-row" data-id="${s.id}"><b style="flex:1">${esc(s.name)}</b>
        <input type="number" step="0.5" min="0" placeholder="الدرجة" style="max-width:110px"><input placeholder="ملاحظة (اختياري)" style="max-width:220px"></div>`).join('')
        || '<div class="empty">مفيش طلاب في المجموعة دي</div>';
    };
    const loadRecent = async () => {
      const list = (await api('/grades')).slice(0, 40);
      document.getElementById('tGr').innerHTML = '<tr><th>التاريخ</th><th>الطالب</th><th>النوع</th><th>الدرجة</th><th></th></tr>' +
        (list.map(g => `<tr><td>${g.date}</td><td>${esc(STUDENTS.find(s => s.id === g.studentId)?.name || '')}</td><td>${g.type === 'exam' ? 'امتحان' : 'تسميع'}: ${esc(g.title)}</td>
          <td>${g.score}/${g.max} ${pctBadge(Math.round(g.score / g.max * 100))}</td><td><button class="btn danger sm" onclick="delItem('grades','${g.id}')">مسح</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">مفيش درجات</td></tr>');
    };
    document.getElementById('gg').onchange = drawInputs; drawInputs(); loadRecent();
    document.getElementById('gSave').onclick = e => withBusy(e.target, async () => {
      const records = [...document.querySelectorAll('#gList .att-row')].map(r => { const [sc, nt] = r.querySelectorAll('input');
        return { studentId: r.dataset.id, score: sc.value, note: nt.value }; }).filter(r => r.score !== '');
      const max = +document.getElementById('gm').value;
      if (records.some(r => +r.score > max)) return toast('في درجة أكبر من الدرجة النهائية', true);
      const res = await api('/grades', { method: 'POST', body: { type: document.getElementById('gt').value, groupId: document.getElementById('gg').value,
        title: document.getElementById('gti').value, max, date: document.getElementById('gd').value, records } });
      toast(`اتحفظت ${res.saved} درجة ✔️`); drawInputs(); loadRecent();
    });
  },

  // ------------------------------------------------ المساعد الذكي
  async ai() {
    if (!ME.plan.ai) {
      $view.innerHTML = `<div class="card empty"><h3>🤖 المساعد الذكي</h3><p>اسأل عن أي طالب، اعرف مين محتاج متابعة، وخد خطة تطوير لكل طالب.</p>
        <p>متاح في باقة <b>البسيط الذكي</b> و<b>الذكي AI</b>.</p><a class="btn accent" href="#subscription">رقّي باقتك</a></div>`; return;
    }
    $view.innerHTML = `<div class="card chat">
      <div class="row" style="margin-bottom:8px"><div><label>اسأل عن</label><select id="aiStudent"><option value="">كل الطلاب</option>${studentOpts()}</select></div>
      <div><label>أو مجموعة</label><select id="aiGroup">${groupOpts('', true)}</select></div></div>
      <div class="chips">${['مين أكتر طلاب محتاجين متابعة وليه؟', 'مين المتفوقين؟', 'حلل الطالب ده وقولي أطوره إزاي', 'اكتبلي رسالة لولي الأمر', 'مين بيغيب كتير؟'].map(q => `<button class="chip">${q}</button>`).join('')}</div>
      <div class="msgs" id="msgs"><div class="msg assistant">أهلاً أ/ ${esc(ME.teacher.name)} 👋 أنا مساعدك. اسألني عن أي طالب أو أي مجموعة وأنا هحللهالك من بيانات الحضور والدرجات والمدفوعات.</div></div>
      <form id="fAi"><input id="aiQ" placeholder="اكتب سؤالك..." autocomplete="off"><button class="btn accent">إرسال</button></form></div>
      ${ME.aiReady ? '' : '<div class="banner bad" style="margin-top:10px">مفاتيح Gemini مش متظبطة في السيرفر</div>'}`;
    const history = [];
    const box = document.getElementById('msgs');
    const add = (role, text) => { const d = document.createElement('div'); d.className = 'msg ' + role; d.innerHTML = role === 'assistant' ? md(text) : esc(text); box.appendChild(d); box.scrollTop = box.scrollHeight; return d; };
    const send = async q => {
      if (!q.trim()) return;
      add('user', q); const wait = add('assistant', '... بيفكر');
      try {
        const r = await api('/ai/chat', { method: 'POST', body: { message: q, history, studentId: document.getElementById('aiStudent').value, groupId: document.getElementById('aiGroup').value } });
        wait.innerHTML = md(r.reply); history.push({ role: 'user', text: q }, { role: 'assistant', text: r.reply });
      } catch (e) { wait.innerHTML = '⚠️ ' + esc(e.message); }
      box.scrollTop = box.scrollHeight;
    };
    document.querySelectorAll('.chip').forEach(c => c.onclick = () => send(c.textContent));
    const f = document.getElementById('fAi');
    f.onsubmit = e => { e.preventDefault(); const q = document.getElementById('aiQ').value; document.getElementById('aiQ').value = ''; send(q); };
  },

  // ------------------------------------------------ السكرتارية
  async staff() {
    if (!ME.plan.secretaries) {
      $view.innerHTML = `<div class="card empty"><h3>إنت على النظام البسيط</h3><p>في الباقة دي إنت بتقوم بدور المدرس والسكرتارية بنفسك — كل الصفحات مفتوحة ليك.</p>
        <p>لو عايز تضيف سكرتارية رقّي لباقة <b>المدرس + السكرتارية</b> أو أعلى.</p><a class="btn" href="#subscription">رقّي باقتك</a></div>`; return;
    }
    const list = await api('/staff');
    $view.innerHTML = `
      <div class="card" style="margin-bottom:14px"><h4>إضافة سكرتير (${list.length}/${ME.plan.secretaries})</h4>
        <p class="small muted">السكرتارية بتدخل من نفس صفحة الدخول برقمها والباسورد، وبتقدر تضيف طلاب وتسجل حضور ومدفوعات ومصاريف ودرجات — من غير ما تشوف الذكاء الاصطناعي أو الاشتراك.</p>
        <form id="fSt" class="row"><div><label>الاسم</label><input name="name" required></div><div><label>رقم الموبايل</label><input name="phone" required></div>
        <div><label>الباسورد</label><input name="password" type="password" minlength="6" required></div><button class="btn">إضافة</button></form></div>
      <div class="card"><table><tr><th>الاسم</th><th>الموبايل</th><th></th></tr>
        ${list.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.phone)}</td><td><button class="btn danger sm" onclick="delItem('staff','${a.id}')">مسح</button></td></tr>`).join('') || '<tr><td colspan="3" class="empty">مفيش سكرتارية لسه</td></tr>'}</table></div>`;
    const f = document.getElementById('fSt');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      await api('/staff', { method: 'POST', body: formData(f) }); toast('اتضاف السكرتير'); route(); }); };
  },

  // ------------------------------------------------ الاشتراك
  async subscription() {
    const { plans, whatsapp } = await api('/plans');
    $view.innerHTML = `
      <div class="grid g2">
        <div class="card"><h4>اشتراكك الحالي</h4>
          <p>الباقة: <b>${esc(ME.plan.name)}</b> (${ME.plan.price} ج.م / شهر)<br>
          ينتهي في: <b>${new Date(ME.subEnd).toLocaleDateString('ar-EG')}</b> — ${ME.daysLeft > 0 ? `باقي <b>${ME.daysLeft}</b> يوم` : '<span class="badge bad">منتهي</span>'}</p>
          <a class="btn wa" target="_blank" rel="noopener" href="${waLink(whatsapp, `السلام عليكم، أنا أ/ ${ME.teacher.name} (${ME.teacher.phone}) عايز أجدد اشتراكي في منصة حصّة`)}">جدد عن طريق واتساب</a></div>
        <div class="card"><h4>عندك كود تفعيل؟</h4><form id="fR">
          <div class="field"><label>الكود</label><input name="code" required></div>
          <div class="field"><label>الباقة</label><select name="plan">${plans.map(p => `<option value="${p.key}" ${p.key === ME.plan.key ? 'selected' : ''}>${esc(p.name)} — ${p.price} ج.م</option>`).join('')}</select></div>
          <button class="btn">تفعيل (+30 يوم)</button></form></div>
      </div>
      <div class="card" style="margin-top:14px"><h4>كل الباقات</h4><div class="table-wrap"><table>
        <tr><th>الباقة</th><th>شهري</th><th>سنوي</th><th>الطلاب</th><th>سكرتارية</th><th>أولياء الأمور</th><th>AI</th><th></th></tr>
        ${plans.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${p.price}</td><td>${p.annualPrice}</td><td>${p.maxStudents || '∞'}</td><td>${p.secretaries || '—'}</td>
          <td>${p.parents === 'full' ? 'كاملة' : p.parents === 'basic' ? 'أساسية' : '—'}</td><td>${p.ai === 'full' ? 'مدرس + ولي أمر' : p.ai ? 'مدرس' : '—'}</td>
          <td><a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(whatsapp, `السلام عليكم، أنا أ/ ${ME.teacher.name} عايز أشترك في باقة "${p.name}" (${p.price} ج.م)`)}">اطلب</a></td></tr>`).join('')}
      </table></div></div>`;
    const f = document.getElementById('fR');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      await api('/subscription/redeem', { method: 'POST', body: formData(f) });
      toast('اتفعّل الاشتراك ✔️'); ME = await api('/me'); location.hash = 'dashboard'; location.reload(); }); };
  },
};

// ---------------- عمليات مشتركة
function studentForm(id) {
  const s = STUDENTS.find(x => x.id === id) || {};
  modal(id ? 'تعديل طالب' : 'طالب جديد', `<form>
    <div class="field"><label>الاسم</label><input name="name" value="${esc(s.name)}" required></div>
    <div class="row"><div class="field"><label>موبايل الطالب</label><input name="phone" value="${esc(s.phone)}"></div>
    <div class="field"><label>موبايل ولي الأمر</label><input name="parentPhone" value="${esc(s.parentPhone)}"></div></div>
    <div class="row"><div class="field"><label>المجموعة</label><select name="groupId">${groupOpts(s.groupId)}</select></div>
    <div class="field"><label>المدرسة</label><input name="school" value="${esc(s.school)}"></div></div>
    <div class="field"><label>ملاحظات</label><textarea name="notes" rows="2">${esc(s.notes)}</textarea></div>
    <button class="btn" style="width:100%">حفظ</button></form>`, (m, close) => {
    const f = m.querySelector('form');
    f.onsubmit = e => { e.preventDefault(); withBusy(f.querySelector('button'), async () => {
      const body = formData(f); if (!body.groupId) body.groupId = null;
      const r = await api(id ? `/students/${id}` : '/students', { method: id ? 'PUT' : 'POST', body });
      close(); toast(id ? 'اتحفظ' : `اتضاف الطالب — كوده ${r.code}`); route(); }); };
  });
}
async function delItem(kind, id) {
  if (!confirm('متأكد إنك عايز تمسح؟')) return;
  try { await api(`/${kind}/${id}`, { method: 'DELETE' }); toast('اتمسح'); route(); } catch (e) { toast(e.message, true); }
}
async function delGroup(id) { await delItem('groups', id); }
async function delStudent(id) {
  if (!confirm('هيتمسح الطالب وكل حضوره ودرجاته ومدفوعاته. متأكد؟')) return;
  try { await api(`/students/${id}`, { method: 'DELETE' }); toast('اتمسح'); location.hash = 'students'; } catch (e) { toast(e.message, true); }
}

boot();
