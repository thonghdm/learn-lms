export function resolveSupportEmail(value?: string) {
  const address = value?.trim() ?? "";
  const [local, domain, extra] = address.split("@");
  if (!domain || extra !== undefined || !domain.includes(".")) return "";
  if (!local.split(".").every((part) => /^[a-z0-9_+'~-]+$/i.test(part)))
    return "";
  if (
    !domain
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))
  )
    return "";
  return address;
}

export const supportEmail = resolveSupportEmail(
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
);
