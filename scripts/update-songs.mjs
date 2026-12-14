// 「全て歌詞の所為です。」の公式APIから曲データを取得し、songs.json を作る。
// 実行: node scripts/update-songs.mjs   (Node 18以上)
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = "https://lyrics.imicomweb.com/api/song/";
// 枠固定ガチャの対象にする模倣元の曲ID
const FRAME_IDS = new Set([1,2,3,4,5,6,7,8,9,10,11,13,14,16,18,20,87,166,636,2305]);
// 除外するカテゴリ: 総集編・予告・オフボ・カバー・ネタ動画
const EXCLUDE_CATEGORY = new Set(["omnibus", "notice", "offv", "cover", "meme"]);
const MIN_SONGS = 5000; // これより少なければ異常とみなし、上書きしない

// 1曲分のデータを変換する。除外対象なら null を返す。
export function convert(x) {
  if (!x.is_subeana) return null;                       // 非すべあな曲
  if (EXCLUDE_CATEGORY.has(x.category)) return null;    // 除外カテゴリ
  const hidden = x.is_deleted || x.is_draft || x.is_limited || x.is_questionable ? 1 : 0; // 削除/非公開限定ガチャ用
  const frames = (x.imitates || []).filter((i) => FRAME_IDS.has(i));
  return [
    x.id,
    x.title,
    (x.authors || []).map((a) => a.name).join("・"),
    x.url || [],
    x.view || 0,
    frames,
    hidden,
  ];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPage(page, size) {
  for (let t = 0; t < 6; t++) {
    const res = await fetch(`${BASE}?page=${page}&size=${size}&sort=id`, {
      headers: { Accept: "application/json" },
    });
    if (res.status === 429) { await sleep(3000); continue; }
    if (!res.ok) throw new Error(`HTTP ${res.status} (page ${page})`);
    return res.json();
  }
  throw new Error("アクセスが混み合っています");
}

async function main() {
  const rows = new Map();
  let total = 0, page = 1, max = 1, size = 200;
  while (page <= max) {
    const d = await getPage(page, size);
    if (d.page !== page) throw new Error("ページ指定が効いていません");
    if (page === 1 && d.size && d.size !== size) { size = d.size; max = d.max_page; await sleep(650); continue; }
    max = d.max_page;
    for (const x of d.result) {
      total++;
      const r = convert(x);
      if (r) rows.set(r[0], r);
    }
    console.log(`${page}/${max} ページ取得  採用 ${rows.size} 曲`);
    page++;
    await sleep(650);
  }
  const regular = [...rows.values()].filter((r) => !r[6]).length;
  if (regular < MIN_SONGS) throw new Error(`曲数が少なすぎます (${regular})。上書きしません。`);

  // 日本時間の日付 (YYYY-MM-DD)
  const updated = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
  const lines = [...rows.values()].sort((a, b) => a[0] - b[0]).map((r) => "  " + JSON.stringify(r));
  const text =
    "{\n" +
    `"updated": "${updated}",\n` +
    `"count": ${regular},\n` +
    `"hidden_count": ${rows.size - regular},\n` +
    `"source": "https://lyrics.imicomweb.com/ (公式API)  取得${total}曲中、条件に合う曲のみ",\n` +
    `"columns": ["id","title","author","urls","views","frames","hidden"],\n` +
    `"songs": [\n` + lines.join(",\n") + "\n]\n}\n";
  writeFileSync("songs.json", text);
  console.log(`songs.json を保存しました: 通常${regular}曲 + 削除/非公開${rows.size - regular}曲 / ${updated}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("エラー:", e.message); process.exit(1); });
}
