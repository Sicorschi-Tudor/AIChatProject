"use client";

import Navbar from "@/components/ui/navbar";
import PaymentsPage from "./pages/payments";

export default function Home() {
  return (
    <>
      <Navbar />
      <PaymentsPage calendar="esthetique" />
    </>
  );
}
