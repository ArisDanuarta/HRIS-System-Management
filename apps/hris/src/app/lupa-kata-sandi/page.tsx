import { redirect } from "next/navigation";

export default function HrisForgotPasswordShortcutPage() {
  redirect("/login?mode=forgot");
}
