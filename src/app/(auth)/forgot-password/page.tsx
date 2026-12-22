import Link from "next/link";
export default function ForgotPasswordPage() {
  return <main dir="rtl" className="mx-auto max-w-lg space-y-4 p-6">
    <h1 className="text-2xl font-bold">نسيت كلمة المرور؟</h1>
    <p>لحماية حسابك، إعادة تعيين كلمة المرور تتم بواسطة إدارة زوادة فقط. تواصل مع المسؤول عن حسابك للتحقق من هويتك واستلام بيانات دخول مؤقتة.</p>
    <Link href="/login" className="inline-block rounded border px-4 py-2">العودة إلى تسجيل الدخول</Link>
  </main>;
}
