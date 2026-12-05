"use client";
import { useT } from "../../lib/i18n";
import { Chevron } from "./shared";

/** "View all plans" link to the catalogue (/plans) — used below the featured plans on the home page. */
export default function ViewAllPlans() {
  const t = useT("plans");
  return <p className="plans-viewall"><a href="/plans">{t("viewAllPlans")}<Chevron /></a></p>;
}
