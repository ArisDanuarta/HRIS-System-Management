import { redirect } from "next/navigation";

export default function SysmgmtForgotPasswordShortcutPage() {
  redirect("/login?mode=forgot");
}
