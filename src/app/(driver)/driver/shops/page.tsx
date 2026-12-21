import { FieldShopForm } from "@/components/field-shop-form";
import { currentFieldAgent, fieldEnrollments } from "@/lib/shop-field-agents";
import { fieldEnrollmentVerificationMode } from "@/lib/retailer-sms-verify";
import { nis } from "@/lib/money";

export default async function FieldShopsPage() {
 const agent = await currentFieldAgent();
 if (!agent) return <section className="card"><h1>إضافة محل</h1><p>اطلب من الإدارة تفعيل صلاحية المندوب لحسابك.</p></section>;
 const rows = await fieldEnrollments(agent);
 const mode = fieldEnrollmentVerificationMode();
 return <section className="admin-list-page"><h1>إضافة محل</h1>{mode ? <FieldShopForm mode={mode} /> : <p role="alert">التحقق من هوية صاحب المحل غير مهيأ. لا يمكن تسجيل محلات جديدة.</p>}<h2>المحلات ومكافآت التسجيل</h2><p>آخر 100 تسجيل. المكافأة منفصلة عن كاش باك التاجر وتخضع لاعتماد الإدارة.</p>{rows.map(row => <article className="card" key={row.storeId}><strong>{row.shopName}</strong><p>{row.paidAt ? `مصروفة بحسب سجل الإدارة: ${nis(row.bonus ?? "0")}` : row.bonus ? `معتمدة: ${nis(row.bonus)}` : row.activatedAt ? "بانتظار مراجعة المكافأة" : "بانتظار تفعيل التاجر"}</p></article>)}</section>;
}
