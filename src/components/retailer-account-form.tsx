import Link from "next/link";
import { ZawadaAuthHero } from "@/components/zawada-auth-hero";

export function RetailerAccountForm({ purpose }: { purpose: "register" | "reset" }) {
  const registration = purpose === "register";
  return (
    <main className="login-page hasad-login auth-flow-page" dir="rtl">
      <ZawadaAuthHero
        title={registration ? "إنشاء حساب تاجر" : "استعادة كلمة المرور"}
        description={registration ? "تسجيل المتاجر عبر الرسائل متوقف مؤقتاً في النسخة النظيفة." : "استعادة كلمة المرور الذاتية غير مفعّلة حالياً."}
      />
      <section className="login-panel auth-flow-panel" aria-label={registration ? "تسجيل التاجر غير متاح" : "استعادة كلمة المرور غير متاحة"}>
        <div className="login-card auth-flow-card">
          <div role="status" aria-live="polite">
            {registration ? (
              <>
                <h2>التسجيل الذاتي غير متاح حالياً</h2>
                <p>لم يتم ربط مزود رسائل جديد بعد. لا يمكن إرسال أكواد تحقق أو إنشاء حساب عبر SMS حالياً.</p>
                <p>لإضافة متجر جديد، تواصل مع الإدارة أو مندوب ميداني مخوّل لتسجيله بحضور صاحبه وموافقته.</p>
              </>
            ) : (
              <>
                <h2>الاستعادة الذاتية متوقفة</h2>
                <p>لم يتم ربط مزود بريد أو رسائل جديد. لا ترسل كلمة المرور أو بيانات الحساب لأي شخص.</p>
                <p>اطلب من مسؤول النظام إعادة تعيين بيانات الدخول عبر المسار الإداري المحمي.</p>
              </>
            )}
          </div>
          <div className="auth-flow-links">
            <Link href="/login">الرجوع لتسجيل الدخول</Link>
            {registration && <Link href="/activate-shop">لدي بيانات تفعيل من المندوب</Link>}
          </div>
        </div>
      </section>
    </main>
  );
}
