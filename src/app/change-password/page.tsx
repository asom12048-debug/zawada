import { getServerSession } from "next-auth";
import { authOptions } from "@/auth";
import { ChangePasswordForm } from "./change-password-form";

export default async function ChangePasswordPage() {
 const session = await getServerSession(authOptions);
 const minimum = session?.user?.role === "RETAILER" ? 10 : 16;
 return <ChangePasswordForm minimum={minimum} />;
}
