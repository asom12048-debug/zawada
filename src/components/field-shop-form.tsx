"use client";

import { useState, type FormEvent } from "react";
import { enrollFieldShop } from "@/app/(driver)/driver/shops/actions";
import { CatalogImageEditor } from "./catalog-image-editor";
import { MAX_CATALOG_SOURCE_BYTES } from "@/lib/catalog-image-crop";
import { CATALOG_IMAGE_TYPES } from "@/lib/catalog-image-upload";

export function FieldShopForm() {
 const [busy, setBusy] = useState(false), [locating, setLocating] = useState(false), [consent, setConsent] = useState(false), [ownerPresent, setOwnerPresent] = useState(false);
 const [phone, setPhone] = useState(""), [confirmedPhone, setConfirmedPhone] = useState(""), [status, setStatus] = useState("");
 const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
 const [source, setSource] = useState<File | null>(null), [photo, setPhoto] = useState<File | null>(null), [revision, setRevision] = useState(0);
 const [result, setResult] = useState<{ email: string; password: string } | null>(null);
 function locate() {
  if (locating || !navigator.geolocation) { if (!navigator.geolocation) setStatus("تحديد الموقع غير متاح."); return; }
  setGps(null); setLocating(true);
  navigator.geolocation.getCurrentPosition(({ coords }) => { setGps({ latitude: coords.latitude, longitude: coords.longitude }); setStatus("تم تحديد موقع المحل."); setLocating(false); }, () => {setStatus("تعذّر تحديد الموقع. تحقق من إذن المتصفح وحاول مجددًا."); setLocating(false); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
 }
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); if (busy || !photo || !gps || !consent || !ownerPresent || !confirmedPhone) return;
  const form = new FormData(event.currentTarget); form.set("phone", phone); form.set("latitude", String(gps.latitude)); form.set("longitude", String(gps.longitude)); form.set("photo", photo);
  form.set("confirmedPhone", confirmedPhone); form.set("ownerPresent", ownerPresent ? "true" : "false");
  setBusy(true); setStatus("");
  try { const data = await enrollFieldShop(form); if (data.ok) { setResult(data); setSource(null); setPhoto(null); } else setStatus(data.message); }
  catch { setStatus("تعذّر حفظ المحل."); } finally { setBusy(false); }
 }
 if (result) return <section className="card" aria-label="بيانات التفعيل"><h2>تم حفظ المحل</h2><p>سلّم هذه البيانات للتاجر فقط، حتى يفعّل حسابه خلال 24 ساعة ويختار كلمة مروره الخاصة. الاسم بصيغة بريد هو اسم دخول، وليس صندوق بريد.</p><p>اسم الدخول: <bdi>{result.email}</bdi></p><p>كلمة التفعيل المؤقتة: <bdi>{result.password}</bdi></p><p>في هذه النسخة لا توجد خدمة رسائل أو استعادة ذاتية. عند الحاجة إلى استعادة الحساب، تواصل مع الإدارة.</p><button type="button" className="btn btn-primary" onClick={() => {setResult(null); setPhone(""); setConfirmedPhone(""); setOwnerPresent(false); setConsent(false); setGps(null);}}>إضافة محل آخر</button></section>;
 return <form className="card catalog-editor" onSubmit={submit} style={{ display: "grid", gap: ".7rem" }}>
  <fieldset disabled={busy} style={{ display: "grid", gap: ".6rem" }}><legend>بيانات التاجر والمحل</legend>
   <label>اسم التاجر الرباعي<input name="name" maxLength={120} required /></label><label>اسم المحل<input name="shopName" minLength={2} maxLength={120} required /></label>
   <label>المدينة<input name="city" minLength={2} maxLength={80} required /></label><label>الحي أو المنطقة<input name="zone" minLength={2} maxLength={80} required /></label>
   <label>وصف الموقع<textarea name="address" minLength={5} maxLength={400} required /></label><button type="button" disabled={locating} onClick={locate}>{gps ? "إعادة تحديد موقع المحل" : "تحديد موقع المحل (GPS)"}</button>
   <label>صورة واجهة المحل<input type="file" accept={CATALOG_IMAGE_TYPES.join(",")} onChange={event => { const candidate = event.target.files?.[0]; setPhoto(null); setSource(null); setRevision(v => v + 1); if (candidate && candidate.size > 0 && candidate.size <= MAX_CATALOG_SOURCE_BYTES && CATALOG_IMAGE_TYPES.some(type => type === candidate.type)) setSource(candidate); else if (candidate) setStatus("اختر صورة JPG أو PNG أو WebP حتى 12 ميغابايت."); }} /></label>
   {source && <CatalogImageEditor key={revision} file={source} disabled={busy} onApply={setPhoto} />}
   <label>رقم جوال التاجر<input type="tel" dir="ltr" value={phone} maxLength={40} onChange={event => { setPhone(event.target.value); setConfirmedPhone(""); }} required /></label>
   <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> وافق التاجر على تسجيل البيانات واستخدام رقم جواله للتواصل الإداري.</label>
   <p role="note">وضع تسجيل ميداني: تأكد من حضور صاحب المحل وموافقته. هذا إقرار من المندوب وليس إثبات ملكية الرقم عبر رسالة. لا تتوفر حالياً رسائل SMS أو استعادة كلمة المرور الذاتية.</p>
   <label>أعد إدخال رقم صاحب المحل أمامه<input type="tel" dir="ltr" value={confirmedPhone} maxLength={40} onChange={event => setConfirmedPhone(event.target.value)} required /></label>
   <label><input type="checkbox" checked={ownerPresent} onChange={event => setOwnerPresent(event.target.checked)} /> أؤكد أن صاحب المحل حاضر ووافق على استخدام هذا الرقم.</label>
  </fieldset><button className="btn btn-primary" disabled={busy || !gps || locating || !photo || !consent || !ownerPresent || !confirmedPhone}>حفظ المحل وإنشاء بيانات التفعيل</button><p role="status">{status}</p>
 </form>;
}
