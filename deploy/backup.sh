#!/bin/sh
# Saves the King of the Mine database every night (deploy/README.md): accounts,
# experience, nuggets, challenges, friends and the matches live only there,
# not on the chain. Keeps the last 14 days in /root/backups/king-of-the-mine.
#   crontab: 30 3 * * * /root/projects/king-of-the-mine/deploy/backup.sh
set -eu
dir=/root/backups/king-of-the-mine
mkdir -p "$dir"
docker exec kingofthemine-db pg_dump -U kingofthemine -d kingofthemine | gzip > "$dir/kingofthemine-$(date +%F).sql.gz"
find "$dir" -name 'kingofthemine-*.sql.gz' -mtime +14 -delete
