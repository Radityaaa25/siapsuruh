import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { isDemoMode } from "@/lib/app-mode";
import { guard, readJson } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BODY = 1024;
const MAX_RETRIES = 4;
const MIN_POINTS = 100;
const MAX_POINTS = 5_000;

type Body = { points?: number | string };

export async function POST(request: Request) {
  const limited = await guard(request, "wallet-demo-points", 10, 60_000);
  if (limited) return limited;

  if (!isDemoMode()) {
    return NextResponse.json(
      { error: "Poin simulasi hanya tersedia di mode demo." },
      { status: 403 },
    );
  }

  const parsed = await readJson<Body>(request, MAX_BODY);
  if ("error" in parsed) {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const points = Math.round(Number(parsed.data.points ?? 500));
  if (
    !Number.isFinite(points) ||
    points < MIN_POINTS ||
    points > MAX_POINTS ||
    points % 100 !== 0
  ) {
    return NextResponse.json(
      { error: `Poin demo harus kelipatan 100 antara ${MIN_POINTS} dan ${MAX_POINTS}.` },
      { status: 422 },
    );
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk menambah poin." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan dompet belum dikonfigurasi." }, { status: 503 });
  }

  let rewardPoints = 0;
  let saved = false;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const account = await admin
      .from("user_accounts")
      .select("reward_points")
      .eq("user_id", user.id)
      .maybeSingle();
    if (account.error) {
      return NextResponse.json({ error: "Gagal membaca poin." }, { status: 400 });
    }
    if (!account.data) {
      return NextResponse.json(
        { error: "Akun dompet belum siap. Coba muat ulang." },
        { status: 409 },
      );
    }

    const current = Number(account.data.reward_points) || 0;
    const next = current + points;
    const updated = await admin
      .from("user_accounts")
      .update({ reward_points: next })
      .eq("user_id", user.id)
      .eq("reward_points", current)
      .select("reward_points")
      .maybeSingle();
    if (updated.error) {
      return NextResponse.json({ error: "Gagal menambah poin." }, { status: 400 });
    }
    if (updated.data) {
      rewardPoints = Number(updated.data.reward_points);
      saved = true;
      break;
    }
  }

  if (!saved) {
    return NextResponse.json(
      { error: "Poin sedang berubah. Coba lagi sebentar." },
      { status: 409 },
    );
  }

  await admin.from("notifications").insert({
    user_id: user.id,
    kind: "points_demo",
    payload: {
      title: "Poin demo ditambahkan",
      points,
      demo: true,
    },
  });

  return NextResponse.json({ points: rewardPoints, added: points });
}
