"use client";

import Link from "next/link";
import { useState } from "react";
import { catalogProductPath } from "@/lib/catalog-product-path";
import { CatalogImage } from "./catalog-product-media";
import "./hasad-offer-carousel.css";

type Offer = { id: string; name: string; offerLabel: string | null; brand: string | null; unitSize: string; netPrice: string; wholesalePrice?: string; discountPercentage: string; imageUrl?: string | null };
const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });

export function HasadOfferCarousel({ brand, headline, catalogTitle, offersTitle, offers }: { brand: string; headline: string; catalogTitle: string; offersTitle: string; offers: Offer[] }) {
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, offers.length - 1));
  const offer = offers[index];
  const base = Number(offer?.wholesalePrice), current = Number(offer?.netPrice);
  function move(offset: number) { if (offers.length) setSelected((index + offset + offers.length) % offers.length); }
  return <section className="hasad-hero" aria-labelledby="hasad-hero-title">
    <div className="hasad-hero-heading"><div><span>{brand}</span><h1 id="hasad-hero-title">{headline}</h1></div><Link href="/retailer/catalog">{catalogTitle}</Link></div>
    {offer && <><div className="hasad-hero-display" aria-live="polite"><div><span className="hasad-promo-label">{offersTitle}</span><h2>{offer.offerLabel || offer.name}</h2><p>{[offer.brand, offer.unitSize].filter(Boolean).join(" · ")}</p>
      <p>{Number.isFinite(base) && base > current && <>السعر قبل الخصم: <del><bdi>{money.format(base)}</bdi></del> · </>}<strong><bdi>{money.format(current)}</bdi></strong> · خصم {offer.discountPercentage}%</p><Link href={catalogProductPath(offer.id)}>عرض المنتج</Link></div>
      {offer.imageUrl ? <CatalogImage key={offer.imageUrl} src={offer.imageUrl} alt={offer.name} width={240} height={150} /> : <div className="hasad-offer-emblem" aria-hidden="true"><span>٪</span></div>}</div>
    {offers.length > 1 && <div className="hasad-hero-controls"><button type="button" onClick={() => move(-1)} aria-label="العرض السابق">‹</button><div className="hasad-hero-dots" aria-label="اختيار العرض">{offers.map((item, i) => <button key={item.id} type="button" aria-label={`عرض ${i + 1}: ${item.offerLabel || item.name}`} aria-pressed={i === index} onClick={() => setSelected(i)}><span /></button>)}</div><button type="button" onClick={() => move(1)} aria-label="العرض التالي">›</button></div>}</>}
  </section>;
}
