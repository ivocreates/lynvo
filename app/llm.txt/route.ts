import { NextResponse } from "next/server";

/** Old misspelt address: the standard file is /llms.txt. */
export function GET(request: Request) {
  return NextResponse.redirect(new URL("/llms.txt", request.url), 301);
}
