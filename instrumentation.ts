import type { Instrumentation } from "next";

/* Next calls this for every unexpected error on the server (page, route, action). It emails the team through
   lib/errorReport.ts, which ignores routine noise and sends the same error at most once an hour. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const err = error as { message?: string; digest?: string };
  const { reportError } = await import("./lib/errorReport");
  await reportError({
    message: err?.message || String(error),
    digest: err?.digest,
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    routePath: context.routePath,
  });
};
