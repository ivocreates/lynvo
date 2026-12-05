import { NextResponse } from "next/server";

/**
 * Latest Android app release (GitHub release tagged app-vX.Y.Z with an .apk).
 * The installed app compares this with its own version and offers the update.
 * Cached for an hour at the edge so GitHub's API limits are never a concern.
 */

const REPO = process.env.APP_RELEASES_REPO || "ivocreates/lynvo";

type Release = { tag_name: string; draft: boolean; prerelease: boolean; html_url: string; assets: { name: string; browser_download_url: string }[] };

export async function GET() {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "lynvo-app-update-check" },
      cf: { cacheTtl: 3600, cacheEverything: true },
    } as RequestInit);
    if (!response.ok) return NextResponse.json({ version: null }, { headers: { "Cache-Control": "public, max-age=600" } });
    const releases = (await response.json()) as Release[];
    const latest = releases.find((release) => !release.draft && !release.prerelease && /^app-v\d+\.\d+\.\d+$/.test(release.tag_name));
    const apk = latest?.assets.find((asset) => asset.name.endsWith(".apk"));
    return NextResponse.json(
      latest && apk ? { version: latest.tag_name.replace(/^app-v/, ""), url: apk.browser_download_url, notes: latest.html_url } : { version: null },
      { headers: { "Cache-Control": "public, max-age=3600" } }
    );
  } catch {
    return NextResponse.json({ version: null }, { headers: { "Cache-Control": "public, max-age=600" } });
  }
}
