"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  observabilityUrlNeedsCanonicalization,
  type ObservabilityViewState,
} from "@/lib/observabilityView";

export function useCanonicalObservabilityUrl(projectId: string, viewState: ObservabilityViewState) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const next = observabilityUrlNeedsCanonicalization(
      projectId,
      pathname,
      searchParams.toString(),
      viewState,
    );
    if (next) router.replace(next, { scroll: false });
  }, [pathname, projectId, router, searchParams, viewState]);
}
