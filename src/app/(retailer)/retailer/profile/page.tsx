import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { LogoutButton } from "@/components/logout-button";
import { RetailerDashboardMetrics } from "@/components/retailer-dashboard-metrics";

export default async function RetailerProfilePage() {
  const session = await requireRole(["RETAILER"]);
  const profile = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      phone: true,
      retailerStore: {
        select: { shopName: true, city: true, zone: true, address: true, isActive: true },
      },
    },
  });
  if (!profile?.retailerStore) notFound();

  const details = [
    { label: "اسم صاحب الحساب", value: profile.name },
    { label: "رقم الجوال", value: profile.phone ?? "غير مسجل" },
    { label: "اسم المحل", value: profile.retailerStore.shopName },
    { label: "المدينة", value: profile.retailerStore.city },
    { label: "المنطقة", value: profile.retailerStore.zone },
    { label: "العنوان", value: profile.retailerStore.address ?? "لا يوجد عنوان مسجل" },
  ];

  return <section className="retailer-profile" aria-labelledby="retailer-profile-title">
    <header className="section-header">
      <div>
        <p className="eyebrow">حسابك ومعلومات المحل</p>
        <h1 id="retailer-profile-title">ملفي وحسابي</h1>
        <p>راجع بيانات الحساب والمحل المسجلة في زوّادة.</p>
      </div>
      <span className={profile.retailerStore.isActive ? "retailer-account-status active" : "retailer-account-status"}>
        {profile.retailerStore.isActive ? "الحساب نشط" : "الحساب غير نشط"}
      </span>
    </header>
    <nav className="account-menu" aria-label="أقسام الحساب">
      <Link href="/retailer/rewards">محفظة المكافآت</Link>
      <Link href="/retailer/notifications">الإشعارات</Link>
      <Link href="/retailer/campaigns">العروض المجدولة</Link>
      <Link href="/retailer/statements">بيانات الطلبات للطباعة</Link>
    </nav>
    <RetailerDashboardMetrics ownerId={session.user.id} />
    <dl className="retailer-profile-grid">
      {details.map(({ label, value }) => <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>)}
    </dl>
    <div className="retailer-profile-actions">
      <div>
        <strong>تحتاج لتغيير كلمة المرور؟</strong>
        <p>استخدم التحقق برقم الجوال لإعادة تعيين كلمة المرور بأمان.</p>
      </div>
      <Link className="btn btn-secondary" href="/forgot-password">إعادة تعيين كلمة المرور</Link>
    </div>
    <p className="retailer-profile-note">تعديل بيانات الحساب والمحل غير متاح من هذه الصفحة حاليًا. لم تُجرَ أي تغييرات على بياناتك.</p>
    <div className="account-logout"><LogoutButton/></div>
  </section>;
}
