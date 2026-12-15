import { pathToFileURL } from "node:url";

export async function resumeSupabaseProject({ projectRef, accessToken, checkOnly = false }, request = fetch) {
  if (!/^[a-z]{20}$/.test(projectRef ?? "")) {
    throw new Error("Set SUPABASE_PROJECT_REF to the Supabase project reference.");
  }
  if (!accessToken?.trim()) throw new Error("Set SUPABASE_ACCESS_TOKEN to a Supabase Management API access token.");

  const projectUrl = `https://api.supabase.com/v1/projects/${projectRef}`;
  const headers = { Authorization: `Bearer ${accessToken.trim()}` };
  const project = await request(projectUrl, { headers, redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!project.ok) throw new Error(`Supabase project status request failed (HTTP ${project.status}).`);

  const details = await project.json().catch(() => null);
  const status = details?.status;
  if (details?.ref !== projectRef || typeof status !== "string" || !/^[A-Z_]+$/.test(status)) {
    throw new Error("Supabase returned an invalid project status response.");
  }
  if (status !== "INACTIVE" || checkOnly) return { status, restoreRequested: false };

  const restore = await request(`${projectUrl}/restore`, {
    method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(30000),
  });
  if (!restore.ok) throw new Error(`Supabase project restore request failed (HTTP ${restore.status}).`);
  return { status, restoreRequested: true };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await resumeSupabaseProject({
      projectRef: process.env.SUPABASE_PROJECT_REF,
      accessToken: process.env.SUPABASE_ACCESS_TOKEN,
      checkOnly: process.argv.includes("--check"),
    });
    console.log(result.restoreRequested ? "Supabase accepted the resume request." : `Supabase project status: ${result.status}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
