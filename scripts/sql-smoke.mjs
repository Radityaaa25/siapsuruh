import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = fileURLToPath(new URL("../", import.meta.url));
const db = new PGlite();

const prelude = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists realtime;
create schema if not exists cron;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz default now(),
  created_at timestamptz not null default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('jj.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('jj.jwt', true), '')::jsonb, '{}'::jsonb) $$;

create domain geography as text;
create domain geometry as text;
create or replace function st_makepoint(double precision, double precision) returns text language sql immutable as $$ select 'POINT(' || $1 || ' ' || $2 || ')' $$;
create or replace function st_setsrid(anyelement, integer) returns text language sql immutable as $$ select $1::text $$;
create or replace function st_project(text, double precision, double precision) returns text language sql immutable as $$ select $1 $$;
create or replace function st_distance(text, text) returns double precision language sql immutable as $$ select 0::double precision $$;
create or replace function st_dwithin(text, text, integer) returns boolean language sql immutable as $$ select true $$;
create or replace function st_x(text) returns double precision language sql immutable as $$ select 0::double precision $$;
create or replace function st_y(text) returns double precision language sql immutable as $$ select 0::double precision $$;
create or replace function st_geohash(text, integer) returns text language sql immutable as $$ select 'stub00' $$;

create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, metadata jsonb, created_at timestamptz not null default now());
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
create or replace function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;

create table realtime.messages (id uuid primary key default gen_random_uuid(), topic text, event text, payload jsonb, private boolean not null default false, inserted_at timestamptz not null default now());
create or replace function realtime.topic() returns text language sql stable as $$ select coalesce(current_setting('realtime.topic', true), '') $$;
create or replace function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
create or replace function cron.unschedule(bigint) returns boolean language sql as $$ select true $$;
`;

function preprocess(sql) {
  return sql
    .replace(/create extension if not exists (pgcrypto|postgis|pg_cron);/gi, "")
    .replace(/\bgeography\s*\(\s*point\s*,\s*4326\s*\)/gi, "text")
    .replace(/\bgeography\b/gi, "text")
    .replace(/using gist\s*\(geom_public\)/gi, "using btree (geom_public)");
}

const q = (sql, params) => db.query(sql, params);
async function one(sql, params) {
  const r = await q(sql, params);
  return r.rows[0];
}
function assert(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${name}: expected ${e}, got ${a}`);
  console.log(`PASS ${name}`);
}
async function setActor(id, aal = "aal1") {
  await q("select set_config('jj.uid', $1, false)", [id ?? ""]);
  await q("select set_config('jj.jwt', $1, false)", [JSON.stringify({ aal })]);
}
async function createUser(email, name) {
  const r = await one(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id",
    [email, JSON.stringify({ full_name: name, accepted_tos: "true" })],
  );
  return r.id;
}
async function createJob(requester, title, price, payment = "escrow", needsManualReview = false) {
  const created = await one("select public.internal_create_job($1, $2::jsonb, $3::jsonb) as id", [
    requester,
    JSON.stringify({
      title,
      description: `${title} deskripsi`,
      job_mode: "offline",
      category: "angkut-barang",
      price_idr: String(price),
      reward_points: "10",
      lat: "-6.9",
      lng: "107.6",
      area_label: "Dago",
      checklist: [{ label: "Kerjakan", done: false }],
      ai_meta: { source: "fallback" },
      payment_method: payment,
    }),
    JSON.stringify({ input_hash: "h1", model: "fallback", decision: "ok" }),
  ]);
  const status = await one(
    "select public.internal_publish_job($1, $2::jsonb, $3::jsonb, $4::jsonb) as s",
    [
      created.id,
      JSON.stringify({
        title,
        description: `${title} deskripsi`,
        job_mode: "offline",
        category: "angkut-barang",
        price_idr: String(price),
        reward_points: "10",
        checklist: [{ label: "Kerjakan", done: false }],
      }),
      JSON.stringify({
        is_safe: true,
        needs_manual_review: needsManualReview,
        injection_suspected: false,
      }),
      JSON.stringify({ input_hash: "h2", model: "fallback", decision: "ok" }),
    ],
  );
  assert(`publish ${title}`, status.s, needsManualReview ? "needs_review" : "open");
  return created.id;
}
async function asAuthenticated(id, aal, sql, params = []) {
  await setActor(id, aal);
  await q("reset role");
  await q("set role authenticated");
  try {
    return await one(sql, params);
  } finally {
    await q("reset role");
  }
}
async function rowsAsAuthenticated(id, aal, sql, params = []) {
  await setActor(id, aal);
  await q("reset role");
  await q("set role authenticated");
  try {
    return (await q(sql, params)).rows;
  } finally {
    await q("reset role");
  }
}
async function addProof(jobId, solverId) {
  await q(
    "insert into public.job_proofs (job_id, uploader_id, kind, storage_path) values ($1, $2, 'photo', $3)",
    [jobId, solverId, `${jobId}/proof.jpg`],
  );
}
async function createDisputedJob(requester, solver, title, price, reason) {
  const jobId = await createJob(requester, title, price);
  await setActor(solver);
  await one("select * from public.claim_job($1)", [jobId]);
  await one("select public.start_job($1, $2, $3, $4) as s", [jobId, -6.9, 107.6, 10]);
  await addProof(jobId, solver);
  await one("select public.submit_job($1, null) as s", [jobId]);
  await setActor(requester);
  const dispute = await one("select public.open_dispute($1, $2) as id", [jobId, reason]);
  return { jobId, disputeId: dispute.id };
}

async function main() {
  await db.exec(prelude);
  const dir = join(root, "supabase/migrations");
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(preprocess(readFileSync(join(dir, file), "utf8")));
    console.log(`OK   ${file}`);
  }
  await db.exec(preprocess(readFileSync(join(root, "supabase/seed.sql"), "utf8")));

  const requester = await createUser("requester@example.com", "Rina Peminta");
  const solver = await createUser("solver@example.com", "Budi Pengerja");
  const admin = await createUser("admin@example.com", "Admin Satu");
  const system = await createUser("system@example.com", "Sistem");

  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    requester,
  ]);
  await q("update public.user_accounts set is_system = true where user_id = $1", [system]);
  await q("insert into public.admin_roles (user_id, role) values ($1, 'admin')", [admin]);

  // --- happy path: create, claim, start, submit, confirm
  const job1 = await createJob(requester, "Angkat kulkas", 50000);
  await setActor(solver);
  const claim = await one("select * from public.claim_job($1)", [job1]);
  assert("claim status", claim.status, "funded");
  assert("claim agreed", String(claim.agreed_price_idr), "50000");
  let a = await one(
    "select wallet_balance_idr, escrow_balance_idr from public.user_accounts where user_id = $1",
    [requester],
  );
  assert(
    "escrow after claim",
    [String(a.wallet_balance_idr), String(a.escrow_balance_idr)],
    ["50000", "50000"],
  );
  // --- funded-state proof upload (before check-in) is allowed for the solver
  await setActor(solver);
  await q("reset role");
  await q("set role authenticated");
  const fundedProof = await one(
    "insert into public.job_proofs (job_id, uploader_id, kind, storage_path) values ($1, $2, 'photo', $3) returning id",
    [job1, solver, `${job1}/early.jpg`],
  );
  await q("reset role");
  assert("solver can upload proof while funded", typeof fundedProof.id === "string", true);

  assert(
    "start job",
    await one("select public.start_job($1, $2, $3, $4) as s", [job1, -6.9, 107.6, 10]).then(
      (r) => r.s,
    ),
    "in_progress",
  );
  await addProof(job1, solver);
  assert(
    "submit job",
    await one("select public.submit_job($1, $2::jsonb) as s", [
      job1,
      JSON.stringify([{ label: "Kerjakan", done: true }]),
    ]).then((r) => r.s),
    "submitted",
  );
  await setActor(requester);
  assert(
    "confirm job",
    await one("select public.confirm_job($1) as s", [job1]).then((r) => r.s),
    "completed",
  );
  const solverAcct = await one(
    "select wallet_balance_idr, reward_points from public.user_accounts where user_id = $1",
    [solver],
  );
  assert(
    "solver payout + points",
    [String(solverAcct.wallet_balance_idr), solverAcct.reward_points],
    ["50000", 10],
  );
  const job1row = await one(
    "select status, completed_at is not null as done from public.micro_jobs where id = $1",
    [job1],
  );
  assert("job1 completed", [job1row.status, job1row.done], ["completed", true]);
  const ledger = await one(
    "select count(*)::int as n, coalesce(sum(amount_idr),0)::text as total, coalesce(sum(escrow_delta_idr),0)::text as escrow from public.wallet_transactions where job_id = $1",
    [job1],
  );
  assert("ledger rows", [ledger.n, ledger.total, ledger.escrow], [3, "0", "0"]);
  const reqLedger = await one(
    "select coalesce(sum(amount_idr),0)::text as total from public.wallet_transactions where job_id = $1 and user_id = $2",
    [job1, requester],
  );
  const solLedger = await one(
    "select coalesce(sum(amount_idr),0)::text as total from public.wallet_transactions where job_id = $1 and user_id = $2",
    [job1, solver],
  );
  assert("ledger balances", [reqLedger.total, solLedger.total], ["-50000", "50000"]);

  // --- requester cancels in-progress: 20% compensation
  const job2 = await createJob(requester, "Antar dokumen", 40000);
  await setActor(solver);
  await one("select * from public.claim_job($1)", [job2]);
  await one("select public.start_job($1, $2, $3, $4) as s", [job2, -6.9, 107.6, 10]);
  await setActor(requester);
  assert(
    "cancel in progress",
    await one("select public.cancel_job($1, $2) as s", [job2, "berubah pikiran"]).then((r) => r.s),
    "cancelled",
  );
  a = await one(
    "select wallet_balance_idr, escrow_balance_idr from public.user_accounts where user_id = $1",
    [requester],
  );
  const b = await one("select wallet_balance_idr from public.user_accounts where user_id = $1", [
    solver,
  ]);
  assert(
    "requester after cancel",
    [String(a.wallet_balance_idr), String(a.escrow_balance_idr)],
    ["42000", "0"],
  );
  assert("solver compensation", String(b.wallet_balance_idr), "58000");

  // --- dispute split 50/50 resolved by aal2 admin
  const job3 = await createJob(requester, "Bersihkan kamar", 30000);
  await setActor(solver);
  await one("select * from public.claim_job($1)", [job3]);
  await one("select public.start_job($1, $2, $3, $4) as s", [job3, -6.9, 107.6, 10]);
  await addProof(job3, solver);
  await one("select public.submit_job($1, null) as s", [job3]);
  await setActor(requester);
  const dispute = await one("select public.open_dispute($1, $2) as id", [
    job3,
    "hasil tidak sesuai",
  ]);
  await q("insert into storage.objects (bucket_id, name, owner) values ('proofs', $1, $2)", [
    `${job3}/proof.jpg`,
    solver,
  ]);
  assert(
    "aal1 admin cannot read open disputes",
    await asAuthenticated(
      admin,
      "aal1",
      "select count(*)::int as n from public.disputes where id = $1",
      [dispute.id],
    ).then((r) => r.n),
    0,
  );
  assert(
    "aal2 admin can read open disputes",
    await asAuthenticated(
      admin,
      "aal2",
      "select count(*)::int as n from public.disputes where id = $1",
      [dispute.id],
    ).then((r) => r.n),
    1,
  );
  assert(
    "aal1 admin cannot read dispute proofs",
    await asAuthenticated(
      admin,
      "aal1",
      "select count(*)::int as n from public.job_proofs where job_id = $1",
      [job3],
    ).then((r) => r.n),
    0,
  );
  assert(
    "aal2 admin can read dispute proofs",
    await asAuthenticated(
      admin,
      "aal2",
      "select count(*)::int as n from public.job_proofs where job_id = $1",
      [job3],
    ).then((r) => r.n),
    2,
  );
  assert(
    "aal1 admin cannot read proof files",
    await asAuthenticated(
      admin,
      "aal1",
      "select count(*)::int as n from storage.objects where bucket_id = 'proofs' and name = $1",
      [`${job3}/proof.jpg`],
    ).then((r) => r.n),
    0,
  );
  assert(
    "aal2 admin can read proof files",
    await asAuthenticated(
      admin,
      "aal2",
      "select count(*)::int as n from storage.objects where bucket_id = 'proofs' and name = $1",
      [`${job3}/proof.jpg`],
    ).then((r) => r.n),
    1,
  );
  await setActor(admin, "aal1");
  let denied = false;
  try {
    await one("select public.resolve_dispute($1, $2, $3) as s", [dispute.id, "split", 50]);
  } catch (error) {
    denied = error.message.includes("JJ403 ADMIN_ONLY");
  }
  assert("aal1 admin denied", denied, true);
  let nonAdminDisputeDenied = "";
  try {
    await asAuthenticated(requester, "aal2", "select public.resolve_dispute($1, $2, $3)", [
      dispute.id,
      "split",
      50,
    ]);
  } catch (error) {
    nonAdminDisputeDenied = error.message;
  }
  assert(
    "dispute resolution denied to non-admin",
    nonAdminDisputeDenied.includes("JJ403 ADMIN_ONLY"),
    true,
  );
  await setActor(admin, "aal2");
  assert(
    "resolve split",
    await one("select public.resolve_dispute($1, $2, $3) as s", [dispute.id, "split", 50]).then(
      (r) => r.s,
    ),
    "completed",
  );
  a = await one(
    "select wallet_balance_idr, escrow_balance_idr from public.user_accounts where user_id = $1",
    [requester],
  );
  const b2 = await one("select wallet_balance_idr from public.user_accounts where user_id = $1", [
    solver,
  ]);
  assert(
    "requester after split",
    [String(a.wallet_balance_idr), String(a.escrow_balance_idr)],
    ["27000", "0"],
  );
  assert("solver after split", String(b2.wallet_balance_idr), "73000");
  const disputeRow = await one(
    "select resolution, solver_share_pct, resolved_at is not null as done from public.disputes where id = $1",
    [dispute.id],
  );
  assert(
    "dispute row",
    [disputeRow.resolution, disputeRow.solver_share_pct, disputeRow.done],
    ["split", 50, true],
  );
  const audit = await one(
    "select count(*)::int as n from public.admin_audit_log where action = 'resolve_dispute'",
  );
  assert("admin audit", audit.n, 1);

  // --- points redeem + withdrawal
  await q("update public.user_accounts set reward_points = 1000 where user_id = $1", [solver]);
  await setActor(solver);
  assert(
    "redeem points",
    String(await one("select public.redeem_points($1) as v", [500]).then((r) => r.v)),
    "5000",
  );
  const pts = await one(
    "select reward_points, wallet_balance_idr from public.user_accounts where user_id = $1",
    [solver],
  );
  assert(
    "points after redeem",
    [pts.reward_points, String(pts.wallet_balance_idr)],
    [500, "78000"],
  );
  assert(
    "withdraw",
    await one("select public.request_withdrawal($1) as s", [10000]).then((r) => r.s),
    "requested",
  );
  const afterWd = await one(
    "select wallet_balance_idr from public.user_accounts where user_id = $1",
    [solver],
  );
  assert("wallet after withdraw", String(afterWd.wallet_balance_idr), "68000");

  // --- COD: commission becomes debt when wallet empty, then auto-settles
  await q(
    "update public.app_settings set value = '0'::jsonb where key = 'cod_min_account_age_days'",
  );
  await q(
    "update public.user_accounts set wallet_balance_idr = 0, escrow_balance_idr = 0, cod_debt_idr = 0 where user_id = $1",
    [solver],
  );
  const codJob = await createJob(requester, "Beli galon", 20000, "cod");
  await setActor(solver);
  const codClaim = await one("select * from public.claim_job($1)", [codJob]);
  assert("cod claim status", codClaim.status, "in_progress");
  await addProof(codJob, solver);
  assert(
    "cod submit",
    await one("select public.submit_job($1, null) as s", [codJob]).then((r) => r.s),
    "submitted",
  );
  await setActor(requester);
  assert(
    "cod confirm",
    await one("select public.confirm_job($1) as s", [codJob]).then((r) => r.s),
    "completed",
  );
  const codAcct = await one(
    "select wallet_balance_idr, cod_debt_idr, reward_points from public.user_accounts where user_id = $1",
    [solver],
  );
  assert(
    "cod debt",
    [String(codAcct.wallet_balance_idr), String(codAcct.cod_debt_idr), codAcct.reward_points],
    ["0", "2000", 510],
  );
  const codJobRow = await one(
    "select status, commission_idr from public.micro_jobs where id = $1",
    [codJob],
  );
  assert(
    "cod job row",
    [codJobRow.status, String(codJobRow.commission_idr)],
    ["completed", "2000"],
  );
  await q("update public.user_accounts set reward_points = 1000 where user_id = $1", [solver]);
  await setActor(solver);
  assert(
    "cod redeem settles debt",
    String(await one("select public.redeem_points($1) as v", [500]).then((r) => r.v)),
    "3000",
  );
  const codSettled = await one(
    "select wallet_balance_idr, cod_debt_idr from public.user_accounts where user_id = $1",
    [solver],
  );
  assert(
    "cod settled",
    [String(codSettled.wallet_balance_idr), String(codSettled.cod_debt_idr)],
    ["3000", "0"],
  );

  // --- offer flow: counter offer accepted
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    requester,
  ]);
  const job4 = await createJob(requester, "Rakit meja", 60000);
  await setActor(solver);
  const offer = await one("select public.submit_offer($1, $2, $3) as id", [
    job4,
    55000,
    "bisa 55rb",
  ]);
  await setActor(requester);
  assert(
    "accept offer",
    await one("select public.respond_offer($1, true) as s", [offer.id]).then((r) => r.s),
    "funded",
  );
  const job4row = await one(
    "select status, solver_id, agreed_price_idr from public.micro_jobs where id = $1",
    [job4],
  );
  assert(
    "offer job state",
    [job4row.status, String(job4row.agreed_price_idr)],
    ["funded", "55000"],
  );
  a = await one(
    "select wallet_balance_idr, escrow_balance_idr from public.user_accounts where user_id = $1",
    [requester],
  );
  assert(
    "offer escrow",
    [String(a.wallet_balance_idr), String(a.escrow_balance_idr)],
    ["45000", "55000"],
  );

  // --- nearby feed (exercises PostGIS-backed query path)
  const job5 = await createJob(requester, "Bantu pindah kursi", 20000);
  await setActor(solver);
  const feed = await q("select * from public.nearby_jobs(-6.9, 107.6, 2000)");
  const feedIds = feed.rows.map((row) => row.id);
  assert(
    "nearby feed job",
    [feedIds.includes(job5), feed.rows.find((row) => row.id === job5)?.job_mode],
    [true, "offline"],
  );

  // --- RLS smoke tests as authenticated/anon roles
  const outsider = await createUser("outsider@example.com", "Orang Luar");
  const asRole = async (uid, aal, sql, params = []) => {
    await setActor(uid, aal);
    await q("reset role");
    await q("set role authenticated");
    const r = await one(sql, params);
    await q("reset role");
    return r;
  };
  const countAs = async (uid, aal, table, where = "") => {
    const r = await asRole(uid, aal, `select count(*)::int as n from public.${table} ${where}`);
    return r.n;
  };

  assert("outsider sees own account only", await countAs(outsider, "aal1", "user_accounts"), 1);
  assert(
    "outsider sees no private locations",
    await countAs(outsider, "aal1", "job_locations_private"),
    0,
  );

  const negJob = await createJob(requester, "Cuci motor", 30000);
  await setActor(solver);
  await one("select public.submit_offer($1, $2, $3) as id", [negJob, 30000, "oke"]);
  assert(
    "bidder reads negotiating job",
    await countAs(solver, "aal1", "micro_jobs", `where id = '${negJob}'`),
    1,
  );
  const negFeed = await asRole(
    solver,
    "aal1",
    "select count(*)::int as n from public.nearby_jobs(-6.9, 107.6, 2000) where id = $1",
    [negJob],
  );
  assert("nearby feed keeps pending bid job", negFeed.n, 1);
  assert(
    "outsider blocked from negotiating job",
    await countAs(outsider, "aal1", "micro_jobs", `where id = '${negJob}'`),
    0,
  );
  const bidMsg = await asRole(
    solver,
    "aal1",
    "insert into public.job_messages (job_id, sender_id, body) values ($1, $2, $3) returning id",
    [negJob, solver, "siapp"],
  );
  assert("bidder can chat while negotiating", typeof bidMsg.id === "string", true);
  await q("delete from public.job_offers where job_id = $1", [negJob]);
  await q("delete from public.ai_audit_log where job_id = $1", [negJob]);
  await q("delete from public.micro_jobs where id = $1", [negJob]);

  assert("outsider sees only open jobs", await countAs(outsider, "aal1", "micro_jobs"), 1);
  assert(
    "outsider cannot read non-open jobs",
    await countAs(outsider, "aal1", "micro_jobs", "where status <> 'open'"),
    0,
  );
  assert("requester sees all own jobs", await countAs(requester, "aal1", "micro_jobs"), 6);
  assert(
    "requester sees own ledger only",
    await asRole(
      requester,
      "aal1",
      "select count(*)::int as n from public.wallet_transactions where user_id <> $1",
      [requester],
    ).then((r) => r.n),
    0,
  );
  assert("solver sees own jobs plus open feed", await countAs(solver, "aal1", "micro_jobs"), 6);
  assert(
    "admin aal1 is not admin",
    await countAs(admin, "aal1", "micro_jobs", "where status <> 'open'"),
    0,
  );
  assert("admin aal2 sees all jobs", await countAs(admin, "aal2", "micro_jobs"), 6);
  assert("admin aal2 sees all accounts", await countAs(admin, "aal2", "user_accounts"), 5);
  assert("profiles readable by all signed in", await countAs(outsider, "aal1", "user_profiles"), 5);

  await setActor(outsider, "aal1");
  await q("reset role");
  await q("set role authenticated");
  let piiDenied = false;
  try {
    await q("select identity_ref from public.user_profiles limit 1");
  } catch (error) {
    piiDenied = error.message.includes("permission denied");
  }
  const safeProfile = await one(
    "select count(identity_status)::int as n from public.user_profiles",
  );
  await q("reset role");
  assert("profile PII hidden from authenticated", piiDenied, true);
  assert("profile safe columns readable", safeProfile.n >= 1, true);

  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  const anonCats = await one("select count(*)::int as n from public.job_categories");
  assert("anon sees categories", anonCats.n, 7);
  let anonDenied = false;
  try {
    await q("select count(*) from public.micro_jobs");
  } catch (error) {
    anonDenied = error.message.includes("permission denied");
  }
  assert("anon denied job select", anonDenied, true);
  await q("reset role");

  const releaseCase = await createDisputedJob(
    requester,
    solver,
    "Sengketa lepas escrow",
    10000,
    "hasil sesuai",
  );
  await setActor(admin, "aal2");
  assert(
    "admin resolve release",
    await one("select public.resolve_dispute($1, 'release', null) as s", [
      releaseCase.disputeId,
    ]).then((r) => r.s),
    "completed",
  );
  assert(
    "release dispute job status",
    await one("select status from public.micro_jobs where id = $1", [releaseCase.jobId]).then(
      (r) => r.status,
    ),
    "completed",
  );

  const refundCase = await createDisputedJob(
    requester,
    solver,
    "Sengketa refund escrow",
    10000,
    "hasil tidak sesuai",
  );
  await setActor(admin, "aal2");
  assert(
    "admin resolve refund",
    await one("select public.resolve_dispute($1, 'refund', null) as s", [
      refundCase.disputeId,
    ]).then((r) => r.s),
    "cancelled",
  );
  assert(
    "refund dispute job status",
    await one("select status from public.micro_jobs where id = $1", [refundCase.jobId]).then(
      (r) => r.status,
    ),
    "cancelled",
  );

  // --- Fase 3: two-location jobs and per-stop destination proof
  const routeReq = await createUser("route@example.com", "Rute Requester");
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    routeReq,
  ]);
  await setActor(routeReq);
  const routeJob = await createJob(routeReq, "Antar dokumen", 30000);
  await q("select public.internal_set_job_stops($1, $2::jsonb)", [
    routeJob,
    JSON.stringify([
      {
        kind: "pickup",
        label: "Kantor A",
        area: "Dago",
        address: "Jl. Ir. H. Juanda No. 1, Dago",
        lat: -6.9,
        lng: 107.6,
      },
      {
        kind: "destination",
        label: "Kantor B",
        area: "Coblong",
        address: "Jl. Dipati Ukur No. 2, Coblong",
        lat: -6.89,
        lng: 107.61,
      },
    ]),
  ]);
  const routeRow = await one(
    "select is_route, route_distance_m from public.micro_jobs where id = $1",
    [routeJob],
  );
  assert("route job flagged", routeRow.is_route, true);
  const requesterStops = await q("select * from public.job_stops_for($1::uuid[])", [[routeJob]]);
  assert("route has two stops", requesterStops.rows.length, 2);
  assert(
    "requester reads full stop address",
    requesterStops.rows[0].address_text,
    "Jl. Ir. H. Juanda No. 1, Dago",
  );

  await setActor(outsider, "aal1");
  await q("reset role");
  await q("set role authenticated");
  const outsiderStops = await q("select * from public.job_stops_for($1::uuid[])", [[routeJob]]);
  await q("reset role");
  assert("outsider sees stop area", outsiderStops.rows.length, 2);
  assert("outsider address masked", outsiderStops.rows[0].address_text, null);

  await setActor(solver);
  await one("select * from public.claim_job($1)", [routeJob]);
  await one("select public.start_job($1, $2, $3, $4) as s", [routeJob, -6.9, 107.6, 10]);
  const pickupStop = await one(
    "select id from public.job_stops where job_id = $1 and kind = 'pickup'",
    [routeJob],
  );
  const checkinProof = await one(
    "select stop_id from public.job_proofs where job_id = $1 and kind = 'gps_checkin'",
    [routeJob],
  );
  assert("pickup check-in linked to stop", checkinProof.stop_id, pickupStop.id);

  let routeError = "";
  try {
    await one("select public.submit_job($1, null) as s", [routeJob]);
  } catch (error) {
    routeError = error.message;
  }
  assert("route submit needs any photo", routeError.includes("PROOF_REQUIRED"), true);

  await q("reset role");
  await q(
    "insert into public.job_proofs (job_id, uploader_id, kind, storage_path) values ($1, $2, 'photo', $3)",
    [routeJob, solver, `${routeJob}/generic.jpg`],
  );
  await setActor(solver);
  let destinationError = "";
  try {
    await one("select public.submit_job($1, null) as s", [routeJob]);
  } catch (error) {
    destinationError = error.message;
  }
  assert(
    "route submit requires destination proof",
    destinationError.includes("DESTINATION_PROOF_REQUIRED"),
    true,
  );

  const destinationStop = await one(
    "select id from public.job_stops where job_id = $1 and kind = 'destination'",
    [routeJob],
  );
  await q("reset role");
  await q(
    "insert into public.job_proofs (job_id, uploader_id, kind, storage_path, stop_id) values ($1, $2, 'photo', $3, $4)",
    [routeJob, solver, `${routeJob}/destination.jpg`, destinationStop.id],
  );
  await setActor(solver);
  const routeSubmit = await one("select public.submit_job($1, null) as s", [routeJob]);
  await q("reset role");
  assert("route submit after destination proof", routeSubmit.s, "submitted");

  // --- Fase 4: chat photos bucket + image messages
  const chatBucket = await one(
    "select public, file_size_limit from storage.buckets where id = 'chat'",
  );
  assert(
    "chat bucket private",
    [chatBucket.public, Number(chatBucket.file_size_limit)],
    [false, 8388608],
  );

  await setActor(routeReq);
  await q("reset role");
  await q("set role authenticated");
  const chatMsg = await one(
    "insert into public.job_messages (job_id, sender_id, body, image_path) values ($1, $2, $3, $4) returning image_path",
    [routeJob, routeReq, "lihat ini", `${routeJob}/chat.jpg`],
  );
  await q("reset role");
  assert("chat message stores image path", chatMsg.image_path, `${routeJob}/chat.jpg`);

  // --- Fase B: blocks and reports
  const blockJob = await createJob(requester, "Uji blokir", 20000);
  await setActor(solver);
  await q("insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)", [
    solver,
    requester,
  ]);
  let blockErr = "";
  try {
    await one("select * from public.claim_job($1)", [blockJob]);
  } catch (error) {
    blockErr = error.message;
  }
  assert("blocked solver cannot claim", blockErr.includes("BLOCKED"), true);
  await q("delete from public.user_blocks where blocker_id = $1 and blocked_id = $2", [
    solver,
    requester,
  ]);
  const report = await one(
    "insert into public.job_reports (job_id, reporter_id, reason, note) values ($1, $2, 'penipuan', 'uji') returning id",
    [blockJob, solver],
  );
  assert("job report created", typeof report.id, "string");
  const generalReport = await one(
    "insert into public.reports (reporter_id, target_type, target_id, reason, detail) values ($1, 'job', $2, 'spam', 'laporan umum') returning id",
    [solver, blockJob],
  );
  assert("general report created", typeof generalReport.id, "string");

  let reportDenied = "";
  try {
    await asAuthenticated(outsider, "aal2", "select public.admin_update_report($1, 'reviewing')", [
      generalReport.id,
    ]);
  } catch (error) {
    reportDenied = error.message;
  }
  assert("report update denied to non-admin", reportDenied.includes("JJ403 ADMIN_ONLY"), true);

  reportDenied = "";
  try {
    await asAuthenticated(admin, "aal1", "select public.admin_update_job_report($1, 'reviewing')", [
      report.id,
    ]);
  } catch (error) {
    reportDenied = error.message;
  }
  assert("job report update denied at aal1", reportDenied.includes("JJ403 ADMIN_ONLY"), true);

  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  let anonReportDenied = false;
  try {
    await one("select public.admin_update_report($1, 'reviewing')", [generalReport.id]);
  } catch (error) {
    anonReportDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("report update rpc unavailable to anon", anonReportDenied, true);

  await setActor(admin, "aal2");
  assert(
    "admin updates general report",
    await one("select public.admin_update_report($1, 'reviewing') as status", [
      generalReport.id,
    ]).then((row) => row.status),
    "reviewing",
  );
  assert(
    "admin updates job report",
    await one("select public.admin_update_job_report($1, 'resolved') as status", [report.id]).then(
      (row) => row.status,
    ),
    "resolved",
  );
  reportDenied = "";
  try {
    await one("select public.admin_update_report($1, 'resolved')", [generalReport.id]);
  } catch (error) {
    reportDenied = error.message;
  }
  assert(
    "general report rejects job-only status",
    reportDenied.includes("JJ400 INVALID_REPORT_STATUS"),
    true,
  );

  const generalReportAudit = await one(
    "select action, target_type, before->>'status' as previous_status, after->>'status' as next_status from public.admin_audit_log where target_id = $1",
    [generalReport.id],
  );
  assert(
    "general report audit details",
    [
      generalReportAudit.action,
      generalReportAudit.target_type,
      generalReportAudit.previous_status,
      generalReportAudit.next_status,
    ],
    ["admin_update_report", "report", "open", "reviewing"],
  );
  const jobReportAudit = await one(
    "select action, target_type, before->>'status' as previous_status, after->>'status' as next_status from public.admin_audit_log where target_id = $1",
    [report.id],
  );
  assert(
    "job report audit details",
    [
      jobReportAudit.action,
      jobReportAudit.target_type,
      jobReportAudit.previous_status,
      jobReportAudit.next_status,
    ],
    ["admin_update_job_report", "job_report", "open", "resolved"],
  );

  // --- Fase A: flag-gated identity verification
  await q(
    "update public.app_settings set value = '10000'::jsonb where key = 'require_identity_over_idr'",
  );
  const trustReq = await createUser("trustreq@example.com", "Trust Requester");
  const trustSolver = await createUser("trustsolver@example.com", "Trust Solver");
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    trustReq,
  ]);
  await setActor(trustReq);
  const trustJob = await createJob(trustReq, "Uji verifikasi", 20000);
  await setActor(trustSolver);
  let trustErr = "";
  try {
    await one("select * from public.claim_job($1)", [trustJob]);
  } catch (error) {
    trustErr = error.message;
  }
  assert("identity gate blocks unverified", trustErr.includes("IDENTITY_REQUIRED"), true);
  await q("update public.user_profiles set identity_status = 'verified' where id = $1", [
    trustSolver,
  ]);
  const trustClaim = await one("select status from public.claim_job($1)", [trustJob]);
  assert("identity gate allows verified", trustClaim.status, "funded");
  await q(
    "update public.app_settings set value = '0'::jsonb where key = 'require_identity_over_idr'",
  );

  // --- Fase C: eKYC status application is service-role only
  const ekycUser = await createUser("ekyc@example.com", "Ekyc User");
  await setActor(ekycUser);
  await q("reset role");
  await q("set role authenticated");
  let ekycDenied = false;
  try {
    await one("select public.internal_set_identity($1, 'verified', 'mock', 'ref-1')", [ekycUser]);
  } catch (error) {
    ekycDenied = error.message.includes("permission denied");
  }
  await q("reset role");
  assert("identity rpc locked to service role", ekycDenied, true);

  await q("select public.internal_set_identity($1, 'verified', 'mock', 'ref-1')", [ekycUser]);
  const ident = await one(
    "select identity_status, identity_provider, identity_ref from public.user_profiles where id = $1",
    [ekycUser],
  );
  assert(
    "identity status applied",
    [ident.identity_status, ident.identity_provider, ident.identity_ref],
    ["verified", "mock", "ref-1"],
  );

  // --- privilege hardening: money-moving RPCs are server-only
  const acl = await one(
    `select
       has_function_privilege('authenticated', 'public.internal_mark_payment_paid(text,text,jsonb)', 'execute') as pay_auth,
       has_function_privilege('anon', 'public.internal_mark_payment_paid(text,text,jsonb)', 'execute') as pay_anon,
       has_function_privilege('authenticated', 'public._settle_cod_debt(uuid,bigint)', 'execute') as settle_auth,
       has_function_privilege('service_role', 'public.internal_mark_payment_paid(text,text,jsonb)', 'execute') as pay_service`,
  );
  assert(
    "money RPCs locked to service role",
    [acl.pay_auth, acl.pay_anon, acl.settle_auth, acl.pay_service],
    [false, false, false, true],
  );

  // --- per-account credit line (fund/claim without top-up)
  const creditUser = await createUser("credit@example.com", "Kredit Bintang");
  await q(
    "update public.user_accounts set wallet_balance_idr = 0, escrow_balance_idr = 0, credit_debt_idr = 0, cod_debt_idr = 0 where user_id = $1",
    [creditUser],
  );
  await setActor(creditUser);
  const credit = await one("select * from public.my_credit()");
  assert("credit limit default", String(credit.credit_limit_idr), "100000");
  const cjob = await createJob(creditUser, "Beli bahan kue", 40000);
  await setActor(solver);
  const cclaim = await one("select * from public.claim_job($1)", [cjob]);
  assert("credit claim funded", cclaim.status, "funded");
  const cacc = await one(
    "select wallet_balance_idr, escrow_balance_idr, credit_debt_idr from public.user_accounts where user_id = $1",
    [creditUser],
  );
  assert(
    "credit financed escrow",
    [
      String(cacc.wallet_balance_idr),
      String(cacc.escrow_balance_idr),
      String(cacc.credit_debt_idr),
    ],
    ["0", "40000", "40000"],
  );
  await setActor(creditUser);
  const ccredit = await one("select * from public.my_credit()");
  assert("credit remaining drops", String(ccredit.credit_remaining_idr), "60000");
  assert(
    "cancel credit job",
    await one("select public.cancel_job($1, $2) as s", [cjob, "batal"]).then((r) => r.s),
    "cancelled",
  );
  const crepaid = await one(
    "select wallet_balance_idr, escrow_balance_idr, credit_debt_idr from public.user_accounts where user_id = $1",
    [creditUser],
  );
  assert(
    "refund repays credit debt",
    [
      String(crepaid.wallet_balance_idr),
      String(crepaid.escrow_balance_idr),
      String(crepaid.credit_debt_idr),
    ],
    ["0", "0", "0"],
  );
  await q("reset role");

  // --- admin review queue requires aal2, funds, reason on reject, and audit
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    requester,
  ]);
  const reviewApproveJob = await createJob(
    requester,
    "Review tugas disetujui",
    25000,
    "escrow",
    true,
  );
  const reviewRejectJob = await createJob(requester, "Review tugas ditolak", 25000, "escrow", true);
  const reviewLowFundsJob = await createJob(
    requester,
    "Review saldo kurang",
    125000,
    "escrow",
    true,
  );

  let reviewDenied = "";
  try {
    await asAuthenticated(requester, "aal2", "select public.admin_review_job($1, true, null)", [
      reviewApproveJob,
    ]);
  } catch (error) {
    reviewDenied = error.message;
  }
  assert("review non-admin denied", reviewDenied.includes("JJ403 ADMIN_ONLY"), true);

  reviewDenied = "";
  try {
    await asAuthenticated(admin, "aal1", "select public.admin_review_job($1, true, null)", [
      reviewApproveJob,
    ]);
  } catch (error) {
    reviewDenied = error.message;
  }
  assert("review aal1 admin denied", reviewDenied.includes("JJ403 ADMIN_ONLY"), true);

  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  let anonReviewDenied = false;
  try {
    await one("select public.admin_review_job($1, true, null)", [reviewApproveJob]);
  } catch (error) {
    anonReviewDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("review rpc unavailable to anon", anonReviewDenied, true);

  assert(
    "review approve",
    await asAuthenticated(admin, "aal2", "select public.admin_review_job($1, true, null) as s", [
      reviewApproveJob,
    ]).then((row) => row.s),
    "open",
  );
  const approvedReview = await one(
    "select status, admin_review_reason from public.micro_jobs where id = $1",
    [reviewApproveJob],
  );
  assert(
    "review approval stored",
    [approvedReview.status, approvedReview.admin_review_reason],
    ["open", null],
  );
  assert(
    "review approval keeps wallet balance",
    String(
      await one("select wallet_balance_idr from public.user_accounts where user_id = $1", [
        requester,
      ]).then((row) => row.wallet_balance_idr),
    ),
    "100000",
  );

  let missingReason = "";
  try {
    await asAuthenticated(admin, "aal2", "select public.admin_review_job($1, false, null)", [
      reviewRejectJob,
    ]);
  } catch (error) {
    missingReason = error.message;
  }
  assert(
    "review rejection reason required",
    missingReason.includes("JJ400 REVIEW_REASON_REQUIRED"),
    true,
  );

  const rejectionReason = "Informasi tugas perlu diperjelas sebelum ditayangkan.";
  assert(
    "review reject",
    await asAuthenticated(admin, "aal2", "select public.admin_review_job($1, false, $2) as s", [
      reviewRejectJob,
      rejectionReason,
    ]).then((row) => row.s),
    "rejected",
  );
  const rejectedReview = await one(
    "select status, admin_review_reason from public.micro_jobs where id = $1",
    [reviewRejectJob],
  );
  assert(
    "review rejection stored",
    [rejectedReview.status, rejectedReview.admin_review_reason],
    ["rejected", rejectionReason],
  );

  await q("update public.user_accounts set wallet_balance_idr = 0 where user_id = $1", [requester]);
  let insufficientFunds = "";
  try {
    await asAuthenticated(admin, "aal2", "select public.admin_review_job($1, true, null)", [
      reviewLowFundsJob,
    ]);
  } catch (error) {
    insufficientFunds = error.message;
  }
  assert(
    "review approval needs funds",
    insufficientFunds.includes("JJ402 INSUFFICIENT_FUNDS"),
    true,
  );
  assert(
    "review low-funds job stays queued",
    await one("select status from public.micro_jobs where id = $1", [reviewLowFundsJob]).then(
      (row) => row.status,
    ),
    "needs_review",
  );
  const reviewAudits = await one(
    "select count(*)::int as n from public.admin_audit_log where action in ('admin_review_job_approved', 'admin_review_job_rejected')",
  );
  assert("review audit entries", reviewAudits.n, 2);
  const approvalAudit = await one(
    "select action, before->>'status' as previous_status, after->>'status' as next_status from public.admin_audit_log where target_id = $1",
    [reviewApproveJob],
  );
  assert(
    "review approval audit details",
    [approvalAudit.action, approvalAudit.previous_status, approvalAudit.next_status],
    ["admin_review_job_approved", "needs_review", "open"],
  );
  const rejectionAudit = await one(
    "select action, after->>'admin_review_reason' as reason from public.admin_audit_log where target_id = $1",
    [reviewRejectJob],
  );
  assert(
    "review rejection audit details",
    [rejectionAudit.action, rejectionAudit.reason],
    ["admin_review_job_rejected", rejectionReason],
  );

  // --- admin user management: AAL2 access, audited suspension, and identity review
  const managedUser = await createUser("managed@example.com", "Pengguna Dikelola");
  const blockedCounterpart = await createUser("blocked-counterpart@example.com", "Relasi Blokir");
  await q("insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)", [
    managedUser,
    blockedCounterpart,
  ]);
  assert(
    "user can read own block relationships",
    await countAs(managedUser, "aal1", "user_blocks"),
    1,
  );
  assert("user blocks hidden from aal1 admin", await countAs(admin, "aal1", "user_blocks"), 0);
  assert("user blocks readable by aal2 admin", await countAs(admin, "aal2", "user_blocks"), 1);

  const suspensionRequester = await createUser(
    "suspension-requester@example.com",
    "Peminta Suspensi",
  );
  const suspensionTarget = await createUser("suspension-target@example.com", "Target Suspensi");
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    suspensionRequester,
  ]);
  await q("update public.user_profiles set identity_status = 'verified' where id = $1", [
    suspensionTarget,
  ]);
  const suspensionUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const suspensionReason = "Pemeriksaan laporan keselamatan.";

  let suspensionDenied = "";
  try {
    await asAuthenticated(admin, "aal1", "select public.admin_set_suspension($1, $2, $3)", [
      suspensionTarget,
      suspensionUntil,
      suspensionReason,
    ]);
  } catch (error) {
    suspensionDenied = error.message;
  }
  assert("suspension denied at aal1", suspensionDenied.includes("JJ403 ADMIN_ONLY"), true);

  let nonAdminSuspensionDenied = "";
  try {
    await asAuthenticated(managedUser, "aal2", "select public.admin_set_suspension($1, $2, $3)", [
      suspensionTarget,
      suspensionUntil,
      suspensionReason,
    ]);
  } catch (error) {
    nonAdminSuspensionDenied = error.message;
  }
  assert(
    "suspension denied to non-admin",
    nonAdminSuspensionDenied.includes("JJ403 ADMIN_ONLY"),
    true,
  );

  let anonSuspensionDenied = false;
  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  try {
    await one("select public.admin_set_suspension($1, $2, $3)", [
      suspensionTarget,
      suspensionUntil,
      suspensionReason,
    ]);
  } catch (error) {
    anonSuspensionDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("suspension rpc unavailable to anon", anonSuspensionDenied, true);

  const suspensionJob = await createJob(suspensionRequester, "Uji blokir claim suspensi", 25000);
  assert(
    "suspend user",
    await asAuthenticated(admin, "aal2", "select public.admin_set_suspension($1, $2, $3) as s", [
      suspensionTarget,
      suspensionUntil,
      suspensionReason,
    ]).then((row) => row.s),
    "suspended",
  );
  assert(
    "suspension timestamp stored",
    await countAs(suspensionTarget, "aal1", "user_accounts", "where suspended_until > now()"),
    1,
  );
  let suspendedClaimDenied = "";
  try {
    await asAuthenticated(suspensionTarget, "aal1", "select * from public.claim_job($1)", [
      suspensionJob,
    ]);
  } catch (error) {
    suspendedClaimDenied = error.message;
  }
  assert(
    "claim rejected while user suspended",
    suspendedClaimDenied.includes("ACCOUNT_SUSPENDED"),
    true,
  );

  assert(
    "unsuspend user",
    await asAuthenticated(admin, "aal2", "select public.admin_set_suspension($1, null, $2) as s", [
      suspensionTarget,
      "Pemeriksaan selesai.",
    ]).then((row) => row.s),
    "unsuspended",
  );
  assert(
    "claim allowed after suspension removal",
    await asAuthenticated(suspensionTarget, "aal1", "select status from public.claim_job($1)", [
      suspensionJob,
    ]).then((row) => row.status),
    "funded",
  );
  const suspensionAudits = await one(
    "select count(*)::int as n from public.admin_audit_log where action = 'admin_set_suspension' and target_id = $1",
    [suspensionTarget],
  );
  assert("suspension and removal audited", suspensionAudits.n, 2);

  const approvedIdentityUser = await createUser(
    "identity-approved@example.com",
    "Identitas Disetujui",
  );
  await q("update public.user_profiles set identity_status = 'pending' where id = $1", [
    approvedIdentityUser,
  ]);
  const approvedSession = await one(
    "insert into public.identity_sessions (user_id, provider) values ($1, 'smoke') returning id",
    [approvedIdentityUser],
  );
  const duplicatePendingSession = await one(
    "insert into public.identity_sessions (user_id, provider) values ($1, 'smoke') returning id",
    [approvedIdentityUser],
  );
  assert(
    "identity sessions hidden from aal1 admin",
    await countAs(admin, "aal1", "identity_sessions", `where user_id = '${approvedIdentityUser}'`),
    0,
  );
  assert(
    "identity sessions readable by aal2 admin",
    await countAs(admin, "aal2", "identity_sessions", `where user_id = '${approvedIdentityUser}'`),
    2,
  );
  const approvedIdentityStatus = await asAuthenticated(
    admin,
    "aal2",
    "select public.admin_review_identity($1, true, null) as s",
    [approvedSession.id],
  );
  assert("identity approved", approvedIdentityStatus.s, "verified");
  assert(
    "identity approval closes all pending sessions",
    await one(
      "select count(*)::int as n from public.identity_sessions where id = any($1::uuid[]) and status = 'pending'",
      [[approvedSession.id, duplicatePendingSession.id]],
    ).then((row) => row.n),
    0,
  );
  assert(
    "identity approval updates profile",
    await one("select identity_status from public.user_profiles where id = $1", [
      approvedIdentityUser,
    ]).then((row) => row.identity_status),
    "verified",
  );

  const rejectedIdentityUser = await createUser(
    "identity-rejected@example.com",
    "Identitas Ditolak",
  );
  await q("update public.user_profiles set identity_status = 'pending' where id = $1", [
    rejectedIdentityUser,
  ]);
  const rejectedSession = await one(
    "insert into public.identity_sessions (user_id, provider) values ($1, 'smoke') returning id",
    [rejectedIdentityUser],
  );
  let identityAal1Denied = "";
  try {
    await asAuthenticated(admin, "aal1", "select public.admin_review_identity($1, true, null)", [
      rejectedSession.id,
    ]);
  } catch (error) {
    identityAal1Denied = error.message;
  }
  assert("identity review denied at aal1", identityAal1Denied.includes("JJ403 ADMIN_ONLY"), true);
  let identityNonAdminDenied = "";
  try {
    await asAuthenticated(
      managedUser,
      "aal2",
      "select public.admin_review_identity($1, true, null)",
      [rejectedSession.id],
    );
  } catch (error) {
    identityNonAdminDenied = error.message;
  }
  assert(
    "identity review denied to non-admin",
    identityNonAdminDenied.includes("JJ403 ADMIN_ONLY"),
    true,
  );
  let missingIdentityNote = "";
  try {
    await asAuthenticated(admin, "aal2", "select public.admin_review_identity($1, false, null)", [
      rejectedSession.id,
    ]);
  } catch (error) {
    missingIdentityNote = error.message;
  }
  assert(
    "identity rejection requires a note",
    missingIdentityNote.includes("JJ400 IDENTITY_REVIEW_NOTE_REQUIRED"),
    true,
  );
  const rejectionNote = "Dokumen tidak sesuai dengan data akun.";
  assert(
    "identity rejected",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_review_identity($1, false, $2) as s",
      [rejectedSession.id, rejectionNote],
    ).then((row) => row.s),
    "rejected",
  );
  const identityAudit = await one(
    "select action, after->>'identity_status' as status, after->>'review_note' as note from public.admin_audit_log where target_id = $1",
    [rejectedSession.id],
  );
  assert(
    "identity rejection audit details",
    [identityAudit.action, identityAudit.status, identityAudit.note],
    ["admin_review_identity", "rejected", rejectionNote],
  );

  // --- admin settings: AAL2 guard, audited toggles, and application kill-switches
  assert(
    "kill-switch settings hidden from non-admin",
    await countAs(
      managedUser,
      "aal2",
      "app_settings",
      "where key in ('kill_claims', 'kill_withdraw', 'kill_ai')",
    ),
    0,
  );
  assert(
    "kill-switch settings hidden from aal1 admin",
    await countAs(
      admin,
      "aal1",
      "app_settings",
      "where key in ('kill_claims', 'kill_withdraw', 'kill_ai')",
    ),
    0,
  );
  assert(
    "kill-switch settings readable by aal2 admin",
    await countAs(
      admin,
      "aal2",
      "app_settings",
      "where key in ('kill_claims', 'kill_withdraw', 'kill_ai')",
    ),
    3,
  );

  let settingAal1Denied = "";
  try {
    await asAuthenticated(
      admin,
      "aal1",
      "select public.admin_set_setting('kill_ai', 'true'::jsonb)",
    );
  } catch (error) {
    settingAal1Denied = error.message;
  }
  assert("setting update denied at aal1", settingAal1Denied.includes("JJ403 ADMIN_ONLY"), true);

  let settingNonAdminDenied = "";
  try {
    await asAuthenticated(
      managedUser,
      "aal2",
      "select public.admin_set_setting('kill_ai', 'true'::jsonb)",
    );
  } catch (error) {
    settingNonAdminDenied = error.message;
  }
  assert(
    "setting update denied to non-admin",
    settingNonAdminDenied.includes("JJ403 ADMIN_ONLY"),
    true,
  );

  let anonSettingDenied = false;
  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  try {
    await one("select public.admin_set_setting('kill_ai', 'true'::jsonb)");
  } catch (error) {
    anonSettingDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("setting rpc unavailable to anon", anonSettingDenied, true);

  let invalidSettingDenied = "";
  try {
    await asAuthenticated(admin, "aal2", "select public.admin_set_setting($1, $2::jsonb)", [
      "unknown_setting",
      JSON.stringify(true),
    ]);
  } catch (error) {
    invalidSettingDenied = error.message;
  }
  assert(
    "unknown setting key rejected",
    invalidSettingDenied.includes("JJ400 INVALID_SETTING"),
    true,
  );

  let nonBooleanSettingDenied = "";
  try {
    await asAuthenticated(admin, "aal2", "select public.admin_set_setting($1, $2::jsonb)", [
      "kill_ai",
      JSON.stringify("true"),
    ]);
  } catch (error) {
    nonBooleanSettingDenied = error.message;
  }
  assert(
    "non-boolean setting value rejected",
    nonBooleanSettingDenied.includes("JJ400 INVALID_SETTING"),
    true,
  );

  const settingRequester = await createUser("setting-requester@example.com", "Peminta Setting");
  const settingSolver = await createUser("setting-solver@example.com", "Pengerja Setting");
  await q("update public.user_accounts set wallet_balance_idr = 100000 where user_id = $1", [
    settingRequester,
  ]);
  await q("update public.user_profiles set identity_status = 'verified' where id = $1", [
    settingSolver,
  ]);
  const settingClaimJob = await createJob(settingRequester, "Uji kill-switch klaim", 25000);

  assert(
    "enable kill claims",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_set_setting('kill_claims', 'true'::jsonb) as enabled",
    ).then((row) => row.enabled),
    true,
  );
  let claimsPaused = "";
  try {
    await asAuthenticated(settingSolver, "aal1", "select * from public.claim_job($1)", [
      settingClaimJob,
    ]);
  } catch (error) {
    claimsPaused = error.message;
  }
  assert("kill claims blocks claim_job", claimsPaused.includes("JJ503 CLAIMS_PAUSED"), true);
  assert(
    "disable kill claims",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_set_setting('kill_claims', 'false'::jsonb) as enabled",
    ).then((row) => row.enabled),
    false,
  );

  assert(
    "enable kill withdrawals",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_set_setting('kill_withdraw', 'true'::jsonb) as enabled",
    ).then((row) => row.enabled),
    true,
  );
  let withdrawalsPaused = "";
  try {
    await asAuthenticated(
      settingSolver,
      "aal1",
      "select * from public.request_withdrawal($1, $2)",
      [25000, "kill-switch-smoke"],
    );
  } catch (error) {
    withdrawalsPaused = error.message;
  }
  assert(
    "kill withdrawals blocks request_withdrawal",
    withdrawalsPaused.includes("JJ503 WITHDRAWALS_PAUSED"),
    true,
  );
  assert(
    "disable kill withdrawals",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_set_setting('kill_withdraw', 'false'::jsonb) as enabled",
    ).then((row) => row.enabled),
    false,
  );

  assert(
    "enable kill ai flag",
    await asAuthenticated(
      admin,
      "aal2",
      "select public.admin_set_setting('kill_ai', 'true'::jsonb) as enabled",
    ).then((row) => row.enabled),
    true,
  );
  assert(
    "kill ai flag stored",
    await one("select value from public.app_settings where key = 'kill_ai'").then(
      (row) => row.value,
    ),
    true,
  );
  assert(
    "ai_enabled false while kill_ai active",
    await asAuthenticated(managedUser, "aal2", "select public.ai_enabled() as enabled").then(
      (row) => row.enabled,
    ),
    false,
  );
  await asAuthenticated(
    admin,
    "aal2",
    "select public.admin_set_setting('kill_ai', 'false'::jsonb)",
  );
  assert(
    "ai_enabled true after kill_ai reset",
    await asAuthenticated(managedUser, "aal2", "select public.ai_enabled() as enabled").then(
      (row) => row.enabled,
    ),
    true,
  );
  let anonAiDenied = false;
  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  try {
    await one("select public.ai_enabled()");
  } catch (error) {
    anonAiDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("ai_enabled unavailable to anon", anonAiDenied, true);
  const settingAudit = await one(
    "select count(*)::int as n from public.admin_audit_log where action = 'admin_set_setting'",
  );
  assert("every setting change audited", settingAudit.n, 6);
  const claimsAudit = await one(
    "select target_type, before->>'value' as previous_value, after->>'value' as next_value from public.admin_audit_log where action = 'admin_set_setting' and target_type = 'kill_claims' order by created_at desc limit 1",
  );
  assert(
    "setting audit records before and after",
    [claimsAudit.target_type, claimsAudit.previous_value, claimsAudit.next_value],
    ["kill_claims", "true", "false"],
  );
  const immutableAudit = await one(
    "select id from public.admin_audit_log where action = 'admin_set_setting' limit 1",
  );
  assert(
    "audit log hidden from non-admin",
    await countAs(managedUser, "aal2", "admin_audit_log"),
    0,
  );
  assert("audit log hidden from aal1 admin", await countAs(admin, "aal1", "admin_audit_log"), 0);
  assert(
    "audit log readable by aal2 admin",
    (await countAs(admin, "aal2", "admin_audit_log", "where action = 'admin_set_setting'")) >= 5,
    true,
  );
  let auditMutationDenied = "";
  try {
    await q("update public.admin_audit_log set after = '{}'::jsonb where id = $1", [
      immutableAudit.id,
    ]);
  } catch (error) {
    auditMutationDenied = error.message;
  }
  assert("audit log is append-only", auditMutationDenied.includes("append-only"), true);

  // --- admin dashboard stats: only AAL2 admins can read aggregate health metrics
  let dashboardAal1Denied = "";
  try {
    await asAuthenticated(admin, "aal1", "select * from public.admin_dashboard_stats()");
  } catch (error) {
    dashboardAal1Denied = error.message;
  }
  assert("dashboard stats denied at aal1", dashboardAal1Denied.includes("JJ403 ADMIN_ONLY"), true);

  let dashboardNonAdminDenied = "";
  try {
    await asAuthenticated(managedUser, "aal2", "select * from public.admin_dashboard_stats()");
  } catch (error) {
    dashboardNonAdminDenied = error.message;
  }
  assert(
    "dashboard stats denied to non-admin",
    dashboardNonAdminDenied.includes("JJ403 ADMIN_ONLY"),
    true,
  );

  let anonDashboardDenied = false;
  await setActor("", "aal1");
  await q("reset role");
  await q("set role anon");
  try {
    await one("select * from public.admin_dashboard_stats()");
  } catch (error) {
    anonDashboardDenied = error.message.includes("permission denied");
  } finally {
    await q("reset role");
  }
  assert("dashboard stats unavailable to anon", anonDashboardDenied, true);

  let directReconcileDenied = false;
  try {
    await asAuthenticated(admin, "aal2", "select public.reconcile_wallets()");
  } catch (error) {
    directReconcileDenied = error.message.includes("permission denied");
  }
  assert("wallet reconcile remains private", directReconcileDenied, true);

  const dashboardStats = await asAuthenticated(
    admin,
    "aal2",
    "select * from public.admin_dashboard_stats()",
  );
  const expectedDashboardStats = await one(`
    with bounds as (
      select
        date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta' as day_start,
        (date_trunc('day', now() at time zone 'Asia/Jakarta') + interval '1 day') at time zone 'Asia/Jakarta' as next_day
    )
    select
      (select count(*)::int from public.micro_jobs where status = 'needs_review') as pending_review_jobs,
      (select count(*)::int from public.disputes where resolved_at is null) as open_disputes,
      (
        (select count(*)::int from public.reports, bounds where created_at >= day_start and created_at < next_day)
        +
        (select count(*)::int from public.job_reports, bounds where created_at >= day_start and created_at < next_day)
      ) as reports_today,
      public.reconcile_wallets() as wallet_mismatches
    from bounds
  `);
  assert(
    "dashboard stats match direct queries",
    [
      dashboardStats.pending_review_jobs,
      dashboardStats.open_disputes,
      dashboardStats.reports_today,
      dashboardStats.wallet_mismatches,
    ],
    [
      expectedDashboardStats.pending_review_jobs,
      expectedDashboardStats.open_disputes,
      expectedDashboardStats.reports_today,
      expectedDashboardStats.wallet_mismatches,
    ],
  );

  await q(
    `
    insert into public.micro_jobs (
      requester_id, title, raw_description, job_mode, category, price_idr, status, expires_at, created_at
    )
    select
      $1,
      'Load-test review ' || n,
      'Synthetic row for admin cursor pagination',
      'online',
      'angkut-barang',
      1000,
      'needs_review',
      now() + interval '1 day',
      now() - make_interval(secs => n)
    from generate_series(1, 1000) as series(n)
  `,
    [requester],
  );
  const paginationStartedAt = performance.now();
  const firstReviewPage = await rowsAsAuthenticated(
    admin,
    "aal2",
    `select id, title, category, job_mode, area_label, price_idr, created_at
     from public.micro_jobs
     where status = 'needs_review'
     order by created_at desc, id desc
     limit 26`,
  );
  assert("1000-row review query stays page-bounded", firstReviewPage.length, 26);
  const visibleReviewRows = firstReviewPage.slice(0, 25);
  const cursorRow = visibleReviewRows[visibleReviewRows.length - 1];
  const nextReviewPage = await rowsAsAuthenticated(
    admin,
    "aal2",
    `select id, created_at
     from public.micro_jobs
     where status = 'needs_review'
       and (
         created_at < $1::timestamptz
         or (created_at = $1::timestamptz and id < $2::uuid)
       )
     order by created_at desc, id desc
     limit 26`,
    [cursorRow.created_at, cursorRow.id],
  );
  assert(
    "1000-row cursor pages do not overlap",
    nextReviewPage.some((row) => visibleReviewRows.some((visibleRow) => visibleRow.id === row.id)),
    false,
  );
  console.log(
    `INFO 1000-row review pagination fetched two bounded pages in ${(performance.now() - paginationStartedAt).toFixed(1)} ms (PGlite)`,
  );

  console.log("\nALL RUNTIME CHECKS PASSED");
}

main().catch((error) => {
  console.error("\nFAILED:", error.message);
  console.error(error);
  process.exitCode = 1;
});
