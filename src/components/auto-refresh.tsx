"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/actions";
import { startAutoRefresh } from "@/lib/auto-refresh";

export function AutoRefresh({ label = "تحديث الطلبات" }: { label?: string }) {
  const router = useRouter();
  useEffect(() => startAutoRefresh(document, () => router.refresh()), [router]);
  return <Button variant="secondary" onClick={() => router.refresh()}>{label}</Button>;
}
