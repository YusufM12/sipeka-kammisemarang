#!/usr/bin/env node
/**
 * SIPEKA — membuat SQL akun Super Admin pertama untuk database produksi baru.
 *
 * Dijalankan oleh pemilik di laptopnya sendiri:
 *
 *   node tools/buat-super-admin.mjs [--out "E:\SIPEKA-Private"] [--iterasi 15000]
 *
 * - Nama akun, email, dan password DIKETIK di terminal (password tidak tampil).
 * - Password hanya disimpan sebagai hash PBKDF2 (format sama dengan login SIPEKA).
 * - Hasil: DUA file SQL di folder privat (default E:\SIPEKA-Private), BUKAN di proyek:
 *   langkah 1 (akun) sebelum migrations, langkah 2 (password) sesudah migrations.
 *   Hapus keduanya setelah berhasil login.
 * - Tidak mengirim apa pun ke internet.
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

import { hashPassword, passwordPolicyError } from '../src/auth.js'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const OUT_DIR = opt('--out', 'E:\\SIPEKA-Private')
const ITERASI = Number(opt('--iterasi', '15000'))

if (!Number.isInteger(ITERASI) || ITERASI < 10000 || ITERASI > 1000000) {
  console.error('Iterasi harus bilangan bulat 10.000 - 1.000.000 (samakan dengan PASSWORD_ITERATIONS Worker).')
  process.exit(1)
}

// Echo terminal dapat dimatikan agar password tidak tampil saat diketik.
let muted = false
const output = new Writable({
  write(chunk, _enc, done) {
    if (!muted) process.stdout.write(chunk)
    done()
  },
})

const rl = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) })

// Antrean baris: bekerja untuk ketikan langsung maupun input yang dialirkan.
const lines = []
const waiters = []
rl.on('line', (line) => (waiters.length ? waiters.shift()(line) : lines.push(line)))
rl.on('close', () => waiters.splice(0).forEach((w) => w(null)))

function nextLine() {
  return lines.length ? Promise.resolve(lines.shift()) : new Promise((resolve) => waiters.push(resolve))
}

async function tanya(label) {
  process.stdout.write(label)

  const v = await nextLine()

  if (v === null) throw new Error('Input berakhir sebelum semua data diisi.')

  return v.trim()
}

async function tanyaRahasia(label) {
  process.stdout.write(label)

  muted = true

  const v = await nextLine()

  muted = false

  process.stdout.write('\n')

  if (v === null) throw new Error('Input berakhir sebelum semua data diisi.')

  return v
}

const sqlText = (v) => (v === null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`)

try {
  console.log('SIPEKA — akun Super Admin untuk database produksi baru\n')

  const namaAkun = await tanya('Nama akun (mis. Super Admin SIPEKA): ')
  if (namaAkun.length < 3 || namaAkun.length > 100) throw new Error('Nama akun 3-100 karakter.')

  const email = (await tanya('Email login: ')).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('Format email tidak valid.')

  const pw = await tanyaRahasia('Password (tidak tampil): ')
  const policy = passwordPolicyError(pw)
  if (policy) throw new Error(policy)

  const pw2 = await tanyaRahasia('Ulangi password: ')
  if (pw !== pw2) throw new Error('Password tidak sama.')

  const hash = await hashPassword(pw, ITERASI)
  const now = new Date().toISOString()
  const id = `sipeka-superadmin-${randomUUID()}`

  // Migration 0004 mensyaratkan minimal satu Super Admin aktif SEBELUM
  // dijalankan, sedangkan kolom password baru ada di 0007. Karena itu dua file:
  //   1) akun (sebelum migrations), 2) nama akun + password (sesudah migrations).
  const sql1 = `-- SIPEKA langkah 1/2: akun Super Admin (dibuat ${now}).
-- Jalankan SESUDAH 0000-skema-dasar.sql dan SEBELUM migrations apply.
-- Aman: tidak melakukan apa pun bila tabel users sudah berisi akun.
INSERT INTO users (id, email, role, is_active)
SELECT ${sqlText(id)}, ${sqlText(email)}, 'super_admin', 1
WHERE NOT EXISTS (SELECT 1 FROM users);
`

  const sql2 = `-- SIPEKA langkah 2/2: nama akun & password Super Admin (dibuat ${now}).
-- Jalankan SESUDAH migrations apply. Berisi HASH password (bukan password asli).
-- Setelah berhasil login, HAPUS kedua file ini. Jangan dibagikan / masuk Git.
-- Aman: hanya mengisi akun ini bila belum punya password; selain itu dibatalkan.
INSERT INTO _sipeka_assert (ok)
SELECT CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = ${sqlText(id)} AND role = 'super_admin' AND password_hash IS NULL) THEN 1 ELSE 0 END;
DELETE FROM _sipeka_assert;
UPDATE users
SET nama_akun = ${sqlText(namaAkun)}, password_hash = ${sqlText(hash)}, password_updated_at = ${sqlText(now)},
    must_change_password = 0, failed_login_count = 0, locked_until = NULL, version = version + 1, updated_at = ${sqlText(now)}
WHERE id = ${sqlText(id)} AND password_hash IS NULL;
INSERT INTO audit_log (actor_user_id, entity_type, entity_id, action, before_json, after_json)
VALUES (${sqlText(id)}, 'user', ${sqlText(id)}, 'BOOTSTRAP_SUPER_ADMIN', NULL, ${sqlText(JSON.stringify({ namaAkun, role: 'super_admin' }))});
`

  mkdirSync(OUT_DIR, { recursive: true })
  const tag = now.slice(0, 19).replace(/[:T]/g, '-')
  const file1 = join(OUT_DIR, `super-admin-${tag}-langkah1-akun.sql`)
  const file2 = join(OUT_DIR, `super-admin-${tag}-langkah2-password.sql`)
  writeFileSync(file1, sql1, { encoding: 'utf8', flag: 'wx' })
  writeFileSync(file2, sql2, { encoding: 'utf8', flag: 'wx' })

  console.log('\nSelesai. Dua file SQL dibuat di folder privat:')
  console.log(`  1) ${file1}   (sebelum migrations)`)
  console.log(`  2) ${file2}   (sesudah migrations)`)
  console.log('Hapus kedua file setelah Anda berhasil login.')
} catch (err) {
  console.error(`\nGagal: ${err.message}`)
  process.exitCode = 1
} finally {
  rl.close()
}
