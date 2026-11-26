import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite 在线备份：用 VACUUM INTO 生成一致性快照，不会阻塞正在写入的服务。
 *
 * 用法：
 *   node tools/backup.mjs
 *   DATABASE_URL=file:/srv/rariroom/data/rariroom.db node tools/backup.mjs
 *
 * 默认写到 data/backups/，保留 14 天。
 */

const databaseUrl = process.env.DATABASE_URL ?? 'file:../data/rariroom.db';
const rawPath = databaseUrl.replace(/^file:/, '');
// Prisma 的相对 file: 路径按 prisma/schema.prisma 所在目录解析
const databasePath = path.isAbsolute(rawPath) ? rawPath : path.resolve('prisma', rawPath);
const backupDir = path.resolve('data/backups');
const keepDays = Number(process.env.RARIROOM_BACKUP_KEEP_DAYS ?? 14);

await mkdir(backupDir, { recursive: true });

const stamp = new Date()
  .toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
  .replace(/[-: ]/g, '')
  .slice(0, 14);
const target = path.join(backupDir, `rariroom-${stamp}.db`);

const database = new DatabaseSync(databasePath, { readOnly: true });
const escaped = target.replaceAll("'", "''");
database.exec(`VACUUM INTO '${escaped}'`);
database.close();

const info = await stat(target);
console.log(`[backup] ${databasePath} -> ${target} (${(info.size / 1024 / 1024).toFixed(2)} MB)`);

// 上传的封面和数据库放在同一个 data/ 下，一起备份；没有封面目录时跳过。
const coverSource = path.join(path.dirname(databasePath), 'covers');
const coverTarget = path.join(backupDir, `covers-${stamp}`);
try {
  await cp(coverSource, coverTarget, { recursive: true });
  console.log(`[backup] ${coverSource} -> ${coverTarget}`);
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const files = await readdir(backupDir);
const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
for (const file of files) {
  if (!/^(rariroom-\d{14}\.db|covers-\d{14})$/.test(file)) continue;
  const full = path.join(backupDir, file);
  const fileInfo = await stat(full);
  if (fileInfo.mtimeMs < cutoff) {
    await rm(full, { recursive: true, force: true });
    console.log(`[backup] 删除过期备份 ${file}`);
  }
}
