"use client";
import { Gate } from "../../../components/Console";
import CatalogPage from "../../../components/catalog/CatalogPage";

export default function Page() { return <Gate perms={["catalog.view", "catalog.edit", "pricing.edit"]}><CatalogPage /></Gate>; }
