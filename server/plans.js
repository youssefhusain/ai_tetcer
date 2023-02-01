// ============================================================
//  الباقات والأسعار — عدّل الأسعار من هنا بس
// ============================================================

export const WHATSAPP_NUMBER = '201551491614'; // 01551491614 بصيغة دولية
export const FREE_TRIAL_DAYS = 30;            // الشهر المجاني لأي حساب في أي باقة
export const PAID_PERIOD_DAYS = 30;           // مدة كل كود تفعيل
export const ANNUAL_MONTHS_CHARGED = 10;      // الاشتراك السنوي = تدفع 10 شهور وتاخد 12

// parents: false | 'basic' (حضور + مدفوعات) | 'full' (كل حاجة + رسومات)
// ai:      false | 'teacher' (للمدرس بس) | 'full' (للمدرس + ولي الأمر)
export const PLANS = {
  solo: {
    name: 'البسيط',
    price: 150,
    tagline: 'المدرس بيعمل كل حاجة بنفسه: تدريس + سكرتارية',
    maxStudents: 100,
    secretaries: 0,
    parents: false,
    ai: false,
  },
  team: {
    name: 'المدرس + السكرتارية',
    price: 200,
    tagline: 'داشبورد للمدرس وداشبورد للسكرتارية',
    maxStudents: 300,
    secretaries: 2,
    parents: false,
    ai: false,
  },
  plus: {
    name: 'بلس',
    price: 300,
    tagline: 'فريق كامل + بوابة ولي أمر أساسية (حضور ومدفوعات)',
    maxStudents: 400,
    secretaries: 2,
    parents: 'basic',
    ai: false,
  },
  solo_ai: {
    name: 'البسيط الذكي',
    price: 350,
    tagline: 'المدرس لوحده + مساعد ذكاء اصطناعي يحلل الطلاب',
    maxStudents: 150,
    secretaries: 0,
    parents: false,
    ai: 'teacher',
  },
  family: {
    name: 'الشامل',
    price: 500,
    tagline: 'مدرس + سكرتارية + أولياء أمور ومتابعة كاملة للطلاب',
    maxStudents: null,
    secretaries: 5,
    parents: 'full',
    ai: false,
  },
  ai: {
    name: 'الذكي AI',
    price: 700,
    tagline: 'كل حاجة + تحليل كل طالب بالذكاء الاصطناعي ومساعد لولي الأمر',
    maxStudents: null,
    secretaries: 5,
    parents: 'full',
    ai: 'full',
    featured: true,
  },
};

export function planFeatures(key) {
  const p = PLANS[key];
  return p ? { key, ...p, annualPrice: p.price * ANNUAL_MONTHS_CHARGED } : null;
}
