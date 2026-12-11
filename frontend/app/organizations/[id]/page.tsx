"use client";

import { use } from "react";
import { useSession } from "next-auth/react";
import { OrganizationWorkspace } from "@/components/organizations/OrganizationWorkspace";

export default function OrganizationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const auth = useSession();
  return (
    <OrganizationWorkspace
      key={JSON.stringify([id, auth.data?.user?.id ?? "guest"])}
      id={id}
      auth={auth}
    />
  );
}
