#!/bin/sh
# Saves the King of the Mine database every night (deploy/README.md): accounts,
# experience, nuggets, challenges, friends and the matches live only there,
# not on the chain. Keeps the last 14 days in /root/backups/tapwars.
#   crontab: 30 3 * * * /root/projects/tapwars/deploy/backup.sh
set -eu
dir=/root/backups/tapwars
mkdir -p "$dir"
docker exec tapwars-db pg_dump -U tapwars -d tapwars | gzip > "$dir/tapwars-$(date +%F).sql.gz"
find "$dir" -name 'tapwars-*.sql.gz' -mtime +14 -delete
