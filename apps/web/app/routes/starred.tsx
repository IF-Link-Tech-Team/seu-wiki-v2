import { redirect } from "react-router";

export function loader() {
  return redirect("/account?tab=starred", 302);
}

export default function StarredRedirect() {
  return null;
}
