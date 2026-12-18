"use client";

import { useEffect, useState } from "react";
import { getMainPortalOrigin } from "@/lib/operator-host";

export function useMainPortalUrl(path = "/"): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const [url, setUrl] = useState<string>(
    () => `${getMainPortalOrigin()}${normalizedPath}`
  );

  useEffect(() => {
    setUrl(`${getMainPortalOrigin(window.location.host)}${normalizedPath}`);
  }, [normalizedPath]);

  return url;
}
