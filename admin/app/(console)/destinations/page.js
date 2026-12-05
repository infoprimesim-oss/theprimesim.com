"use client";
import { Gate } from "../../../components/Console";
import DestinationsPage from "../../../components/catalog/DestinationsPage";

export default function Page() { return <Gate perms={["catalog.view", "catalog.edit", "pricing.edit"]}><DestinationsPage /></Gate>; }
