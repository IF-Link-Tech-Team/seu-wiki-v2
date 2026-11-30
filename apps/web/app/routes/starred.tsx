import { redirect } from "react-router";

export function loader() {
  return redirect("/account?tab=starred", {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}

export default function StarredRedirect() {
  return null;
}
