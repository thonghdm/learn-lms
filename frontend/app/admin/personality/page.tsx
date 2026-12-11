"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePersonalityAdminAccess } from "./access";

const destinations = ["questions", "assessments", "reports", "settings"] as const;

export default function PersonalityAdminPage() {
  const router = useRouter();
  const access = usePersonalityAdminAccess();
  const destination = destinations.find((page) => access[page]);

  useEffect(() => {
    if (destination) router.replace(`/admin/personality/${destination}`);
  }, [destination, router]);

  return null;
}
