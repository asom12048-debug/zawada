import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
export default function ResetPasswordPage() {
  return <main dir="rtl" className="mx-auto max-w-lg space-y-4 p-6">
    <h1 className="text-2xl font-bold">استعادة كلمة المرور</h1>
    <p>روابط الاستعادة الذاتية لم تعد متاحة. تواصل مع إدارة زوادة للتحقق من هويتك وإعادة تعيين كلمة المرور بأمان.</p>
    <Link href="/login" className="inline-block rounded border px-4 py-2">العودة إلى تسجيل الدخول</Link>
  </main>;
}
