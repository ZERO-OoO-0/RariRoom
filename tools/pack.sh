#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p release

NAME="${1:-rariroom-v1.tar.gz}"

tar -czf "release/${NAME}" \
  --exclude='./node_modules' \
  --exclude='./.next' \
  --exclude='./.env' \
  --exclude='./.env.local' \
  --exclude='./data/*.db' \
  --exclude='./data/*.db-wal' \
  --exclude='./data/*.db-shm' \
  --exclude='data/*.db' \
  --exclude='data/*.db-wal' \
  --exclude='data/*.db-shm' \
  --exclude='data/backups' \
  --exclude='./data/backups' \
  --exclude='./release' \
  --exclude='./_rari_research' \
  --exclude='./spike' \
  --exclude='./_reference' \
  --exclude='./test-results' \
  --exclude='./playwright-report' \
  --exclude='./e2e' \
  --exclude='./tests' \
  -C . \
  package.json package-lock.json tsconfig.json next.config.mjs next-env.d.ts \
  .env.example .gitignore README.md prisma src public deploy docs tools data

printf 'wrote release/%s\n' "${NAME}"
